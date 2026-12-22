// Xem thử bản nháp của trang Trí Tuệ Phật Pháp trên V3 (`?xem-thu=<mã>`), bằng ĐÚNG cơ chế mã xem thử có hạn của bài viết trong admin
// (www src/admin/content/preview.ts: `signPreview`/`verifyPreview`): mã do admin ký, V3 chỉ kiểm.
//   mã = base64url(JSON [loại, id, phiên bản, hạn]) + "." + base64url(HMAC-SHA256("preview:" + phần đầu, PREVIEW_SECRET))
// Admin ký với loại `TRI_TUE_PREVIEW.kind` và id `TRI_TUE_PREVIEW.id` (một mã cho cả trang, không gắn với một bài); phiên bản không dùng
// (đặt 0). Hạn 30 phút do admin đặt. V3 không lưu gì và không ghi gì; trang xem thử phải `noindex` và không lưu đệm (việc của trang).
// `verifyPreview` ở www nhập `timingSafeEqual` từ auth/tokens.ts (kéo theo thư viện jose, V3 không có), nên phần kiểm được viết lại ở đây
// cùng thuật toán; tests/unit/v3-tri-tue-preview.test.ts ký bằng chính mã của www rồi kiểm bằng hàm này (cần TLHP_WWW_SRC).
// Khóa là một bí mật RIÊNG `PREVIEW_SECRET` (không dùng ADMIN_JWT_SECRET: lộ khóa xem thử không được cho phép giả mạo phiên đăng nhập).
// Chủ dự án đặt cùng một giá trị ở Worker `tlhp-web` (ký) và `tlhp-v3` (kiểm); không có thì mọi mã bị từ chối và trang chỉ hiện bản đã xuất bản.
import { getContentRepository } from "@/lib/tlhp-content/repository";
import type { ContentRepository } from "@/lib/tlhp-content/types";
import type { TriTueBlock } from "./triTueSettings";

/** Loại và id trong mã xem thử của trang (admin ký đúng hai giá trị này). */
export const TRI_TUE_PREVIEW = { kind: "tri-tue", id: "trang" } as const;

const enc = new TextEncoder();
const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const fromB64url = (text: string) => {
	const padded = text.replace(/-/g, "+").replace(/_/g, "/");
	return new TextDecoder().decode(Uint8Array.from(atob(padded + "=".repeat((4 - (padded.length % 4)) % 4)), (char) => char.charCodeAt(0)));
};

export async function mac(payload: string, secret: string): Promise<string> {
	const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
	return b64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`preview:${payload}`))));
}

export function timingSafeEqual(a: string, b: string): boolean {
	const left = enc.encode(a);
	const right = enc.encode(b);
	let diff = left.length ^ right.length;
	for (let i = 0; i < Math.max(left.length, right.length); i++) diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
	return diff === 0;
}

/** Mã còn hạn và đúng chữ ký cho trang Trí Tuệ Phật Pháp; mọi thứ khác (thiếu bí mật, sai chữ ký, hết hạn, mã của bài khác) là `false`. */
export async function verifyTriTuePreviewToken(token: unknown, secret: string | undefined, now: Date = new Date()): Promise<boolean> {
	if (!secret || typeof token !== "string" || token.length > 1000) return false;
	const [payload, signature, extra] = token.split(".");
	if (!payload || !signature || extra !== undefined) return false;
	if (!timingSafeEqual(signature, await mac(payload, secret))) return false;
	let parts: unknown;
	try {
		parts = JSON.parse(fromB64url(payload));
	} catch {
		return false;
	}
	if (!Array.isArray(parts) || parts.length !== 4) return false;
	const [kind, id, version, expires] = parts as [unknown, unknown, unknown, unknown];
	if (kind !== TRI_TUE_PREVIEW.kind || id !== TRI_TUE_PREVIEW.id || typeof version !== "number" || typeof expires !== "number") return false;
	return expires > now.getTime();
}

export async function workerSecret(): Promise<string | undefined> {
	try {
		const env = ((await import("cloudflare:workers" as string)) as { env?: Record<string, unknown> }).env;
		if (typeof env?.PREVIEW_SECRET === "string") return env.PREVIEW_SECRET;
	} catch {
		// chạy ngoài Worker (máy cục bộ, test): rơi xuống biến môi trường
	}
	return process.env.PREVIEW_SECRET;
}

export type TriTuePreviewOptions = { secret?: string; now?: Date; repo?: Pick<ContentRepository, "getTriTueSettings"> };

/**
 * Giá trị thô của các khối kèm BẢN NHÁP (nháp đè lên bản đã xuất bản), khi `token` là mã xem thử hợp lệ; `null` khi không (trang phải rơi về
 * bản đã xuất bản, không báo lỗi). Đọc khoan dung như `getTriTueSettings`: thiếu khóa thì khối đó vắng mặt.
 */
export async function readTriTuePreview(token: string | null | undefined, options: TriTuePreviewOptions = {}): Promise<Partial<Record<TriTueBlock, unknown>> | null> {
	if (!token) return null;
	if (!(await verifyTriTuePreviewToken(token, options.secret ?? (await workerSecret()), options.now))) return null;
	return (options.repo ?? (await getContentRepository())).getTriTueSettings({ draft: true });
}
