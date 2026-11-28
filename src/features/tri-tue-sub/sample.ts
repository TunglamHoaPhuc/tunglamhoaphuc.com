// DỮ LIỆU MẪU CỤC BỘ, chỉ để dựng và thử giao diện khi lớp đọc bộ bài của agent 3 chưa có. BỎ TỆP NÀY KHI GHÉP.
// Chỉ bật khi đặt TT_SUB_SAMPLE=1 (và không phải production): lấy vài bài thật của kho đang chạy (snapshot cục bộ) gom thành bộ.
import type { PostSummary } from "@/lib/tlhp-content/types";
import { TRI_TUE_SECTION } from "@/lib/wisdom";
import { kindOfPost } from "./kind";
import type { SeriesDetail, SeriesRef, SubKind, SubRepo } from "./types";

const kindOf = (p: PostSummary): SubKind => kindOfPost(p.category.slug, p.title);

export function sampleEnabled(): boolean {
	return process.env.TT_SUB_SAMPLE === "1" && process.env.NODE_ENV !== "production";
}

const TITLES: Record<SubKind, [string, string, string]> = {
	audio: ["bo-phap-am-mau", "Bộ pháp âm mẫu", "Các thời pháp nghe liên tiếp theo thứ tự."],
	video: ["bo-video-mau", "Bộ video mẫu", "Các buổi giảng xem liên tiếp theo thứ tự."],
	book: ["bo-sach-mau", "Bộ sách mẫu", "Các ấn phẩm trong một bộ."],
	article: ["bo-bai-viet-mau", "Bộ bài viết mẫu", "Chuỗi bài đọc nối nhau."],
};

export function withSample(repo: SubRepo): SubRepo {
	let cache: Promise<{ details: SeriesDetail[]; refs: Map<string, SeriesRef> }> | null = null;
	const build = () =>
		(cache ??= (async () => {
			const all: PostSummary[] = [];
			const first = await repo.listPosts({ section: TRI_TUE_SECTION, pageSize: 60, page: 1 });
			all.push(...first.items);
			for (let p = 2; p <= first.pageCount; p++) all.push(...(await repo.listPosts({ section: TRI_TUE_SECTION, pageSize: 60, page: p })).items);
			const details: SeriesDetail[] = [];
			const refs = new Map<string, SeriesRef>();
			for (const kind of ["audio", "video", "article", "book"] as SubKind[]) {
				const parts = all.filter((p) => kindOf(p) === kind).slice(0, 4);
				if (parts.length < 2) continue;
				const [slug, title, description] = TITLES[kind];
				parts.forEach((p, i) => refs.set(p.id, { id: `mau-${kind}`, slug, title, position: i + 1, count: parts.length }));
				details.push({
					id: `mau-${kind}`,
					slug,
					title,
					description,
					coverUrl: (parts[0].thumbnail ?? parts[0].banner)?.src ?? null,
					partCount: parts.length,
					kind,
					latestDate: parts.map((p) => p.publishedDate).sort().at(-1) ?? "",
					viewsTotal: parts.reduce((n, p) => n + p.views, 0),
					parts,
				});
			}
			return { details, refs };
		})());
	return {
		...repo,
		listPosts: async (query) => {
			const page = await repo.listPosts(query);
			const { refs } = await build();
			return { ...page, items: page.items.map((p) => ({ ...p, series: refs.get(p.id) ?? null })) as PostSummary[] };
		},
		getPostBySlug: (slug, section) => repo.getPostBySlug(slug, section),
		listSeries: async () => (await build()).details.map((d) => ({ id: d.id, slug: d.slug, title: d.title, description: d.description, coverUrl: d.coverUrl, partCount: d.partCount, kind: d.kind, latestDate: d.latestDate, viewsTotal: d.viewsTotal })),
		getSeries: async (_section, slug) => (await build()).details.find((d) => d.slug === slug) ?? null,
	};
}
