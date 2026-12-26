// RV-13.2: trang tìm kiếm ở một bản dịch. Tìm vẫn chạy trên bài tiếng Việt; kết quả nào có bản dịch đã duyệt thì hiện tên và tóm tắt của bản dịch.
import type { SearchItem } from "@/lib/v3-search";
import { groupResults, SEARCH_GROUP_SIZE, SEARCH_PAGE_SIZE, type SearchQuery } from "@/lib/v3-search";
import { liveAbout, livePosts } from "@/lib/v3-live";
import { approvedArticles, type ApprovedArticle } from "./ban-dich";
import type { T } from "./chu";
import type { Lang } from "./giao-dien";

/** Một kết quả; `lang` là "vi" khi bản dịch của trang chưa có bản dịch của mục đó. */
export type ResultItem = SearchItem & { lang?: string };

/** Tên các chuyên mục được tìm (SEARCH_SECTIONS), theo slug. */
export const sectionNames = (t: T): Record<string, string> => ({
	"dong-chay-hoang-phap": t("Dòng Chảy Hoằng Pháp"),
	"tong-chi-tu-hoc": t("Tông Chỉ Tu Học"),
	"tri-tue-phat-phap": t("Trí Tuệ Phật Pháp"),
	"gioi-thieu": t("Giới thiệu"),
	"vu-tru-phat-giao": t("Vũ Trụ Phật Giáo"),
	"bao-tuong-phat-giao": t("Bảo Tượng Phật Giáo"),
	"lich-tu-hoc": t("Lịch tu học"),
});

/** Các kết quả mà trang đang vẽ: vài kết quả đầu của mỗi chuyên mục, hoặc một trang của một chuyên mục. */
export function shownResults(results: SearchItem[], query: SearchQuery): SearchItem[] {
	const groups = groupResults(results);
	if (!query.section) return groups.flatMap((group) => group.items.slice(0, SEARCH_GROUP_SIZE));
	const items = groups.find((group) => group.section.slug === query.section)?.items ?? [];
	return items.slice((query.page - 1) * SEARCH_PAGE_SIZE, query.page * SEARCH_PAGE_SIZE);
}

/** Thay chữ của các kết quả có trong `done` (theo địa chỉ); bỏ thân bài tiếng Việt để kết quả hiện tóm tắt đã dịch thay cho đoạn trích. */
export const withTranslations = (results: SearchItem[], done: ReadonlyMap<string, ApprovedArticle>): ResultItem[] =>
	results.map((item) => {
		const article = done.get(item.href);
		if (!article) return { ...item, lang: "vi" };
		const { section, href, date, bareTitle, bareText } = item;
		return { section, href, date, bareTitle, bareText, title: article.title, text: article.summary || article.subtitle };
	});

export async function resultsIn(results: SearchItem[], query: SearchQuery, lang: Lang): Promise<ResultItem[]> {
	const shown = shownResults(results, query);
	const done = new Map<string, ApprovedArticle>();
	const collect = async (kind: "post" | "page", section: string, list: () => Promise<{ id: string; slug: string }[]>) => {
		const wanted = new Set(shown.filter((item) => item.section === section).map((item) => item.href));
		if (!wanted.size) return;
		const entries = (await list()).filter((entry) => wanted.has(`/${section}/${entry.slug}`));
		const articles = await approvedArticles(kind, entries.map((entry) => entry.id), lang);
		for (const { id, slug } of entries) {
			const article = articles.get(id);
			if (article) done.set(`/${section}/${slug}`, article);
		}
	};
	await Promise.all([
		collect("post", "dong-chay-hoang-phap", () => livePosts("dong-chay-hoang-phap")),
		collect("post", "tri-tue-phat-phap", () => livePosts("tri-tue-phat-phap")),
		collect("page", "gioi-thieu", liveAbout),
	]);
	return withTranslations(results, done);
}
