// RV-13.2: hàm `t` của các trang danh sách. Thuần, dùng được ở máy chủ và ở trình duyệt; không kéo danh sách chữ vào gói của trang.
import type { Strings } from "./giao-dien";

export type T = (source: string, params?: Record<string, string | number>) => string;

/** Thay {n}, {name}… trong chữ. Cũng là `t` của trang tiếng Việt: trả lại đúng chữ viết trong mã. */
export const fill: T = (text, params) => (params ? text.replace(/\{(\w+)\}/g, (all, name: string) => (name in params ? String(params[name]) : all)) : text);

/** `t` của một bản dịch cho thành phần máy chủ (thành phần trình duyệt dùng `useT`). */
export const translator =
	(strings: Strings): T =>
	(source, params) =>
		fill(Object.hasOwn(strings, source) ? strings[source] : source, params);
