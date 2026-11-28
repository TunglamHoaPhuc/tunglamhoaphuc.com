// Trang Trí Tuệ Phật Pháp, phần các trang con: danh sách theo loại (12 mục, tìm, sắp xếp, bộ gom thành một mục), giải tuyến
// chuyên mục thắng slug bài trùng, bộ không còn phần hiển thị thì không có trang, sitemap, và giới hạn tham số của API.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { findSubCategory, fold, kindOfSlug, MAX_PAGE, MAX_Q, normalizeSubQuery, SUB_PAGE_SIZE, subPage } from "@/features/tri-tue-sub/query";
import { seriesDetail, seriesList, seriesOfPost } from "@/features/tri-tue-sub/source";
import type { SeriesDetail, SeriesSummary, SubRepo } from "@/features/tri-tue-sub/types";
import { createD1Repository } from "@/lib/tlhp-content/sources/d1";
import type { PostQuery, PostSummary } from "@/lib/tlhp-content/types";
import { triTueSubPaths, sitemapEntries } from "@/lib/v3-sitemap";
import { livePost } from "@/lib/v3-live";
import { TRI_TUE_SECTION } from "@/lib/wisdom";
import { createFakeD1 } from "../helpers/d1";

const cat = (slug: string, name = slug) => ({ slug, name });
const post = (id: string, categorySlug: string, extra: Partial<PostSummary> & { series?: unknown } = {}): PostSummary =>
	({ id, slug: `bai-${id}`, title: `Bài ${id}`, subtitle: "", section: TRI_TUE_SECTION, category: cat(categorySlug), author: "", publishedDate: "2026-01-01", views: 0, thumbnail: null, banner: null, summary: "", galleryCount: 0, pinned: false, ...extra }) as PostSummary;

function repoOf(posts: PostSummary[], series: SeriesDetail[] | null, categories = [{ ...cat("phap-am"), count: 1 }]): SubRepo {
	const summaries: SeriesSummary[] = (series ?? []).map((d) => ({ ...d, parts: undefined }) as unknown as SeriesSummary);
	return {
		async listPosts(query: PostQuery = {}) {
			const all = posts.filter((p) => !query.section || p.section === query.section);
			const size = query.pageSize ?? 12;
			const page = query.page ?? 1;
			return { items: all.slice((page - 1) * size, page * size), total: all.length, page, pageSize: size, pageCount: Math.max(1, Math.ceil(all.length / size)) };
		},
		async listCategories() {
			return categories;
		},
		...(series ? { listSeries: async () => summaries, getSeries: async (_s: string, slug: string) => series.find((x) => x.slug === slug) ?? null } : {}),
	} as unknown as SubRepo;
}

const detail = (slug: string, kind: SeriesSummary["kind"], parts: PostSummary[], extra: Partial<SeriesSummary> = {}): SeriesDetail => ({ id: `s-${slug}`, slug, title: `Bộ ${slug}`, description: "mô tả", coverUrl: null, partCount: parts.length, kind, latestDate: "2026-06-01", viewsTotal: 99, parts, ...extra });

// ── tham số ─────────────────────────────────────────────────────────────────

test("tham số API bị giới hạn: loại, sắp xếp, trang, từ khóa, chuyên mục", () => {
	const f = normalizeSubQuery({ kind: "ma-doc", sort: "x", page: -4, q: "  a\u0000b   c  ", muc: "../etc" });
	assert.deepEqual(f, { kind: "all", sort: "moi-nhat", page: 1, q: "a b c", muc: "" });
	assert.equal(normalizeSubQuery({ page: 10 ** 9 }).page, MAX_PAGE);
	assert.equal(normalizeSubQuery({ page: Number("abc") }).page, 1);
	assert.equal(normalizeSubQuery({ q: "x".repeat(500) }).q.length, MAX_Q);
	assert.equal(normalizeSubQuery({ kind: "audio", sort: "xem-nhieu", muc: "cau-chuyen" }).muc, "cau-chuyen");
	assert.equal(fold("Pháp Âm Đại"), "phap am dai");
});

test("loại của slug chuyên mục theo quy tắc mediaTypeOf của hợp đồng", () => {
	assert.equal(kindOfSlug("phap-am"), "audio");
	assert.equal(kindOfSlug("video-phat-phap"), "video");
	assert.equal(kindOfSlug("an-pham-sach"), "book");
	assert.equal(kindOfSlug("cau-chuyen"), "article");
});

