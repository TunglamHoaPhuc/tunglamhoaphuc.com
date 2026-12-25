// RV-26.3: Kho Ảnh Tư Liệu. Bộ, mốc và năm lấy từ dữ liệu; trang dựng đủ mốc nhưng không ảnh album nào nằm trong HTML; thiếu dữ liệu thì vẫn chạy.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SetListPage, SetPage, setText } from "@/features/kho-anh/SetPages";
import { buildSets, byYear, photosOf, readSets } from "@/lib/kho-anh";
import type { ContentRepository, PostSummary } from "@/lib/tlhp-content/types";
import type { D1Like } from "@/lib/tlhp-content/sources/d1";
import { sitemapEntries } from "@/lib/v3-sitemap";

const DAI_LE = { slug: "dai-le", name: "Đại Lễ" };
const TINH_DO = { slug: "tinh-do", name: "Tịnh Độ" };
const picture = (name: string) => ({ src: `/anh-goc/kho/${name}.webp`, position: "" });
const post = (id: string, date: string, galleryCount: number, over: Record<string, unknown> = {}) =>
	({ id, slug: `bai-${id}`, title: `Bài ${id}`, subtitle: "", section: "dong-chay-hoang-phap", category: DAI_LE, author: "", publishedDate: date, views: 0, thumbnail: picture(id), banner: null, summary: "", galleryCount, pinned: false, ...over }) as unknown as PostSummary;
const POSTS = [post("c", "2024-05-01", 30), post("a", "2018-03-02", 2), post("b", "2024-01-09T08:00:00", 5), post("khong-anh", "2020-01-01", 0), post("khong-ngay", "", 9), post("khac", "2021-01-01", 3, { category: TINH_DO })];

test("RV-26.3: mốc xếp từ cũ đến mới, năm lấy từ ngày đăng, bài không ảnh hay không ngày thì không thành mốc", () => {
	const [daiLe, tinhDo] = buildSets(POSTS, [DAI_LE, TINH_DO, { slug: "trong", name: "Trống" }], null);
	assert.deepEqual(daiLe.moc.map((m) => [m.slug, m.date, m.count]), [["bai-a", "2018-03-02", 2], ["bai-b", "2024-01-09", 5], ["bai-c", "2024-05-01", 30]]);
	assert.deepEqual(byYear(daiLe.moc).map((y) => [y.year, y.moc.length, y.count]), [["2018", 1, 2], ["2024", 2, 35]]);
	assert.equal(setText(daiLe), "3 bài, 37 ảnh, từ năm 2018 đến năm 2024.");
	assert.equal(setText(tinhDo), "1 bài, 3 ảnh, năm 2021.");
	assert.equal(buildSets(POSTS, [DAI_LE, TINH_DO, { slug: "trong", name: "Trống" }], null).length, 2, "chuyên mục không có ảnh không thành bộ");
});

test("RV-26.3: số ảnh đếm được thắng số ghi ở bài; album trống thì không thành mốc", () => {
	const [set] = buildSets(POSTS, [DAI_LE], new Map([["a", 1], ["c", 28]]));
	assert.deepEqual(set.moc.map((m) => [m.slug, m.count]), [["bai-a", 1], ["bai-c", 28]]);
});

test("RV-26.3: ảnh bìa ngoài kho của chùa thì bỏ, lời dẫn dài được cắt ở ranh giới chữ", () => {
	const [set] = buildSets([post("x", "2020-01-01", 1, { thumbnail: { src: "https://media.example.test/a.jpg", position: "" }, summary: "chữ ".repeat(100) })], [DAI_LE], null);
	assert.equal(set.moc[0].cover, null);
	assert.ok(set.moc[0].summary.length <= 171 && set.moc[0].summary.endsWith("chữ…"));
});

const repo = (over: Record<string, unknown> = {}) =>
	({
		async listPosts({ section, page = 1 }: { section: string; page?: number }) {
			const all = section === "dong-chay-hoang-phap" ? POSTS : [];
			return { items: page === 1 ? all.slice(0, 3) : all.slice(3), page, pageCount: 2, total: all.length };
		},
		async listCategories() { return [DAI_LE, TINH_DO]; },
		async listTongChi() { return []; },
		async listAboutTopics() { return []; },
		async listAreas() { return []; },
		async listStatues() { return []; },
		async getSchedule() { return { events: [], programs: [] }; },
		...over,
	}) as unknown as ContentRepository;

