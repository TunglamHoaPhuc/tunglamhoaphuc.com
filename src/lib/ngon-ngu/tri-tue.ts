// RV-13.2: trang Trí Tuệ Phật Pháp ở một bản dịch, từ chính mô hình của trang tiếng Việt. Tên khối và nút là bản dịch của chữ mặc định; câu do
// admin viết riêng chưa có bản dịch thì bỏ trống. Kệ sách, các bộ bài và thẻ sách của Phòng đọc giữ chữ Việt.
import { isShelfOnlyId } from "@/features/tri-tue/readable-books";
import type { TtItem, TtPage, TtReadingCard, TtSection } from "@/features/tri-tue/model";
import type { Kind } from "@/lib/tlhp-site/triTueSettings";
import { approvedArticles, type ApprovedArticle } from "./ban-dich";
import { type T, translator } from "./chu";
import { hrefIn } from "./dia-chi";
import { textKey, type Lang, type Strings } from "./giao-dien";

/** Chữ mặc định của các khối (TRI_TUE_DEFAULTS) và bản dịch của nó; chữ admin viết khác đi thì chưa có bản dịch. */
const defaultTexts = (t: T): Record<string, string> => ({
	"Tổng hợp bài viết, câu chuyện, pháp âm & video lưu thông pháp bảo của Tùng Lâm Hòa Phúc.": t("Tổng hợp bài viết, câu chuyện, pháp âm & video lưu thông pháp bảo của Tùng Lâm Hòa Phúc."),
	"Đọc sách": t("Đọc sách"),
	"Học Tiếng Tạng (Sara Book)": t("Học Tiếng Tạng (Sara Book)"),
	"Học tiếng Tạng qua bộ giáo trình Sara Book, có giọng đọc và trợ lý AI.": t("Học tiếng Tạng qua bộ giáo trình Sara Book, có giọng đọc và trợ lý AI."),
	"Vào học ngay": t("Vào học ngay"),
	"Gõ một từ trong tên bài, tên bộ hoặc nội dung; gõ không dấu cũng được.": t("Gõ một từ trong tên bài, tên bộ hoặc nội dung; gõ không dấu cũng được."),
	"Tìm trong kho": t("Tìm trong kho"),
});

const postId = (item: TtItem) => (item.isSeries ? "" : item.key.replace(/^post:/, ""));

function itemIn(item: TtItem, done: ReadonlyMap<string, ApprovedArticle>, lang: Lang): TtItem {
	// Bộ bài và sách chỉ có trên kệ chưa có trang ở bản dịch: thẻ dẫn về trang tiếng Việt.
	if (item.isSeries || isShelfOnlyId(postId(item))) return { ...item, lang: "vi" };
	const article = done.get(postId(item));
	const own = { ...item, href: hrefIn(lang, item.href) };
	return article ? { ...own, title: article.title, excerpt: article.summary || article.subtitle } : { ...own, lang: "vi" };
}

/** Phần thuần: `done` là các bản dịch đã duyệt theo id bài. */
export function triTuePageWith(page: TtPage, done: ReadonlyMap<string, ApprovedArticle>, lang: Lang, strings: Strings): TtPage {
	const t = translator(strings);
	const texts = defaultTexts(t);
	const own = (source: string) => (Object.hasOwn(texts, textKey(source)) ? texts[textKey(source)] : "");
	const titles: Record<Kind, string> = { book: t("Sách & Ấn phẩm"), article: t("Bài viết"), audio: t("Pháp âm"), video: t("Video") };
	const more: Record<Kind, string> = { book: t("Xem tất cả sách"), article: t("Xem tất cả bài viết"), audio: t("Xem tất cả pháp âm"), video: t("Xem tất cả video") };

	const card = (from: TtReadingCard): TtReadingCard => {
		const title = own(from.title);
		const text = own(from.text);
		const words = title && (text || !from.text) ? { title, text } : { title: from.title, text: from.text, lang: "vi" };
		return { ...from, ...words, ctaLabel: from.ctaLabel && (own(from.ctaLabel) || t("XEM CHI TIẾT")) };
	};

	const section = (from: TtSection): TtSection => {
		switch (from.id) {
			case "featured":
				return { ...from, items: from.items.map((item) => itemIn(item, done, lang)) };
			case "reading":
				return { ...from, cards: from.cards.map(card) };
			case "invite": {
				const { invite } = from;
				return { ...from, invite: { ...invite, title: t("Tìm điều quý vị cần"), text: own(invite.text), ctaLabel: own(invite.ctaLabel), ctaHref: hrefIn(lang, invite.ctaHref) } };
			}
			default: {
				const block = { ...from.block, title: titles[from.id], lead: "", moreLabel: from.block.moreLabel && more[from.id] };
				// Kệ sách mở thẳng trình đọc, chỉ có tiếng Việt: giữ nguyên tên và địa chỉ.
				return { ...from, block, items: from.items.map((item) => (from.id === "book" ? { ...item, lang: "vi" } : itemIn(item, done, lang))) };
			}
		}
	};

	return {
		header: { ...page.header, title: t("Trí Tuệ Phật Pháp"), text: own(page.header.text) },
		kinds: page.kinds.map((entry) => ({ ...entry, label: titles[entry.kind] })),
		sections: page.sections.map(section),
	};
}

export async function triTueIn(page: TtPage, lang: Lang, strings: Strings): Promise<TtPage> {
	const ids = page.sections.flatMap((section) => ("items" in section && section.id !== "book" ? section.items.map(postId) : []));
	return triTuePageWith(page, await approvedArticles("post", [...new Set(ids.filter(Boolean))], lang), lang, strings);
}