// ── danh sách ───────────────────────────────────────────────────────────────

test("trang con: lọc theo loại, 12 mục một trang, trang quá cuối lùi về trang cuối", async () => {
	const posts = [...Array.from({ length: 30 }, (_, i) => post(`a${i}`, "phap-am", { publishedDate: `2026-02-${String(i + 1).padStart(2, "0")}` })), post("v1", "video-phat-phap"), post("t1", "cau-chuyen")];
	const repo = repoOf(posts, []);
	const p1 = await subPage({ kind: "audio" }, repo);
	assert.equal(p1.items.length, SUB_PAGE_SIZE);
	assert.equal(p1.total, 30);
	assert.equal(p1.pageCount, 3);
	assert.equal(p1.items[0].title, "Bài a29", "mới nhất trước");
	assert.ok(p1.items.every((i) => i.kind === "audio"));
	const p3 = await subPage({ kind: "audio", page: 3 }, repo);
	assert.equal(p3.items.length, 6);
	assert.equal((await subPage({ kind: "audio", page: 99 }, repo)).page, 3);
	assert.equal((await subPage({ kind: "video" }, repo)).total, 1);
	assert.equal((await subPage({}, repo)).total, 32, "không nêu loại: mọi loại");
});

test("sắp xếp xem nhiều và tìm không dấu", async () => {
	const repo = repoOf([post("1", "phap-am", { title: "Pháp âm Địa Tạng", views: 5 }), post("2", "phap-am", { title: "Tâm kinh", views: 90, publishedDate: "2025-01-01" }), post("3", "phap-am", { title: "Kinh Vu Lan", views: 7, summary: "báo hiếu cha mẹ" })], []);
	assert.deepEqual((await subPage({ kind: "audio", sort: "xem-nhieu" }, repo)).items.map((i) => i.title), ["Tâm kinh", "Kinh Vu Lan", "Pháp âm Địa Tạng"]);
	assert.deepEqual((await subPage({ kind: "audio", q: "dia tang" }, repo)).items.map((i) => i.title), ["Pháp âm Địa Tạng"]);
	assert.deepEqual((await subPage({ kind: "audio", q: "BAO HIEU" }, repo)).items.map((i) => i.title), ["Kinh Vu Lan"]);
	assert.equal((await subPage({ kind: "audio", q: "khong co" }, repo)).total, 0);
	assert.equal((await subPage({ kind: "audio", q: "inh" }, repo)).total, 0, "từ khóa phải là đầu của một từ");
});

test("một bộ hiện thành một mục, phần của bộ không hiện lẻ; bộ cùng loại mới vào trang loại đó", async () => {
	const parts = [post("p1", "phap-am"), post("p2", "phap-am")];
	const refs = (i: number) => ({ id: "s-bo-a", slug: "bo-a", title: "Bộ bo-a", position: i + 1, count: 2 });
	const posts = [{ ...parts[0], series: refs(0) }, { ...parts[1], series: refs(1) }, post("le", "phap-am")] as PostSummary[];
	const repo = repoOf(posts, [detail("bo-a", "audio", parts), detail("bo-v", "video", [post("v", "video-phat-phap")])]);
	const audio = await subPage({ kind: "audio" }, repo);
	assert.equal(audio.total, 2);
	const bo = audio.items.find((i) => i.isSeries);
	assert.equal(bo?.href, "/tri-tue-phat-phap/bo/bo-a");
	assert.equal(bo?.partCount, 2);
	assert.ok(!audio.items.some((i) => i.title === "Bài p1"));
	assert.equal((await subPage({ kind: "video" }, repo)).items.filter((i) => i.isSeries).length, 1);
	assert.equal((await subPage({ kind: "book" }, repo)).total, 0);
});

test("chuyên mục bài viết cụ thể (muc) không kèm bộ và chỉ lấy bài của chuyên mục đó", async () => {
	const repo = repoOf([post("1", "cau-chuyen"), post("2", "bai-giang")], [detail("bo-t", "article", [post("3", "cau-chuyen")])]);
	assert.equal((await subPage({ kind: "article", muc: "cau-chuyen" }, repo)).total, 1);
	assert.equal((await subPage({ kind: "article" }, repo)).total, 3);
});

