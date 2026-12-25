// RV-24.3: sách nhập ở màn "Sách" của admin hiện trên trang công khai: chỉ bản đã xuất bản, đọc khoan dung, thắng sách đóng gói cùng slug.
import assert from "node:assert/strict";
import { test } from "node:test";
import { loadTriTuePageFrom, repositorySource } from "@/features/tri-tue/source";
import { subGroups, subPage } from "@/features/tri-tue-sub/query";
import { OLD_GROUPS_KEY } from "@/lib/books/document";
import { readShelf } from "@/lib/books/read";
import { bookPaths, openBookFrom } from "@/lib/books/source";
import { loadShelf } from "@/lib/books/shelf";
import { chapterPath } from "@/lib/books/view";
import type { D1Like } from "@/lib/tlhp-content/sources/d1";
import type { ContentRepository, PostQuery, PostSummary } from "@/lib/tlhp-content/types";
import { addBook, openBooksDb } from "../helpers/books-db";

const VOLUMES = [
	{ title: "Quyển Thượng", chapters: [{ slug: "mo-dau", title: "Mở đầu", html: "<p>Lời mở đầu</p>" }, { slug: "phat-tam", title: "Phát tâm", html: "<p>Phát <strong>Bồ đề</strong> tâm</p>" }] },
	{ title: "Quyển Hạ", chapters: [{ slug: "ket", title: "Lời kết", html: "<p>Hồi hướng</p>" }] },
];
const PDF = { key: "sach/2026/12/sach-thu-0a1b2c3d.pdf", name: "ban in.pdf", size: 1234 };
const broken: D1Like = { prepare: () => ({ bind: () => ({ all: async () => { throw new Error("D1_ERROR: lỗi mạng"); } }) }) } as never;

test("sách đã xuất bản: tên, quyển, chương, lời văn đều lấy từ bản xuất bản", async () => {
	const t = openBooksDb();
	t.insert("media", { id: "bia", r2_key: "tunglamhoaphuc2/x/bia.webp", ...(await hasColumn(t.db, "media", "filename") ? { filename: "bia.webp", url: "", mime: "image/webp" } : {}) });
	addBook(t, "sach-thu", { meta: { title: "Sách Thử", author: "Tác giả", coverMediaId: "bia" }, volumes: VOLUMES });
	const found = await openBookFrom(t.db, "sach-thu");
	assert.ok(found);
	assert.deepEqual([found.book.title, found.book.author, found.book.volumes.map((v) => v.label)], ["Sách Thử", "Tác giả", ["Quyển Thượng", "Quyển Hạ"]]);
	assert.ok(found.book.cover.endsWith("/tunglamhoaphuc2/x/bia.webp"));
	assert.equal(chapterPath(found.book, { volume: 0, chapter: 1 }), "/tri-tue-phat-phap/sach-thu/phat-tam");
	assert.deepEqual(await found.chapter({ volume: 0, chapter: 1 }), { html: "<p>Phát <strong>Bồ đề</strong> tâm</p>" });
	assert.deepEqual((await found.texts()).map((item) => item.text.replace(/\s+/g, " ").trim()), ["Lời mở đầu", "Phát Bồ đề tâm", "Hồi hướng"]);
	assert.equal(found.pdf, null);
	assert.deepEqual((await bookPaths(t.db)).filter((entry) => entry.path.includes("sach-thu")), [
		{ path: "/tri-tue-phat-phap/sach-thu", lastModified: "2026-12-20" }, { path: "/tri-tue-phat-phap/sach-thu/phat-tam", lastModified: "2026-12-20" }, { path: "/tri-tue-phat-phap/sach-thu/ket", lastModified: "2026-12-20" },
	]);
});

test("PDF chỉ lộ ra khi sách bật cho tải và khóa tệp đúng dạng", async () => {
	const t = openBooksDb();
	addBook(t, "khong-cho", { meta: { pdf: PDF }, volumes: VOLUMES });
	addBook(t, "cho-tai", { meta: { pdf: PDF, pdfAllowed: true }, volumes: VOLUMES });
	addBook(t, "khoa-la", { meta: { pdf: { ...PDF, key: "tunglamhoaphuc2/x/anh.webp" }, pdfAllowed: true }, volumes: VOLUMES });
	assert.deepEqual([(await openBookFrom(t.db, "khong-cho"))?.pdf, (await openBookFrom(t.db, "khong-cho"))?.book.pdfSize], [null, null]);
	assert.deepEqual((await openBookFrom(t.db, "cho-tai"))?.pdf, PDF);
	assert.equal((await openBookFrom(t.db, "khoa-la"))?.pdf, null);
});

