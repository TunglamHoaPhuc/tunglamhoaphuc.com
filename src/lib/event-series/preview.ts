// RV-33: xem thử bản nháp của một kỳ (/khoa-tu/xem-thu?ma=<mã>). Admin ký, V3 chỉ kiểm, cùng khóa PREVIEW_SECRET và cùng cách ký với trang
// Trí Tuệ (tlhp-site/triTuePreview.ts); khác ở phần đầu: ["event-instance", mã kỳ, nonce, hạn]. Nonce phải bằng cột preview_nonce hiện tại,
// nên admin "đổi link" là link cũ hết tác dụng. Mã không gắn phiên bản: mở lại luôn thấy nháp mới nhất.
import { completeHolding, isMissing, type Holding } from "@/lib/event-series/read";
import { readEventDoc } from "@/lib/event-series/document";
import type { D1Like } from "@/lib/tlhp-content/sources/d1";
import { fromB64url, mac, timingSafeEqual } from "@/lib/tlhp-site/triTuePreview";

export const EVENT_PREVIEW_KIND = "event-instance";

/** Mã kỳ và nonce của một mã đúng chữ ký, còn hạn; mọi thứ khác là null. */
export async function verifyEventPreviewToken(token: unknown, secret: string | undefined, now: Date = new Date()): Promise<{ id: string; nonce: string } | null> {
	if (!secret || typeof token !== "string" || token.length > 1000) return null;
	const [payload, signature, extra] = token.split(".");
	if (!payload || !signature || extra !== undefined) return null;
	if (!timingSafeEqual(signature, await mac(payload, secret))) return null;
	let parts: unknown;
	try {
		parts = JSON.parse(fromB64url(payload));
	} catch {
		return null;
	}
	if (!Array.isArray(parts) || parts.length !== 4) return null;
	const [kind, id, nonce, expires] = parts as unknown[];
	if (kind !== EVENT_PREVIEW_KIND || typeof id !== "string" || typeof nonce !== "string" || !nonce || typeof expires !== "number") return null;
	return expires > now.getTime() ? { id, nonce } : null;
}

/** Bản NHÁP của kỳ mà mã trỏ tới, hoặc null khi mã không dùng được. */
export async function readDraftHolding(db: D1Like, token: unknown, { secret, now }: { secret: string | undefined; now?: Date }): Promise<Holding | null> {
	const claims = await verifyEventPreviewToken(token, secret, now);
	if (!claims) return null;
	let row: Record<string, unknown> | undefined;
	try {
		[row] = (await db.prepare("select i.id, i.slug, i.draft_json, i.preview_nonce, s.slug as series_slug, s.title as series_title from event_instance i join event_series s on s.id = i.series_id where i.id = ? and i.deleted_at is null and s.deleted_at is null").bind(claims.id).all()).results;
	} catch (error) {
		if (isMissing(error)) return null;
		throw error;
	}
	if (!row || !timingSafeEqual(String(row.preview_nonce ?? ""), claims.nonce)) return null;
	const doc = readEventDoc(row.draft_json);
	if (!doc) return null;
	return completeHolding(db, { id: String(row.id), slug: String(row.slug), series: { slug: String(row.series_slug), title: String(row.series_title) }, doc, publishedAt: null });
}