// ── bộ: đọc khoan dung, 404 khi hết phần ───────────────────────────────────

test("chưa có bảng bộ (lớp đọc không có hàm bộ hoặc ném lỗi): không có bộ, không lỗi", async () => {
	const none = repoOf([post("1", "phap-am")], null);
	assert.deepEqual(await seriesList(none), []);
	assert.equal(await seriesDetail(none, "bo-a"), null);
	assert.equal((await subPage({ kind: "audio" }, none)).total, 1);
	const broken = { ...none, listSeries: async () => { throw new Error("no such table: series"); }, getSeries: async () => { throw new Error("no such table: series"); } } as unknown as SubRepo;
	assert.deepEqual(await seriesList(broken), []);
	assert.equal(await seriesDetail(broken, "bo-a"), null);
});

test("bộ không còn phần hiển thị: seriesDetail trả null (trang bộ 404) và listSeries bỏ nó", async () => {
	const repo = repoOf([], [detail("rong", "audio", [], { partCount: 0 }), detail("co", "audio", [post("1", "phap-am")])]);
	assert.equal(await seriesDetail(repo, "rong"), null);
	assert.equal((await seriesDetail(repo, "co"))?.parts.length, 1);
	assert.equal(await seriesDetail(repo, "khong-co"), null);
	assert.deepEqual((await seriesList(repo)).map((s) => s.slug), ["co"]);
});

test("bộ của một bài: theo series của bài, hoặc dò các bộ; bài không thuộc bộ nào thì null", async () => {
	const a = post("1", "phap-am");
	const repo = repoOf([], [detail("bo-a", "audio", [a, post("2", "phap-am")])]);
	assert.equal((await seriesOfPost(repo, { id: "1" }))?.slug, "bo-a");
	assert.equal((await seriesOfPost(repo, { id: "1", series: { id: "s", slug: "bo-a", title: "", position: 1, count: 2 } }))?.slug, "bo-a");
	assert.equal(await seriesOfPost(repo, { id: "1", series: null }), null);
	assert.equal(await seriesOfPost(repo, { id: "khac" }), null);
});

// ── giải tuyến: chuyên mục thắng slug bài ──────────────────────────────────

function d1Repo() {
	const db = createFakeD1();
	db.insert("category", { id: "c1", slug: "phap-am", name: "Pháp Âm", kind: "post", section: TRI_TUE_SECTION });
	db.insert("category", { id: "c2", slug: "cau-chuyen", name: "Câu chuyện", kind: "post", section: TRI_TUE_SECTION });
	db.insert("category", { id: "c3", slug: "bai-giang", name: "Bài giảng", kind: "post", section: TRI_TUE_SECTION });
	db.insert("category", { id: "c4", slug: "rong", name: "Rỗng", kind: "post", section: TRI_TUE_SECTION });
	const p = (id: string, slug: string, category: string) => db.insert("post", { id, slug, title: `Tiêu đề ${slug}`, section: TRI_TUE_SECTION, category_id: category, published_date: "2026-08-23", content_html: "<p>x</p>" });
	p("p1", "phap-am-001", "c1");
	p("p2", "phap-am", "c1"); // bài có slug trùng chuyên mục "phap-am"
	p("p3", "cau-chuyen-mot", "c2");
	p("p4", "bai-giang-mot", "c3");
	return createD1Repository(db) as unknown as SubRepo;
}

test("slug chuyên mục trùng slug bài: chuyên mục thắng; bài vẫn mở được bằng mã", async () => {
	const repo = d1Repo();
	const found = await findSubCategory(repo, "phap-am");
	assert.equal(found?.kind, "audio");
	assert.equal(found?.name, "Pháp Âm");
	// Bài trùng slug không còn mở bằng slug (tuyến [slug] hỏi chuyên mục trước), nhưng livePost vẫn tìm được nó bằng mã.
	assert.equal((await livePost("p2", TRI_TUE_SECTION, repo))?.slug, "phap-am");
	// Slug không phải chuyên mục thì để tuyến bài lo.
	assert.equal(await findSubCategory(repo, "phap-am-001"), null);
	assert.equal(await findSubCategory(repo, "khong-co"), null);
	assert.equal(await findSubCategory(repo, "rong"), null, "chuyên mục không còn bài hiển thị thì không có trang");
});

