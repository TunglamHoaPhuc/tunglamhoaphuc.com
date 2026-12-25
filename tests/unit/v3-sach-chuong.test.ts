// RV-24.2: mỗi chương một địa chỉ; trang chỉ nhận chương đang đọc và mục lục của quyển chứa nó.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import sachAnPhamData from "@/data/sach-an-pham-data.json";
import { BookDualReader } from "@/components/tri-tue-phat-phap/BookDualReader";
import { bookVolumes, readerChapters, type BookData } from "@/lib/books/chapters";
import { bookPaths, openBookFrom } from "@/lib/books/source";
import { chapterPath, findChapter, packagedBook, packagedChapter, viewOf } from "@/lib/books/view";
import { sitemapEntries } from "@/lib/v3-sitemap";

const DATA = sachAnPhamData as unknown as BookData[];
const book = (slug: string) => DATA.find((item) => item.slug === slug)!;
const KHUYEN_PHAT = "khuyen-phat-bo-de-tam-giang-luan";

test("tài liệu sách giống hệt bản của admin", { skip: !process.env.TLHP_WWW_SRC || !existsSync(path.join(process.env.TLHP_WWW_SRC, "libs/books/document.ts")) }, () => {
	const read = (file: string) => readFileSync(file, "utf8").replace(/\r\n/g, "\n");
	assert.equal(read("src/lib/books/document.ts"), read(path.join(process.env.TLHP_WWW_SRC!, "libs/books/document.ts")));
});

test("địa chỉ chương: chương mở đầu là địa chỉ của sách; nhiều quyển thì có số quyển; mỗi địa chỉ một chương", () => {
	const one = packagedBook(book("loi-day-cua-duc-phat"));
	assert.equal(chapterPath(one, { volume: 0, chapter: 0 }), "/tri-tue-phat-phap/loi-day-cua-duc-phat");
	assert.equal(chapterPath(one, { volume: 0, chapter: 2 }), "/tri-tue-phat-phap/loi-day-cua-duc-phat/chuong-3");
	const many = packagedBook(book(KHUYEN_PHAT));
	assert.equal(chapterPath(many, { volume: 1, chapter: 0 }), `/tri-tue-phat-phap/${KHUYEN_PHAT}/quyen-2-chuong-1`);
	for (const data of DATA) {
		const item = packagedBook(data);
		const paths = item.volumes.flatMap((volume, v) => volume.chapters.map((_, c) => chapterPath(item, { volume: v, chapter: c })));
		assert.equal(new Set(paths).size, paths.length, data.slug);
		for (const [v, volume] of item.volumes.entries()) for (const [c, chapter] of volume.chapters.entries()) assert.deepEqual(findChapter(item, chapter.slug), { volume: v, chapter: c });
	}
});

test("địa chỉ chương lạ là không có, không rơi về chương khác", () => {
	const many = packagedBook(book(KHUYEN_PHAT));
	for (const slug of ["", "chuong-1", "quyen-9-chuong-1", "quyen-1-chuong-0", "quyen-1-chuong-136", "quyen-1-chuong-01", "bo", "../x"]) assert.equal(findChapter(many, slug), null, slug);
	assert.deepEqual(findChapter(many), { volume: 0, chapter: 0 });
});

test("chương trước và chương sau đi suốt cả sách, qua ranh giới quyển", () => {
	const many = packagedBook(book(KHUYEN_PHAT));
	const last = viewOf(many, { volume: 0, chapter: many.volumes[0].chapters.length - 1 });
	assert.equal(last.next?.href, `/tri-tue-phat-phap/${KHUYEN_PHAT}/quyen-2-chuong-1`);
	assert.equal(viewOf(many, { volume: 1, chapter: 0 }).previous?.href, `/tri-tue-phat-phap/${KHUYEN_PHAT}/quyen-1-chuong-135`);
	assert.equal(viewOf(many, { volume: 0, chapter: 0 }).previous, null);
	assert.equal(viewOf(many, { volume: 3, chapter: 131 }).next, null);
});

