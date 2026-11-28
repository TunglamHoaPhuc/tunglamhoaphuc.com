// Nguồn đọc của các trang con: kho nội dung của V3 cộng với bộ bài. Chưa có bảng bộ thì không có bộ nào (không ném lỗi).
import { getContentRepository } from "@/lib/tlhp-content/repository";
import type { ContentRepository, PostSeries, SeriesDetail, SeriesSummary } from "@/lib/tlhp-content/types";
import { TRI_TUE_SECTION } from "@/lib/wisdom";

export const subRepo = (): Promise<ContentRepository> => getContentRepository();

export async function seriesList(repo: ContentRepository): Promise<SeriesSummary[]> {
	try {
		return (await repo.listSeries(TRI_TUE_SECTION)).filter((s) => s.partCount > 0);
	} catch {
		return [];
	}
}

/** Một bộ còn ít nhất một phần hiển thị, hoặc null: trang bộ trả 404 khi null. */
export async function seriesDetail(repo: ContentRepository, slug: string): Promise<SeriesDetail | null> {
	try {
		const found = await repo.getSeries(TRI_TUE_SECTION, slug);
		return found && found.parts.length > 0 ? found : null;
	} catch {
		return null;
	}
}

/** Bộ mà một bài thuộc về (để vẽ "Các phần khác trong bộ"), hoặc null. Bài đã mang `series` (D1: null hoặc bộ) thì không dò gì; chỉ nguồn không nói gì về bộ (snapshot, B2: không có bộ) mới dò, và khi đó
 * danh sách bộ rỗng nên không quét. */
export async function seriesOfPost(repo: ContentRepository, post: { id: string; series?: PostSeries | null }): Promise<SeriesDetail | null> {
	if (post.series === null) return null;
	if (post.series?.slug) return seriesDetail(repo, post.series.slug);
	for (const summary of await seriesList(repo)) {
		const detail = await seriesDetail(repo, summary.slug);
		if (detail?.parts.some((p) => p.id === post.id)) return detail;
	}
	return null;
}