test("nhiều chuyên mục bài viết: mỗi trang chỉ lấy bài của chuyên mục đó; loại khác lấy theo loại", async () => {
	const repo = d1Repo();
	const a = await findSubCategory(repo, "cau-chuyen");
	assert.equal(a?.muc, "cau-chuyen");
	assert.deepEqual((await subPage({ kind: a!.kind, muc: a!.muc }, repo)).items.map((i) => i.href), ["/tri-tue-phat-phap/cau-chuyen-mot"]);
	assert.equal((await findSubCategory(repo, "phap-am"))?.muc, "");
});

test("kho không có listCategories (lớp đọc rút gọn): không có trang con, không lỗi", async () => {
	assert.equal(await findSubCategory({ listPosts: async () => ({ items: [], total: 0, page: 1, pageSize: 12, pageCount: 1 }) } as unknown as SubRepo, "phap-am"), null);
});

// ── sitemap ─────────────────────────────────────────────────────────────────

test("sitemap: chuyên mục còn bài và bộ còn phần; không lỗi khi kho thiếu hai hàm", async () => {
	const repo = repoOf([post("1", "phap-am")], [detail("bo-a", "audio", [post("1", "phap-am")]), detail("rong", "audio", [], { partCount: 0 })], [{ ...cat("phap-am"), count: 3 }, { ...cat("trong"), count: 0 }]);
	assert.deepEqual(await triTueSubPaths(repo), ["/tri-tue-phat-phap/phap-am", "/tri-tue-phat-phap/bo/bo-a"]);
	assert.deepEqual(await triTueSubPaths({} as never), []);
	const full = { ...repo, listAboutTopics: async () => [], listTongChi: async () => [], listAreas: async () => [], listStatues: async () => [], getSchedule: async () => ({ events: [], programs: [], themes: [], quotes: [] }) } as unknown as SubRepo;
	const paths = (await sitemapEntries(full)).map((e) => e.path);
	assert.ok(paths.includes("/tri-tue-phat-phap/phap-am") && paths.includes("/tri-tue-phat-phap/bo/bo-a"));
	assert.equal(new Set(paths).size, paths.length, "mỗi địa chỉ một lần");
});

// ── ràng buộc của mã ────────────────────────────────────────────────────────

test("tuyến [slug] hỏi chuyên mục trước bài; trang con, trang bộ không đọc searchParams; không địa chỉ B2/ảnh ngoài", () => {
	const slugPage = readFileSync("src/app/(public)/tri-tue-phat-phap/[slug]/page.tsx", "utf8");
	assert.ok(slugPage.indexOf("findSubCategory(repo, slug)") < slugPage.indexOf("livePost(slug"), "chuyên mục phải được hỏi trước bài");
	assert.match(slugPage, /moved && !\(await findSubCategory\(repo, post\.slug\)\)/, "bài trùng slug chuyên mục không bị chuyển 301 về địa chỉ của chuyên mục");
	for (const file of ["src/app/(public)/tri-tue-phat-phap/[slug]/page.tsx", "src/app/(public)/tri-tue-phat-phap/bo/[slug]/page.tsx", "src/features/tri-tue-sub/pages.tsx"]) {
		const code = readFileSync(file, "utf8").split(String.fromCharCode(10)).filter((line) => !line.trim().startsWith("//")).join(" ");
		assert.doesNotMatch(code, /searchParams/, file);
	}
	for (const file of ["cards.tsx", "pages.tsx", "query.ts", "SubList.tsx", "source.ts"]) {
		const text = readFileSync(`src/features/tri-tue-sub/${file}`, "utf8");
		assert.doesNotMatch(text, /backblaze|\.b2\.|s3\.[a-z0-9-]+\.backblazeb2|https?:\/\/[^"'\s)]*(jpg|png|webp)/i, file);
	}
	const cards = readFileSync("src/features/tri-tue-sub/cards.tsx", "utf8");
	assert.match(cards, /width=\{box\.width\}\s*height=\{box\.height\}/, "mọi ảnh có width và height");
	const api = readFileSync("src/app/api/public/tri-tue/route.ts", "utf8");
	assert.match(api, /overLimit\(request, "tri-tue-search"/, "tìm kiếm có phanh theo người dùng");
});
