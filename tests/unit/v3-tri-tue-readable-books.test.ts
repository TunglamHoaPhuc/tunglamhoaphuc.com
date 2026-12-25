// RV-24.1: từ kệ "Sách & Ấn phẩm" bấm vào sách là mở thẳng trình đọc, đủ năm sách đang đọc được. Sách ghép với trình đọc bằng id bài,
// không so tên; sách chưa có bản đọc giữ đường dẫn bài viết như cũ.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import type { ContentRepository, PostQuery, PostSummary } from "@/lib/tlhp-content/types";
import type { TtItem } from "@/features/tri-tue/model";
import { loadTriTuePageFrom, repositorySource } from "@/features/tri-tue/source";
import { postToItem, SUB_PAGE_SIZE, subPage } from "@/features/tri-tue-sub/query";
import { bookHref, READER_BY_POST_ID, SHELF_ONLY_BOOKS } from "@/features/tri-tue/readable-books";

type Packaged = { slug: string; title: string; author: string; coverImage: string };
const packaged = JSON.parse(readFileSync(fileURLToPath(new URL("../../src/data/sach-an-pham-data.json", import.meta.url)), "utf8")) as Packaged[];

const post = (id: string, over: Partial<PostSummary> = {}): PostSummary =>
	({
		id, slug: `bai-${id}`, title: `Bài ${id}`, subtitle: "", section: "tri-tue-phat-phap", category: { slug: "an-pham-sach", name: "Ấn Phẩm & Sách" }, author: "Tác giả",
		publishedDate: "2026-11-20", views: 1, thumbnail: { src: `/anh-goc/media-tunglamhoaphuc/x/${id}.webp`, position: "center center" }, banner: null, summary: "", galleryCount: 0, pinned: false, ...over,
	}) as PostSummary;

const EXTRA = SHELF_ONLY_BOOKS.length;

/** Kho mẫu chỉ có sách; hai trang (kệ và trang con) cùng đọc từ đây. */
const repoOf = (books: PostSummary[]) =>
	({
		listPosts: async ({ kind, page = 1, pageSize = 60 }: PostQuery = {}) => {
			const list = !kind || kind === "book" ? books : [];
			return { items: list.slice((page - 1) * pageSize, page * pageSize), total: list.length, page, pageCount: Math.max(1, Math.ceil(list.length / pageSize)) };
		},
		listSeries: async () => [],
		listCategories: async () => [],
		getTriTueSettings: async () => ({}),
		resolveMediaUrls: async () => ({}),
	}) as unknown as ContentRepository;

async function load(books: PostSummary[], settings: Record<string, unknown> = {}): Promise<{ items: TtItem[]; count: number }> {
	const page = await loadTriTuePageFrom({ ...repositorySource(repoOf(books)), settings: async () => settings });
	const section = page.sections.find((s) => s.id === "book");
	return { items: section && "items" in section ? section.items : [], count: page.kinds.find((k) => k.kind === "book")?.count ?? -1 };
}
const shelf = async (books: PostSummary[], settings?: Record<string, unknown>) => (await load(books, settings)).items;

test("bảng ghép trỏ đúng năm sách đóng gói, không trùng, không thiếu", () => {
	const slugs = [...Object.values(READER_BY_POST_ID), ...SHELF_ONLY_BOOKS.map((b) => b.slug)];
	assert.equal(new Set(slugs).size, slugs.length);
	assert.deepEqual([...slugs].sort(), packaged.map((b) => b.slug).sort());
});

test("ba sách chưa có bài trong kho lấy nguyên tên, tác giả, ảnh từ dữ liệu sách", () => {
	for (const book of SHELF_ONLY_BOOKS) {
		const source = packaged.find((b) => b.slug === book.slug);
		assert.ok(source, book.slug);
		assert.deepEqual({ title: book.title, author: book.author, cover: book.cover }, { title: source.title, author: source.author, cover: source.coverImage });
	}
});

test("kệ có hai bài sách thật: năm sách, mỗi sách một liên kết thẳng tới trình đọc", async () => {
	const items = await shelf([post("post-11691"), post("post-03")]);
	assert.deepEqual(items.map((i) => i.href).sort(), packaged.map((b) => `/tri-tue-phat-phap/${b.slug}`).sort());
	assert.equal(new Set(items.map((i) => i.key)).size, 5);
});