test("RV-26.3: đọc hết các trang bài; bảng album thiếu thì dùng số ghi ở bài, không lỗi", async () => {
	const broken = { prepare: () => { throw new Error("no such table: album_item"); } } as unknown as D1Like;
	const error = console.error;
	console.error = () => {};
	try {
		for (const db of [null, broken]) assert.deepEqual((await readSets(repo(), db)).map((s) => s.moc.length), [3, 1]);
	} finally {
		console.error = error;
	}
	assert.deepEqual(await readSets(repo({ listPosts: async () => ({ items: [], page: 1, pageCount: 0, total: 0 }) }), null), []);
});

test("RV-26.3: ảnh của một mốc: bỏ ảnh trùng và ảnh ngoài kho, chữ thay thế không trống; bài không có thì null", async () => {
	const gallery = [{ src: "/anh-goc/kho/1.webp", caption: "" }, { src: "/anh-goc/kho/1.webp", caption: "" }, { src: "https://media.example.test/x.jpg", caption: "" }, { src: "/anh-goc/kho/2.webp", caption: "Lễ rước" }];
	const photos = await photosOf("bai-a", repo({ getPostBySlug: async (slug: string, section: string) => (slug === "bai-a" && section === "dong-chay-hoang-phap" ? { ...POSTS[1], gallery } : null) }));
	assert.deepEqual(photos?.map((p) => [p.src, p.alt]), [["/anh-goc/kho/1.webp", "Bài a, ảnh 1"], ["/anh-goc/kho/2.webp", "Lễ rước"]]);
	assert.equal(await photosOf("khac", repo({ getPostBySlug: async () => null })), null);
});

test("RV-26.3: trang một bộ có đủ mốc, neo năm, hai nút kiểu xem; ảnh album chưa nằm trong HTML, ảnh bìa tải chậm", () => {
	const [set] = buildSets(POSTS, [DAI_LE], null);
	const html = renderToStaticMarkup(createElement(SetPage, { set }));
	for (const id of ["moc-bai-a", "moc-bai-b", "moc-bai-c", "nam-2018", "nam-2024"]) assert.ok(html.includes(`id="${id}"`), id);
	assert.match(html, /<a class="ka-chip" href="#nam-2018" aria-current="true">2018<\/a>/);
	assert.match(html, /<button type="button" aria-pressed="true">Kể chuyện<\/button><button type="button" aria-pressed="false">Lưới<\/button>/);
	assert.match(html, /Năm ghi theo ngày đăng bài/);
	assert.match(html, /Xem đủ 30 ảnh/);
	const lead = [...html.matchAll(/<div class="ka-lead"><img[^>]*>/g)].map((m) => m[0]);
	assert.equal(lead.length, 3);
	for (const img of lead) assert.match(img, /loading="lazy"/);
});

test("RV-26.3: trang danh sách dẫn tới từng bộ, từng năm và triển lãm Văn hóa; không có bộ nào vẫn dựng được", () => {
	const html = renderToStaticMarkup(createElement(SetListPage, { sets: buildSets(POSTS, [DAI_LE, TINH_DO], null) }));
	for (const href of ["/kho-anh/dai-le", "/kho-anh/dai-le#nam-2024", "/kho-anh/tinh-do", "/van-hoa-viet-nam"]) assert.ok(html.includes(`href="${href}"`), href);
	assert.match(renderToStaticMarkup(createElement(SetListPage, { sets: [] })), /<h1[^>]*>Kho Ảnh Tư Liệu<\/h1>/);
});

test("RV-26.3: sitemap có trang kho ảnh và từng bộ có ảnh", async () => {
	const paths = (await sitemapEntries(repo())).map((entry) => entry.path);
	for (const path of ["/kho-anh", "/kho-anh/dai-le", "/kho-anh/tinh-do"]) assert.equal(paths.filter((p) => p === path).length, 1, path);
});