test("sách nháp, đã gỡ hoặc trong thùng rác không mở được, không lên kệ, không vào sitemap", async () => {
	const t = openBooksDb();
	addBook(t, "nhap", { volumes: VOLUMES, over: { status: "draft" } });
	addBook(t, "da-xoa", { volumes: VOLUMES, over: { deleted_at: "2026-12-21T00:00:00.000Z" } });
	addBook(t, "chua-xuat-ban", { volumes: VOLUMES, over: { published_json: null } });
	addBook(t, "hong", { volumes: VOLUMES, over: { published_json: "{hỏng" } });
	for (const slug of ["nhap", "da-xoa", "chua-xuat-ban", "hong"]) assert.equal(await openBookFrom(t.db, slug), null, slug);
	assert.deepEqual((await readShelf(t.db)).books, []);
	assert.ok((await bookPaths(t.db)).every((entry) => !/nhap|da-xoa|chua-xuat|hong$/.test(entry.path)));
});

test("cùng slug với sách đóng gói: bản đã xuất bản trong D1 thắng; gỡ xuất bản thì bản đóng gói trở lại", async () => {
	const t = openBooksDb();
	addBook(t, "loi-day-cua-duc-phat", { meta: { title: "Bản mới" }, volumes: VOLUMES });
	assert.equal((await openBookFrom(t.db, "loi-day-cua-duc-phat"))?.book.title, "Bản mới");
	t.exec("update book set status = 'draft'");
	assert.equal((await openBookFrom(t.db, "loi-day-cua-duc-phat"))?.book.title, "Lời Dạy Của Đức Phật");
});

test("chưa có bảng: năm sách đóng gói như cũ, kệ rỗng, không ném lỗi", async () => {
	const t = openBooksDb({ tables: false });
	assert.equal((await openBookFrom(t.db, "loi-day-cua-duc-phat"))?.book.title, "Lời Dạy Của Đức Phật");
	assert.equal(await openBookFrom(t.db, "sach-khac"), null);
	assert.deepEqual((await loadShelf(t.db)).books, []);
	assert.equal((await bookPaths(t.db)).length, (await bookPaths(null)).length);
});

test("D1 lỗi: sách đóng gói và kệ vẫn chạy; sách chỉ có trong D1 báo lỗi, không thành 404 giả", async (t) => {
	t.mock.method(console, "error", () => {});
	assert.equal((await openBookFrom(broken, "loi-day-cua-duc-phat"))?.book.title, "Lời Dạy Của Đức Phật");
	await assert.rejects(openBookFrom(broken, "sach-khac"));
	assert.deepEqual(await loadShelf(broken), { books: [], oldGroups: {} });
	assert.equal((await bookPaths(broken)).length, (await bookPaths(null)).length);
});

// ── Kệ sách và bộ lọc nhóm độc giả ──────────────────────────────────────────

const post = (id: string, over: Partial<PostSummary> = {}): PostSummary =>
	({ id, slug: `bai-${id}`, title: `Bài ${id}`, subtitle: "", section: "tri-tue-phat-phap", category: { slug: "an-pham-sach", name: "Ấn Phẩm & Sách" }, author: "", publishedDate: "2026-11-20", views: 1, thumbnail: null, banner: null, summary: "", galleryCount: 0, pinned: false, ...over }) as PostSummary;
const repoOf = (books: PostSummary[]) =>
	({
		listPosts: async ({ kind, page = 1, pageSize = 60 }: PostQuery = {}) => {
			const list = !kind || kind === "book" ? books : [];
			return { items: list.slice((page - 1) * pageSize, page * pageSize), total: list.length, page, pageCount: Math.max(1, Math.ceil(list.length / pageSize)) };
		},
		listSeries: async () => [], listCategories: async () => [], getTriTueSettings: async () => ({}), resolveMediaUrls: async () => ({}),
	}) as unknown as ContentRepository;

async function shelfHrefs(t: { db: D1Like }, books: PostSummary[]) {
	const page = await loadTriTuePageFrom({ ...repositorySource(repoOf(books)), shelf: () => readShelf(t.db) });
	const section = page.sections.find((s) => s.id === "book");
	return section && "items" in section ? section.items.map((item) => item.href.replace("/tri-tue-phat-phap/", "")) : [];
}

