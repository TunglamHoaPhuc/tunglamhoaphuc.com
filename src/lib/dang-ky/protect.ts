// CK-01.1: những gì chặn gửi rác mà không giữ địa chỉ mạng của ai. Mỗi ngày (giờ Việt Nam) một muối ngẫu nhiên nằm ở D1:
//  - địa chỉ mạng chỉ được đếm dưới dạng HMAC với muối đó, theo từng giờ; muối bị xóa sau hai ngày là không ai lần ngược được;
//  - biểu mẫu mang một thẻ ký bằng muối đó: máy chủ biết trang mở lúc nào, và hai lần gửi của cùng một trang là cùng một thẻ.
import { throttleIp } from "@/lib/throttle-ip";

export type Salt = { day: string; salt: string };
export type FormToken = { day: string; issued: number; nonce: string; days: number };

/** Gửi nhanh hơn thế này sau khi mở trang là máy, không phải người. */
export const MIN_FILL_MS = 3_000;

const encoder = new TextEncoder();
const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const randomText = (bytes: number) => base64url(crypto.getRandomValues(new Uint8Array(bytes)));

export const vietnamDay = (now: Date) => new Date(now.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
export const dayBefore = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

async function hmac(salt: string, text: string): Promise<Uint8Array> {
	const key = await crypto.subtle.importKey("raw", encoder.encode(salt), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
	return new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(text)));
}

function same(a: string, b: string): boolean {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
	return diff === 0;
}

export async function sha256(text: string): Promise<string> {
	return [...new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(text)))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Thẻ của một lần mở biểu mẫu. `days` là số ngày lưu đang hiện trên biểu mẫu đó: lời hứa đi cùng thẻ, không đổi giữa chừng. */
export async function issueToken({ day, salt }: Salt, days: number, now: Date): Promise<string> {
	const body = `${day}.${now.getTime()}.${days}.${randomText(16)}`;
	return `${body}.${base64url(await hmac(salt, `the|${body}`))}`;
}

/** Ngày của thẻ, để tìm muối; `null` khi không ra hình một thẻ. */
export const tokenDay = (token: unknown): string | null => (typeof token === "string" ? (/^(\d{4}-\d\d-\d\d)\.\d{13}\.\d{1,3}\.[\w-]{22}\.[\w-]{43}$/.exec(token)?.[1] ?? null) : null);

export async function readToken(token: string, { day, salt }: Salt): Promise<FormToken | null> {
	const at = token.lastIndexOf(".");
	const body = token.slice(0, at);
	if (tokenDay(token) !== day || !same(token.slice(at + 1), base64url(await hmac(salt, `the|${body}`)))) return null;
	const [, issued, days, nonce] = body.split(".");
	return { day, issued: Number(issued), days: Number(days), nonce };
}

/** Khóa đếm của một địa chỉ mạng trong một giờ. Địa chỉ không nằm trong khóa, chỉ có HMAC của nó. */
export async function counterKey({ day, salt }: Salt, kind: string, ip: string | null, now: Date): Promise<string> {
	return `${day}:${base64url(await hmac(salt, `dem|${kind}|${throttleIp(ip || "khong-ro")}|${Math.floor(now.getTime() / 3_600_000)}`))}`;
}

/** Mã mở trang xác nhận: cùng một biểu mẫu gửi lại (mạng chập chờn, bấm hai lần) ra cùng một mã; người khác không tính ra được. */
export const confirmCode = async ({ salt }: Salt, nonce: string, eventId: string, phone: string) => base64url(await hmac(salt, `xac-nhan|${nonce}|${eventId}|${phone}`));
export const isConfirmCode = (value: string) => /^[\w-]{43}$/.test(value);

/** Mã đăng ký đọc được qua điện thoại: bỏ các chữ dễ nhầm (0/O, 1/I/L). */
const LETTERS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export function registrationCode(): string {
	let out = "";
	while (out.length < 8) for (const byte of crypto.getRandomValues(new Uint8Array(16))) if (byte < 248 && out.length < 8) out += LETTERS[byte % 31];
	return `TL-${out.slice(0, 4)}-${out.slice(4)}`;
}
