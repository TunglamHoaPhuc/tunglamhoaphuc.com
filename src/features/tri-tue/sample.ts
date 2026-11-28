// TẠM THỜI (xóa tệp này khi ghép nhánh lớp đọc của agent 3, cùng hai dòng gọi nó ở source.ts và contract.ts).
// Lớp đọc cũ chưa biết lọc theo loại, chưa có bộ bài: tệp này bù đúng phần thiếu đó khi `repo.listSeries` chưa có.
//  - lọc loại và bỏ phần của bộ ngay trong bộ nhớ, theo cùng quy tắc slug chuyên mục;
//  - chỉ khi đặt TRI_TUE_SAMPLE=1: dựng vài bộ mẫu từ chính các bài đang có (không ghi đâu cả) để xem thử khối "Bộ N phần".
import type { SeriesSummary, TriTuePost } from "./contract";
import { kindOfCategory } from "./model";
import type { SourcePage, TriTueSource } from "./source";
import type { ContentRepository } from "@/lib/tlhp-content/types";

const SAMPLE_ON = () => process.env.TRI_TUE_SAMPLE === "1";

const DURATIONS = ["45:10", "1:02:30", "28:45", "52:00", "36:20"];

function decorate(posts: TriTuePost[]): { posts: TriTuePost[]; series: SeriesSummary[] } {
	const out = posts.map((post) => ({ ...post }) as TriTuePost);
	out.forEach((post, index) => {
		const kind = kindOfCategory(post.category.slug);
		if (kind === "audio") post.media = { duration: DURATIONS[index % DURATIONS.length] };
		if (kind === "book") post.media = { bookAuthor: post.author || "Thích Tâm Hòa" };
	});
	const series: SeriesSummary[] = [];
	const take = (kind: "audio" | "video", count: number, slug: string, title: string, description: string) => {
		const parts = out.filter((p) => kindOfCategory(p.category.slug) === kind).slice(0, count);
		if (parts.length < 2) return;
		parts.forEach((part, position) => (part.series = { id: `mau-${slug}`, slug, title, position: position + 1, count: parts.length }));
		series.push({
			id: `mau-${slug}`,
			slug,
			title,
			description,
			coverUrl: parts[0].thumbnail?.src ?? null,
			partCount: parts.length,
			kind,
			latestDate: parts[0].publishedDate,
			viewsTotal: parts.reduce((sum, p) => sum + p.views, 0),
		});
	};
	take("audio", 4, "mau-giang-giai-kinh-duoc-su", "Giảng Giải Kinh Dược Sư (dữ liệu mẫu)", "Bộ bài giảng bốn phần, nghe liên tiếp từ phần I đến phần IV.");
	take("video", 3, "mau-bai-giang-video", "Chuỗi bài giảng video (dữ liệu mẫu)", "Ba phần video nối tiếp nhau.");
	return { posts: out, series };
}

/** Nguồn đã bù phần thiếu, hoặc chính nguồn đó khi lớp đọc đã có hàm của hợp đồng. */
export function withInterimData(source: TriTueSource, repo: ContentRepository & { listSeries?: unknown }): TriTueSource {
	if (typeof repo.listSeries === "function") return source;
	let cache: ReturnType<typeof decorate> | null = null;
	const everything = async () => {
		if (cache) return cache;
		const all: TriTuePost[] = [];
		for (let page = 1, pages = 1; page <= pages; page++) {
			const result = await source.posts({ page, pageSize: 60 });
			pages = result.pageCount;
			all.push(...result.items);
		}
		return (cache = SAMPLE_ON() ? decorate(all) : { posts: all, series: [] });
	};
	return {
		...source,
		series: async () => (await everything()).series,
		posts: async ({ kind, excludeSeriesParts, page = 1, pageSize }): Promise<SourcePage> => {
			const { posts } = await everything();
			const matching = posts.filter((p) => (!kind || kindOfCategory(p.category.slug) === kind) && !(excludeSeriesParts && p.series));
			const start = (page - 1) * pageSize;
			return { items: matching.slice(start, start + pageSize), total: matching.length, pageCount: Math.max(1, Math.ceil(matching.length / pageSize)) };
		},
	};
}