test("sách mới lên cùng kệ với năm sách cũ, ở cả trang chính lẫn trang con", async () => {
	const t = openBooksDb();
	addBook(t, "sach-moi", { meta: { title: "Sách Mới" }, volumes: VOLUMES });
	const books = [post("post-11691"), post("post-03")];
	const hrefs = await shelfHrefs(t, books);
	assert.equal(hrefs.length, 6);
	assert.ok(hrefs.includes("sach-moi"));
	const sub = await subPage({ kind: "book" }, repoOf(books), () => readShelf(t.db));
	assert.equal(sub.total, 6);
	assert.deepEqual(sub.items.find((item) => item.title === "Sách Mới")?.href, "/tri-tue-phat-phap/sach-moi");
	assert.equal(sub.items.find((item) => item.title === "Sách Mới")?.date, "10/12/2026");
});

test("sách mới trùng slug với sách cũ không hiện hai lần, dù sách cũ có bài hay chỉ nối thêm", async () => {
	const t = openBooksDb();
	addBook(t, "loi-day-cua-duc-phat", { meta: { title: "Lời Dạy, bản mới" }, volumes: VOLUMES });
	addBook(t, "di-qua-kho-vui-cuoc-doi", { meta: { title: "Đi Qua, bản mới" }, volumes: VOLUMES });
	const hrefs = await shelfHrefs(t, [post("post-11691"), post("post-03")]);
	assert.equal(hrefs.length, 5);
	assert.equal(new Set(hrefs).size, 5);
});

test("bài giới thiệu trùng tên với sách mới dẫn tới trình đọc, không thêm thẻ thứ hai", async () => {
	const t = openBooksDb();
	addBook(t, "sach-moi", { meta: { title: "Sách Mới" }, volumes: VOLUMES });
	const hrefs = await shelfHrefs(t, [post("a", { title: "sách  mới", slug: "gioi-thieu-sach-moi" })]);
	assert.equal(hrefs.filter((href) => href === "sach-moi").length, 1);
	assert.ok(!hrefs.includes("gioi-thieu-sach-moi"));
});

test("lọc theo nhóm độc giả: gồm cả sách cũ đã xếp nhóm; nhóm trống không hiện; nhóm lạ thì không lọc", async () => {
	const t = openBooksDb();
	const books = [post("post-11691"), post("post-03")];
	const shelf = () => readShelf(t.db);
	assert.deepEqual(await subGroups(repoOf(books), shelf), [], "chưa sách nào có nhóm thì không có bộ lọc");
	addBook(t, "sach-moi", { meta: { title: "Sách Mới", audiences: ["nguoi-tre", "gia-dinh"] }, volumes: VOLUMES });
	t.insert("setting", { key: OLD_GROUPS_KEY, value: JSON.stringify({ "khuyen-phat-bo-de-tam-giang-luan": ["nguoi-chuyen-tu"], "37-pham-tro-dao-dien-tho": ["nguoi-tre"] }) });
	t.insert("setting", { key: `${OLD_GROUPS_KEY}.draft`, value: JSON.stringify({ "loi-day-cua-duc-phat": ["nguoi-moi"] }) });
	assert.deepEqual((await subGroups(repoOf(books), shelf)).map((group) => group.key), ["nguoi-tre", "nguoi-chuyen-tu", "gia-dinh"]);
	const titles = async (nhom: string) => (await subPage({ kind: "book", nhom }, repoOf(books), shelf)).items.map((item) => item.title).sort();
	assert.deepEqual(await titles("nguoi-tre"), ["37 Phẩm Trợ Đạo Diễn Thơ", "Sách Mới"]);
	assert.deepEqual(await titles("nguoi-chuyen-tu"), ["Bài post-11691"]);
	assert.equal((await titles("nhom-la")).length, 6);
	assert.equal((await subPage({ kind: "all", nhom: "nguoi-tre" }, repoOf(books), shelf)).total, 6, "chỉ lọc ở trang sách");
});

async function hasColumn(db: D1Like, table: string, column: string) {
	return (await db.prepare(`select name from pragma_table_info('${table}')`).bind().all<{ name: string }>()).results.some((row) => row.name === column);
}

test("ngày của sách tính theo giờ Việt Nam, kể cả khi xuất bản lúc rạng sáng", async () => {
	const t = openBooksDb();
	// 01:30 ngày 12 và 02:00 ngày 21 giờ Việt Nam
	addBook(t, "sach-khuya", { volumes: VOLUMES, over: { first_published_at: "2026-12-11T18:30:00.000Z", published_at: "2026-12-20T19:00:00.000Z" } });
	assert.equal((await readShelf(t.db)).books[0].date, "2026-12-12");
	assert.equal((await bookPaths(t.db)).find((entry) => entry.path.endsWith("/sach-khuya"))?.lastModified, "2026-12-21");
	t.exec("update book set first_published_at = 'hỏng', published_at = 'hỏng'");
	assert.equal((await readShelf(t.db)).books[0].date, "", "ngày hỏng thì để trống");
});