test("sách chưa có bản đọc giữ đường dẫn bài viết", async () => {
	assert.equal((await shelf([post("moi")]))[0].href, "/tri-tue-phat-phap/bai-moi");
	assert.equal(bookHref("post-03x", "Bài khác", "/tri-tue-phat-phap/bai-khac"), "/tri-tue-phat-phap/bai-khac");
	assert.equal(bookHref("constructor", "Bài khác", "/tri-tue-phat-phap/bai-khac"), "/tri-tue-phat-phap/bai-khac");
});

test("số sách admin đặt chỉ cắt sách trong kho; kệ không có bài nào thì vẫn không dựng", async () => {
	const many = Array.from({ length: 6 }, (_, i) => post(`s${i}`));
	assert.equal((await shelf(many, { book: { title: "Sách", lead: "", count: 3, pins: [], moreLabel: "Xem" } })).length, 3 + EXTRA);
	assert.deepEqual(await shelf([]), []);
});

test("sách đã có bài riêng mang cùng đường dẫn thì không hiện hai lần", async () => {
	const items = await shelf([post("moi", { slug: "loi-day-cua-duc-phat" })]);
	assert.equal(items.filter((i) => i.href === "/tri-tue-phat-phap/loi-day-cua-duc-phat").length, 1);
});

test("trang con Ấn Phẩm & Sách: cùng sách, cùng đường tới trình đọc; loại khác không đổi", () => {
	assert.equal(postToItem(post("post-03"), "book").href, "/tri-tue-phat-phap/di-qua-kho-vui-cuoc-doi");
	assert.equal(postToItem(post("moi"), "book").href, "/tri-tue-phat-phap/bai-moi");
	assert.equal(postToItem(post("post-03"), "article").href, "/tri-tue-phat-phap/bai-post-03");
});

test("nhà chùa tạo bài cho sách nối thêm với slug khác: kệ và trang con hiện một lần, thẻ của bài mở trình đọc", async () => {
	const books = [post("moi", { slug: "sach-37-pham", title: "  37  PHẨM trợ đạo   diễn thơ " })];
	const items = await shelf(books);
	assert.equal(items.length, EXTRA);
	assert.equal(items[0].key, "post:moi");
	assert.equal(items.filter((i) => i.href === "/tri-tue-phat-phap/37-pham-tro-dao-dien-tho").length, 1);
	assert.equal(items[0].href, "/tri-tue-phat-phap/37-pham-tro-dao-dien-tho");
	const sub = await subPage({ kind: "book" }, repoOf(books));
	assert.equal(sub.total, EXTRA);
	assert.equal(sub.items.filter((i) => i.href === "/tri-tue-phat-phap/37-pham-tro-dao-dien-tho").length, 1);
});

test("trang con, thanh bốn loại và kệ cùng một số sách; tìm được sách nối thêm", async () => {
	const books = [post("post-11691"), post("post-03")];
	const { items, count } = await load(books);
	const sub = await subPage({ kind: "book" }, repoOf(books));
	assert.deepEqual([items.length, count, sub.total, sub.items.length], [5, 5, 5, 5]);
	assert.deepEqual(sub.items.map((i) => i.href).sort(), items.map((i) => i.href).sort());
	assert.ok(sub.items.every((i) => i.kind === "book" && i.image && i.tag === "Ấn Phẩm & Sách"));
	assert.deepEqual((await subPage({ kind: "book", q: "37 phẩm" }, repoOf(books))).items.map((i) => i.title), ["37 Phẩm Trợ Đạo Diễn Thơ"]);
	assert.equal((await subPage({}, repoOf(books))).total, 5, "không nêu loại cũng đủ năm sách");
});

test("phân trang và số đếm tính cả sách nối thêm, kể cả khi kho có nhiều sách hơn số nạp cho kệ", async () => {
	const books = Array.from({ length: 11 }, (_, i) => post(`s${i}`));
	books[10] = post("s10", { title: "Lời Dạy Của Đức Phật", publishedDate: "2020-01-01" });
	const first = await subPage({ kind: "book" }, repoOf(books));
	assert.deepEqual([first.total, first.pageCount, first.items.length], [13, 2, SUB_PAGE_SIZE]);
	assert.equal((await subPage({ kind: "book", page: 2 }, repoOf(books))).items.length, 1);
	assert.equal((await load(books)).count, 13);
});

test("kho không có sách nào: trang con rỗng và số đếm 0; loại khác không kèm sách", async () => {
	assert.equal((await subPage({ kind: "book" }, repoOf([]))).total, 0);
	assert.equal((await load([])).count, 0);
	assert.equal((await subPage({ kind: "audio" }, repoOf([post("post-03")]))).total, 0);
});
