// Những trang công khai mà sitemap.xml liệt kê, cùng tập địa chỉ với sitemap của www (src/libs/seo.ts `sitemapEntries`) trừ:
//   - /lich-tu-hoc: V3 chuyển hướng về trang chủ (src/app/(public)/lich-tu-hoc/page.tsx), nên không được nằm trong sitemap. Có trang
//     danh sách thật thì thêm lại vào FIXED_PATHS;
//   - địa chỉ đã chuyển hướng cố định (MOVED_PATHS): ghi địa chỉ mới (Tông Chỉ "tiep-buoc-thay-toi").
// Không có /tim-kiem (noindex), /tra-cuu-bai-vi và /kiem-tra-anh (trang nội bộ), /bao-tuong (chuyển hướng).
// `/lien-he` do việc khác thêm trang; liệt kê ở đây như www.
import { bookPaths } from "@/lib/books/source";
import { eventSeriesPaths } from "@/lib/event-series/source";
import { topicPaths } from "@/lib/topics/source";
import { KHO_ANH_PATH } from "@/lib/kho-anh";
import { approvedRefs, openLanguages } from "@/lib/ngon-ngu/ban-dich";
import { hrefIn, TRANSLATED_LISTS } from "@/lib/ngon-ngu/dia-chi";
import { LANGS } from "@/lib/ngon-ngu/giao-dien";
import { getContentRepository } from "@/lib/tlhp-content/repository";
import type { ContentRepository } from "@/lib/tlhp-content/types";
import { canonicalPath } from "@/lib/site-url";
import { toSlug } from "@/lib/schedule-detail";

export const DONG_CHAY_PATH = "/dong-chay-hoang-phap";
export const TRI_TUE_PATH = "/tri-tue-phat-phap";
/** Cuốn sách nằm trong sitemap của www; các cuốn khác và từng chương do bookPaths() thêm. */
export const BOOK_PATH = "/tri-tue-phat-phap/di-qua-kho-vui-cuoc-doi";

/** Các trang không có dữ liệu phía sau: danh sách các chuyên mục và trang tĩnh. */
export const FIXED_PATHS = [
	"/",
	"/gioi-thieu",
	"/tong-chi-tu-hoc",
	DONG_CHAY_PATH,
	"/vu-tru-phat-giao",
	"/bao-tuong-phat-giao",
	TRI_TUE_PATH,
	BOOK_PATH,
	"/tri-tue-phat-phap/hoc-tieng-tang",
	"/van-hoa-viet-nam",
	KHO_ANH_PATH,
	"/lien-he",
] as const;

export type SitemapEntry = { path: string; lastModified?: string };

const SECTIONS = [
	{ slug: "dong-chay-hoang-phap", path: DONG_CHAY_PATH },
	{ slug: "tri-tue-phat-phap", path: TRI_TUE_PATH },
];

const SUB_SLUG = /^[a-z0-9][a-z0-9-]*$/i;

/** /tri-tue-phat-phap/<chuyên mục còn bài> và /tri-tue-phat-phap/bo/<bộ còn phần hiển thị>. Chuyên mục thắng slug bài trùng tên. */
export async function triTueSubPaths(repo: ContentRepository): Promise<string[]> {
	const paths: string[] = [];
	try {
		const cats = typeof repo.listCategories === "function" ? await repo.listCategories("tri-tue-phat-phap") : [];
		for (const c of cats) if (c.count > 0 && SUB_SLUG.test(c.slug)) paths.push(`${TRI_TUE_PATH}/${c.slug}`);
		const listSeries = (repo as { listSeries?: (section: string) => Promise<{ slug: string; partCount: number }[]> }).listSeries;
		if (listSeries) for (const s of await listSeries.call(repo, "tri-tue-phat-phap")) if (s.partCount > 0) paths.push(`${TRI_TUE_PATH}/bo/${s.slug}`);
	} catch {
		// Nguồn không có chuyên mục hay bộ: không có trang con nào.
	}
	return paths;
}