test("trang một chương chỉ có chương đó và tên chương của quyển, không có lời văn chương khác", () => {
	const data = book(KHUYEN_PHAT);
	const at = { volume: 2, chapter: 10 };
	const view = viewOf(packagedBook(data), at);
	const chapter = packagedChapter(data, at)!;
	const html = renderToStaticMarkup(createElement(BookDualReader, { view, chapter }));
	assert.ok(html.length < 200_000, `${html.length} ký tự`);
	const volume = readerChapters(bookVolumes(data)[2]);
	const plain = (text: string) => text.split("\n\n").sort((one, two) => two.length - one.length)[0].slice(0, 60).replace(/&/g, "&amp;").replace(/"/g, "&quot;");
	assert.ok(html.includes(plain(volume[10].sections[0].content)));
	for (const other of [9, 11, 20]) assert.ok(!html.includes(plain(volume[other].sections[0].content)), `chương ${other + 1}`);
	assert.equal(view.toc.length, volume.length);
	assert.match(html, /aria-current="page"/);
	assert.match(html, new RegExp(`href="/tri-tue-phat-phap/${KHUYEN_PHAT}/quyen-3-chuong-12"`));
	assert.ok(JSON.stringify({ view, chapter }).length < 80_000);
});

test("đủ công cụ cũ và mới: cỡ chữ, ba nền, tìm; nút PDF chỉ khi có tệp", () => {
	const data = book("37-pham-tro-dao-dien-tho");
	const view = viewOf(packagedBook(data), { volume: 0, chapter: 1 });
	const html = renderToStaticMarkup(createElement(BookDualReader, { view, chapter: packagedChapter(data, { volume: 0, chapter: 1 })! }));
	for (const label of ["Giảm cỡ chữ", "Tăng cỡ chữ", "Nền sáng", "Nền ngà", "Nền tối", "Mục lục"]) assert.ok(html.includes(`aria-label="${label}"`), label);
	assert.ok(html.includes("Tìm trong sách") && html.includes("Lật Sách 3D"));
	assert.ok(!html.includes("Tải PDF"));
	const withPdf = renderToStaticMarkup(createElement(BookDualReader, { view: { ...view, pdfSize: 2_621_440 }, body: createElement("p", null, "Lời văn") }));
	assert.match(withPdf, /href="\/api\/public\/sach\/37-pham-tro-dao-dien-tho\/pdf"/);
	assert.ok(withPdf.includes("Tải PDF (2,5\u00a0MB)"));
	assert.ok(!withPdf.includes("Lật Sách 3D"), "chương HTML không có chế độ lật trang");
});

test("không thành phần nào chạy ở trình duyệt nạp dữ liệu cả sách", () => {
	const files: string[] = [];
	const walk = (dir: string) => {
		for (const name of readdirSync(dir)) {
			const file = path.join(dir, name);
			if (statSync(file).isDirectory()) walk(file);
			else if (/\.tsx?$/.test(name)) files.push(file);
		}
	};
	walk("src");
	for (const file of files) {
		const source = readFileSync(file, "utf8");
		if (/^\s*["']use client["']/m.test(source)) assert.doesNotMatch(source, /sach-an-pham-data|lib\/books\/source/, file);
		if (source.includes("sach-an-pham-data.json") && /^import .*sach-an-pham-data/m.test(source)) assert.ok(file.endsWith(path.join("lib", "books", "source.ts")), file);
	}
});

test("sitemap có mọi chương của năm sách, mỗi địa chỉ một lần", async () => {
	const paths = (await bookPaths(null)).map((entry) => entry.path);
	const chapters = DATA.reduce((sum, data) => sum + bookVolumes(data).reduce((n, volume) => n + volume.chapters.length, 0), 0);
	assert.equal(paths.length, chapters);
	assert.equal(new Set(paths).size, chapters);
	assert.ok(paths.includes("/tri-tue-phat-phap/loi-day-cua-duc-phat") && paths.includes(`/tri-tue-phat-phap/${KHUYEN_PHAT}/quyen-4-chuong-132`));
	assert.equal(typeof sitemapEntries, "function");
});

test("không có D1: năm sách đóng gói vẫn mở; slug lạ là không có", async () => {
	for (const data of DATA) assert.equal((await openBookFrom(null, data.slug))?.book.title, data.title);
	assert.equal(await openBookFrom(null, "sach-khong-co"), null);
});
