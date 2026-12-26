// Kho Ảnh Tư Liệu (/kho-anh, RV-26.3): bộ → mốc → ảnh.
//
// Hôm nay mỗi bộ là một chuyên mục Dòng Chảy Hoằng Pháp, mỗi mốc là một bài đang hiển thị có album, năm là năm đăng bài trong D1. Không có
// năm nào do người viết mã đặt ra. Thêm một bộ biên soạn riêng (niên biểu do nhà chùa duyệt): trả thêm một `KhoAnhBo` ở `loadSets`, mốc của
// nó mang sẵn `photos` nên không cần bài viết đi kèm; các trang và sitemap không phải sửa.
import { cache } from "react";
import type { AlbumPhoto } from "@/features/khoa-tu/Album";
import { DONG_CHAY_SECTION } from "@/lib/dong-chay";
import { getContentRepository } from "@/lib/tlhp-content/repository";
import { live, type D1Like } from "@/lib/tlhp-content/sources/d1";
import type { ContentRepository, PostSummary } from "@/lib/tlhp-content/types";
import { absoluteUrl, PUBLIC_ORIGIN } from "@/lib/site-url";
import { siteDb } from "@/lib/v3-db";

export const KHO_ANH_PATH = "/kho-anh";
export const KHO_ANH_TITLE = "Kho Ảnh Tư Liệu";
export const KHO_ANH_TEXT = "Hình ảnh các khóa tu, đại lễ và Phật sự tại Tùng Lâm Hòa Phúc, xếp theo từng năm.";

export type KhoAnhMoc = {
	/** Duy nhất trong bộ; cũng là mã neo `#moc-…` trên trang. */
	slug: string;
	title: string;
	/** YYYY-MM-DD. */
	date: string;
	summary: string;
	cover: string | null;
	count: number;
	/** Trang bài viết; bộ biên soạn riêng có thể không có. */
	href?: string;
	/** Ảnh có sẵn của mốc; không có thì trình duyệt hỏi /api/public/kho-anh khi cuộn tới. */
	photos?: AlbumPhoto[];
};
export type KhoAnhBo = { slug: string; title: string; path: string; cover: string | null; count: number; moc: KhoAnhMoc[] };

const SUMMARY_MAX = 170;
const short = (text: string) => {
	const plain = text.replace(/\s+/g, " ").trim();
	if (plain.length <= SUMMARY_MAX) return plain;
	const cut = plain.slice(0, SUMMARY_MAX);
	return `${cut.slice(0, cut.lastIndexOf(" ")).replace(/[\s,.;:–-]+$/, "")}…`;
};

/** Chỉ ảnh nằm trong kho của chùa: vài bài cũ gắn ảnh báo chí ở host khác, không phải ảnh tư liệu của chùa. */
const ownPicture = (src: string | null | undefined): src is string => !!src?.startsWith("/anh-goc/");
const yearOf = (date: string) => date.match(/^((?:19|20)\d{2})-\d{2}-\d{2}/)?.[1] ?? null;

/**
 * Các bộ, theo thứ tự chuyên mục; mốc xếp từ cũ đến mới. `counts` là số ảnh đếm được trong album (mã bài → số ảnh); không đếm được
 * (`null`) thì dùng số bài đã ghi. Bài không có ảnh, không có chuyên mục hay không có ngày hợp lệ thì không thành mốc.
 */
export function buildSets(posts: readonly PostSummary[], order: readonly { slug: string; name: string }[], counts: ReadonlyMap<string, number> | null): KhoAnhBo[] {
	return order.flatMap(({ slug, name }) => {
		const moc = posts
			.filter((post) => post.category?.slug === slug && yearOf(post.publishedDate))
			.map((post) => ({ post, count: counts ? (counts.get(post.id) ?? 0) : post.galleryCount }))
			.filter(({ count }) => count > 0)
			.map(({ post, count }): KhoAnhMoc => ({
				slug: post.slug,
				title: post.title.trim(),
				date: post.publishedDate.slice(0, 10),
				summary: short(post.summary),
				cover: ownPicture(post.thumbnail?.src) ? post.thumbnail.src : null,
				count,
				href: `/${DONG_CHAY_SECTION}/${post.slug}`,
			}))
			.sort((a, b) => a.date.localeCompare(b.date) || a.slug.localeCompare(b.slug));
		if (!moc.length) return [];
		return [{ slug, title: name.trim() || slug, path: `${KHO_ANH_PATH}/${slug}`, cover: moc.findLast((m) => m.cover)?.cover ?? null, count: moc.reduce((sum, m) => sum + m.count, 0), moc }];
	});
}

/** Các mốc gom theo năm, năm cũ trước. */
export function byYear(moc: readonly KhoAnhMoc[]): { year: string; moc: KhoAnhMoc[]; count: number }[] {
	const years = new Map<string, KhoAnhMoc[]>();
	for (const m of moc) years.set(m.date.slice(0, 4), [...(years.get(m.date.slice(0, 4)) ?? []), m]);
	return [...years].sort(([a], [b]) => a.localeCompare(b)).map(([year, list]) => ({ year, moc: list, count: list.reduce((sum, m) => sum + m.count, 0) }));
}

