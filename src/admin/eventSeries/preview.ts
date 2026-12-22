// The preview link of a holding (RV-33): a signed code that shows its latest draft on the preview site for seven days, without signing in.
// Nothing of the draft is in it: the holding's id, its nonce (a new nonce ends every link given out before) and the expiry, with an HMAC
// (SHA-256, key PREVIEW_SECRET). V3 checks the same form.
import type { AuthContext, Authed } from "../auth/service";
import { timingSafeEqual, randomToken } from "../auth/tokens";
import { text } from "../db";
import { ApiError } from "../http/errors";
import { audit } from "../special/common";
import { previewOrigin } from "../special/triTueRoutes";
import { findInstance } from "./instances";
import type { PreviewLink } from "./types";

export const PREVIEW_DAYS = 7;
const KIND = "event-instance";

const enc = new TextEncoder();
const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function mac(head: string, secret: string): Promise<string> {
	const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
	return b64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`preview:${head}`))));
}

export async function signInstancePreview(id: string, nonce: string, expires: number, secret: string): Promise<string> {
	const head = b64url(enc.encode(JSON.stringify([KIND, id, nonce, expires])));
	return `${head}.${await mac(head, secret)}`;
}

/** What a valid, unexpired code says; null for anything else. The caller still compares `nonce` with the holding's. */
export async function verifyInstancePreview(token: string, secret: string, now: Date): Promise<{ id: string; nonce: string; expires: number } | null> {
	if (!secret || token.length > 1000) return null;
	const [head, signature, extra] = token.split(".");
	if (!head || !signature || extra !== undefined || !timingSafeEqual(signature, await mac(head, secret))) return null;
	try {
		const parts: unknown = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(head.replace(/-/g, "+").replace(/_/g, "/")), (char) => char.charCodeAt(0))));
		if (!Array.isArray(parts) || parts.length !== 4) return null;
		const [kind, id, nonce, expires] = parts as unknown[];
		if (kind !== KIND || typeof id !== "string" || typeof nonce !== "string" || typeof expires !== "number" || expires <= now.getTime()) return null;
		return { id, nonce, expires };
	} catch {
		return null;
	}
}

export async function previewLink(ctx: AuthContext, by: Authed, id: string, renew: boolean): Promise<PreviewLink> {
	const row = await findInstance(ctx, id);
	const secret = ctx.env.PREVIEW_SECRET;
	if (!secret) throw new ApiError(503, "preview_off", "Xem thử chưa được bật: thiếu PREVIEW_SECRET.");
	const origin = previewOrigin(ctx.env.PUBLIC_PREVIEW_ORIGIN);
	if (!origin) throw new ApiError(503, "preview_off", "Xem thử chưa được bật: PUBLIC_PREVIEW_ORIGIN phải là địa chỉ https hợp lệ.");
	let nonce = text(row.preview_nonce);
	const expires = ctx.now().getTime() + PREVIEW_DAYS * 86_400_000;
	// Who gave a link out is logged; the code, the address and the nonce never are. The nonce is no content: the version stays, so a form that
	// is open can still be saved.
	const log = (action: string) => audit(ctx, by, { action, entityType: "event_instance", entityId: id, after: { title: row.title, expiresAt: new Date(expires).toISOString() } });
	if (renew) nonce = randomToken(16);
	await ctx.db.batch([
		...(renew ? [ctx.db.prepare("UPDATE event_instance SET preview_nonce = ? WHERE id = ? AND deleted_at IS NULL").bind(nonce, id), log("event_instance.preview_renew")] : []),
		log("event_instance.preview_link"),
	]);
	const token = await signInstancePreview(id, nonce, expires, secret);
	return { url: `${origin}/khoa-tu/xem-thu?ma=${encodeURIComponent(token)}`, expiresAt: new Date(expires).toISOString() };
}
