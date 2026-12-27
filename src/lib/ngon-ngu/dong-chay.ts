// RV-13.2: danh sách Dòng Chảy Hoằng Pháp ở một bản dịch. Bài đã duyệt hiện bản dịch, bài và chuyên mục chưa dịch giữ chữ Việt, mang `lang="vi"`.
import type { DongChayCategoryInfo } from "@/data/dong-chay-hoang-phap-data";
import type { DongChayArticle } from "@/lib/dong-chay";
import { approvedArticles, type ApprovedArticle } from "./ban-dich";
import { translator } from "./chu";
import type { Lang, Strings } from "./giao-dien";

export const articleIn = (item: DongChayArticle, article: ApprovedArticle | undefined): DongChayArticle =>
	article ? { ...item, title: article.title, subtitle: article.subtitle, summary: article.summary } : { ...item, lang: "vi" };

/** Một trang danh sách (12 bài): chỉ hỏi bản dịch của các bài đang hiện. */
export async function articlesIn(items: DongChayArticle[], lang: Lang): Promise<DongChayArticle[]> {
	const done = await approvedArticles("post", items.map((item) => item.id), lang);
	return items.map((item) => articleIn(item, done.get(item.id)));
}

/** Tên chuyên mục do admin đặt: có bản dịch khi trùng tên bốn chuyên mục quen thuộc, không thì giữ chữ Việt. */
export function categoriesIn(categories: DongChayCategoryInfo[], strings: Strings): DongChayCategoryInfo[] {
	const t = translator(strings);
	const known = new Map(
		Object.entries({
			"Cộng Tu Định Kỳ": t("Cộng Tu Định Kỳ"),
			"Khóa Lễ Truyền Thống": t("Khóa Lễ Truyền Thống"),
			"Đại Lễ Sự Kiện": t("Đại Lễ Sự Kiện"),
			"Tịnh Độ Nhân Gian": t("Tịnh Độ Nhân Gian"),
		}).map(([name, own]) => [name.toLocaleLowerCase("vi"), own]),
	);
	return categories.map((category) => {
		const label = known.get(category.label.normalize("NFC").trim().toLocaleLowerCase("vi"));
		return label ? { ...category, label } : { ...category, lang: "vi" };
	});
}