/** Một năm trên dòng thời gian của /kho-anh, gom từ mọi bộ. */
export type KhoAnhNam = {
	year: string;
	posts: number;
	count: number;
	/** Tối đa 4 ảnh bìa thật, rải đều trong năm. */
	covers: { src: string; title: string }[];
	sets: { slug: string; title: string; path: string; posts: number; count: number }[];
};
const COVERS = 4;

/** Các năm có ảnh, năm cũ trước; không có bộ nào thì không có năm nào. */
export function yearsOfSets(sets: readonly KhoAnhBo[]): KhoAnhNam[] {
	return byYear(sets.flatMap((set) => set.moc)).map(({ year, moc, count }) => {
		const pictured = new Map(
			[...moc]
				.sort((a, b) => a.date.localeCompare(b.date) || a.slug.localeCompare(b.slug))
				.flatMap((m): [string, string][] => (m.cover ? [[m.cover, m.title]] : [])),
		);
		const all = [...pictured].map(([src, title]) => ({ src, title }));
		const covers = all.length <= COVERS ? all : Array.from({ length: COVERS }, (_, i) => all[Math.floor((i * all.length) / COVERS)]);
		const own = sets.flatMap(({ slug, title, path, moc: list }) => {
			const inYear = list.filter((m) => m.date.startsWith(year));
			return inYear.length ? [{ slug, title, path, posts: inYear.length, count: inYear.reduce((sum, m) => sum + m.count, 0) }] : [];
		});
		return { year, posts: moc.length, count, covers, sets: own };
	});
}

/** JSON-LD của /kho-anh: trang sưu tập kèm danh sách bộ. Địa chỉ luôn là /kho-anh, không kèm `?nam=`. */
export function collectionJsonLd(sets: readonly KhoAnhBo[], origin: string = PUBLIC_ORIGIN, head: { title: string; description: string } = { title: KHO_ANH_TITLE, description: KHO_ANH_TEXT }) {
	return {
		"@context": "https://schema.org",
		"@type": "CollectionPage",
		name: head.title,
		description: head.description,
		url: absoluteUrl(KHO_ANH_PATH, origin),
		inLanguage: "vi",
		mainEntity: { "@type": "ItemList", itemListElement: sets.map((set, i) => ({ "@type": "ListItem", position: i + 1, name: set.title, url: absoluteUrl(set.path, origin) })) },
	};
}

/** Số ảnh có thật trong album của từng bài đang hiển thị: `gallery_count` của bài cũ có chỗ ghi thừa, vài bài còn ghi có mà album trống. */
async function countPhotos(db: D1Like): Promise<Map<string, number>> {
	const { results } = await db
		.prepare(
			`select p.id, count(distinct coalesce(m.r2_key, m.url)) as n from post p join album_item ai on ai.album_id = p.album_id join media m on m.id = ai.media_id
			where p.section = ? and ${live("p")} and (m.r2_key is not null or m.url like '%tunglamhoaphuc.com/%') group by p.id`,
		)
		.bind(DONG_CHAY_SECTION)
		.all<{ id: string; n: number }>();
	return new Map(results.map((row) => [row.id, Number(row.n)]));
}

export async function readSets(repo: ContentRepository, db: D1Like | null): Promise<KhoAnhBo[]> {
	const posts: PostSummary[] = [];
	for (let page = 1; ; page++) {
		const result = await repo.listPosts({ section: DONG_CHAY_SECTION, sort: "newest", page, pageSize: 60 });
		posts.push(...result.items);
		if (page >= result.pageCount) break;
	}
	const counts = db
		? await countPhotos(db).catch((error: unknown) => {
				console.error("[kho-anh] không đếm được ảnh trong album, dùng số ghi ở bài", error);
				return null;
			})
		: null;
	return buildSets(posts, await repo.listCategories(DONG_CHAY_SECTION), counts);
}

/** Một lượt dựng trang chỉ đọc một lần (metadata và thân trang dùng chung). */
export const loadSets = cache(async (): Promise<KhoAnhBo[]> => readSets(await getContentRepository(), await siteDb()));

/** Ảnh của một mốc là bài Dòng Chảy đang hiển thị; `null` khi không có bài đó. */
export async function photosOf(slug: string, repo?: ContentRepository): Promise<AlbumPhoto[] | null> {
	const post = await (repo ?? (await getContentRepository())).getPostBySlug(slug, DONG_CHAY_SECTION);
	if (!post) return null;
	const seen = new Set<string>();
	return post.gallery
		.filter(({ src }) => ownPicture(src) && !seen.has(src) && seen.add(src))
		.map(({ src, caption }, i) => ({ src, width: null, height: null, alt: caption.trim() || `${post.title.trim()}, ảnh ${i + 1}`, title: "", caption: caption.trim() }));
}