/** Mọi trang công khai: các trang cố định, rồi từng bài, chủ đề, khu vực, tượng, sự kiện và khóa lễ. Mỗi địa chỉ một lần. */
export async function sitemapEntries(repository?: ContentRepository): Promise<SitemapEntry[]> {
	const repo = repository ?? (await getContentRepository());
	const entries: SitemapEntry[] = FIXED_PATHS.map((path) => ({ path }));

	// Trang con của chuyên mục Trí Tuệ Phật Pháp và trang bộ (kho chưa có hai hàm này, hoặc chưa có bảng bộ: bỏ qua).
	entries.push(...(await triTueSubPaths(repo)).map((path) => ({ path })));

	/** Địa chỉ tiếng Việt của từng bài và chủ đề, để ghép bản dịch của nó (RV-13). */
	const paths = new Map<string, string>();
	const photoSets = new Set<string>();
	for (const section of SECTIONS) {
		for (let page = 1; ; page++) {
			const result = await repo.listPosts({ section: section.slug, sort: "newest", page, pageSize: 60 });
			for (const post of result.items) {
				entries.push({ path: `${section.path}/${post.slug}`, lastModified: post.publishedDate.slice(0, 10) });
				paths.set(`post ${post.id}`, `${section.path}/${post.slug}`);
			}
			// Mỗi chuyên mục Dòng Chảy có bài kèm ảnh là một bộ của Kho Ảnh Tư Liệu.
			if (section.path === DONG_CHAY_PATH) for (const post of result.items) if (post.galleryCount > 0 && SUB_SLUG.test(post.category?.slug ?? "")) photoSets.add(post.category.slug);
			if (page >= result.pageCount) break;
		}
	}
	for (const slug of photoSets) entries.push({ path: `${KHO_ANH_PATH}/${slug}` });
	for (const topic of await repo.listAboutTopics()) {
		entries.push({ path: `/gioi-thieu/${topic.slug}` });
		paths.set(`page ${topic.id}`, `/gioi-thieu/${topic.slug}`);
	}
	for (const article of await repo.listTongChi()) entries.push({ path: `/tong-chi-tu-hoc/${article.slug}` });
	for (const area of await repo.listAreas()) entries.push({ path: `/vu-tru-phat-giao/${area.slug}` });
	for (const statue of await repo.listStatues()) entries.push({ path: statue.href });
	// Mỗi sự kiện và khóa lễ định kỳ có trang riêng (/lich-tu-hoc/<slug>), chỉ vào được bằng liên kết.
	const schedule = await repo.getSchedule();
	for (const event of schedule.events) if (!event.programId) entries.push({ path: `/lich-tu-hoc/${event.slug}` });
	for (const program of schedule.programs) entries.push({ path: `/lich-tu-hoc/${toSlug(program.title)}` });
	// Dòng sự kiện và kỳ đang hiện (RV-33); chưa có kỳ nào hay chưa có bảng thì không thêm gì.
	entries.push(...(await eventSeriesPaths()));
	// Chủ đề đang mở (RV-30.6); chưa có chủ đề nào đủ mục hay chưa có bảng thì không thêm gì.
	entries.push(...(await topicPaths()));
	// Các bản dịch đã duyệt của ngôn ngữ đang mở; chưa mở ngôn ngữ nào thì không thêm gì.
	const open = await openLanguages();
	for (const lang of LANGS) if (open[lang]) entries.push({ path: hrefIn(lang, "/") }, { path: hrefIn(lang, "/gioi-thieu") }, { path: hrefIn(lang, DONG_CHAY_PATH) }, { path: hrefIn(lang, TRI_TUE_PATH) }, { path: hrefIn(lang, "/lien-he") }, ...TRANSLATED_LISTS.map((path) => ({ path: hrefIn(lang, path) })));
	for (const { kind, id, lang } of await approvedRefs()) {
		const path = paths.get(`${kind} ${id}`);
		if (path) entries.push({ path: hrefIn(lang, path) });
	}
	// Sách có trình đọc và từng chương của sách (RV-24.2).
	entries.push(...(await bookPaths()));

	// Địa chỉ đã chuyển thì ghi địa chỉ mới; mỗi địa chỉ một lần, theo thứ tự gặp.
	const seen = new Set<string>();
	return entries
		.map((entry) => ({ ...entry, path: canonicalPath(entry.path) }))
		.filter(({ path }) => (seen.has(path) ? false : (seen.add(path), true)));
}
