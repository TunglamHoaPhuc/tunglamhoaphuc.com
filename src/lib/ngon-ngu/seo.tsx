// RV-13.2: thẻ hreflang. Chỉ có khi trang đó có bản dịch ĐÃ DUYỆT ở một ngôn ngữ đang mở; không có thì không thêm thẻ nào.
// Là thẻ <link> trong trang (React đưa lên <head>) chứ không nằm trong metadata: metadata phải hỏi D1 thì vinext gửi cả tiêu đề và thẻ og
// ở cuối <body>, và trang chủ cùng các trang Giới thiệu sẽ mất chúng trong <head>.
import { canonicalUrl } from "@/lib/site-url";
import { languagesOf, openLanguages, type ArticleKind } from "./ban-dich";
import { hrefIn, LANG_INFO } from "./dia-chi";
import { LANGS, type Lang } from "./giao-dien";

/** `path` là địa chỉ tiếng Việt; `langs` các ngôn ngữ có trang đó. Trang tiếng Việt và mọi bản dịch cùng mang một bộ thẻ. */
export function languageLinks(path: string, langs: readonly Lang[]): [code: string, href: string][] {
	if (!langs.length) return [];
	const own = canonicalUrl(path);
	return [["vi", own], ...langs.map((lang): [string, string] => [LANG_INFO[lang].code, canonicalUrl(hrefIn(lang, path))]), ["x-default", own]];
}

/** Các ngôn ngữ đang mở (trang chủ và trang Giới thiệu có ở mọi ngôn ngữ đang mở). */
export async function openCodes(): Promise<Lang[]> {
	const open = await openLanguages();
	return LANGS.filter((lang) => open[lang]);
}

/** Thẻ hreflang của trang `path`: trang khung thì theo các ngôn ngữ đang mở, bài hay chủ đề (`item`) thì theo bản dịch đã duyệt của nó. */
export async function Hreflang({ path, item }: { path: string; item?: { kind: ArticleKind; id: string } }) {
	const langs = item ? await languagesOf(item.kind, item.id) : await openCodes();
	return languageLinks(path, langs).map(([code, href]) => <link key={code} rel="alternate" hrefLang={code} href={href} />);
}
