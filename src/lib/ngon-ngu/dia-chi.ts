// RV-13.2: địa chỉ của các bản dịch. Bản tiếng Việt giữ nguyên địa chỉ; bản dịch thêm mã ngôn ngữ ở đầu (/en, /en/gioi-thieu/…).
// Chỉ những trang có bản dịch (TRANSLATED) mới có địa chỉ đó; trang khác vẫn dẫn về bản tiếng Việt. Thuần, dùng được cả ở trình duyệt.
// Chỉ lấy KIỂU từ giao-dien.ts: tệp này nằm trong gói của mọi trang, danh sách chữ giao diện thì không được theo vào đó.
import type { Lang } from "./giao-dien";

/** Tên mỗi ngôn ngữ bằng chính chữ của nó, và mã cho thuộc tính `lang` và hreflang. */
export const LANG_INFO: Record<Lang, { name: string; code: string }> = {
	en: { name: "English", code: "en" },
	zh: { name: "简体中文", code: "zh-Hans" },
	ja: { name: "日本語", code: "ja" },
	bo: { name: "བོད་ཡིག", code: "bo" },
};
const isLang = (value: string): value is Lang => Object.hasOwn(LANG_INFO, value);

/** Trang chủ, trang Giới thiệu, từng chủ đề Giới thiệu, từng bài viết của hai chuyên mục, hai trang danh sách của chuyên mục, trang tìm kiếm và trang Liên hệ. */
const TRANSLATED = /^\/(?:gioi-thieu(?:\/[^/]+)?|(?:dong-chay-hoang-phap|tri-tue-phat-phap)(?:\/[^/]+)?|tim-kiem|lien-he)?$/;
/** Các trang danh sách có khung đã dịch. Trang con của chúng (một bài, một khu vực, một tượng) chưa có bản dịch nên vẫn về bản tiếng Việt. */
export const TRANSLATED_LISTS: readonly string[] = ["/tong-chi-tu-hoc", "/vu-tru-phat-giao", "/bao-tuong-phat-giao", "/van-hoa-viet-nam"];
/** Các địa chỉ hai đoạn của hai chuyên mục không phải là bài viết. */
const NOT_ARTICLES = new Set(["/tri-tue-phat-phap/hoc-tieng-tang", "/tri-tue-phat-phap/xem-thu"]);

/** "/en/gioi-thieu" → { lang: "en", path: "/gioi-thieu" }; địa chỉ tiếng Việt thì lang là null. */
export function splitLang(pathname: string): { lang: Lang | null; path: string } {
	const [, first = "", ...rest] = pathname.split("/");
	return isLang(first) ? { lang: first, path: `/${rest.join("/")}` } : { lang: null, path: pathname || "/" };
}

/** Địa chỉ của `href` trong một ngôn ngữ; trang không có bản dịch, liên kết ngoài và neo giữ nguyên. */
export function hrefIn(lang: Lang | null, href: string): string {
	if (!lang || !href.startsWith("/") || href.startsWith("//")) return href;
	const [, path, tail] = /^([^?#]*)(.*)$/.exec(href) as RegExpExecArray;
	const clean = path.length > 1 ? path.replace(/\/+$/, "") : path;
	// Lịch không có trang riêng: /lich-tu-hoc chuyển về khối Lịch của trang chủ (app/(public)/lich-tu-hoc/page.tsx).
	if (clean === "/lich-tu-hoc") return `/${lang}#lich-tu-hoc`;
	if (!TRANSLATED_LISTS.includes(clean) && (!TRANSLATED.test(clean) || NOT_ARTICLES.has(clean))) return href;
	return `/${lang}${clean === "/" ? "" : clean}${tail}`;
}

/** Trang đang mở, ở ngôn ngữ khác: trang không có bản dịch thì về trang chủ của ngôn ngữ đó. `null` là tiếng Việt. */
export function samePageIn(lang: Lang | null, pathname: string): string {
	const { path } = splitLang(pathname);
	if (!lang) return path;
	const there = hrefIn(lang, path);
	return there === path ? `/${lang}` : there;
}
