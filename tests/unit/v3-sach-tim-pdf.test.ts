// RV-24.6: tìm trong sách có dấu hoặc không dấu; ba nền đủ tương phản; nhớ lựa chọn. RV-24.3: tải PDF có Range và tên tệp tiếng Việt.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { attachment, servePdf } from "@/lib/books/pdf";
import { DEFAULT_PREFS, readPrefs } from "@/lib/books/prefs";
import { foldSame, htmlText, searchBook } from "@/lib/books/search";
import { openBookFrom } from "@/lib/books/source";

const chapter = (href: string, text: string) => ({ href, title: href, volume: "", text });

test("không dấu tìm ra chữ có dấu; có dấu thì so đúng dấu trước", () => {
	const book = [chapter("a", "Phát  Bồ\nĐề tâm rộng lớn"), chapter("b", "bộ đề thi"), chapter("c", "nhu cầu, vu lan")];
	assert.deepEqual(searchBook(book, "bo de").hits.map((hit) => hit.href), ["a", "b"]);
	assert.deepEqual(searchBook(book, "bồ đề").hits.map((hit) => [hit.href, hit.match]), [["a", "Bồ Đề"]]);
	assert.deepEqual(searchBook(book, "BỒ ĐỀ".normalize("NFD")).hits.length, 1);
	assert.deepEqual(searchBook(book, "bồ de").hits.map((hit) => hit.href), ["a", "b"], "gõ thiếu một dấu vẫn tìm được");
	assert.deepEqual(searchBook(book, "vu").hits.map((hit) => [hit.href, hit.count]), [["c", 1]], "chỉ khớp đầu từ");
	assert.deepEqual(searchBook(book, "u").hits, [], "một chữ cái thì không tìm");
	assert.equal(searchBook(book, "khong co").total, 0);
});

test("đoạn trích đúng chỗ và không cắt giữa chữ; chữ lạ không làm lệch vị trí", () => {
	const long = `${"một hai ba bốn ".repeat(30)}İ 🪷 ﬁ Từ Bi hỷ xả${" năm sáu bảy tám".repeat(30)}`;
	const [hit] = searchBook([chapter("a", long)], "tu bi").hits;
	assert.equal(hit.match, "Từ Bi");
	assert.ok(hit.before.startsWith("… ") && hit.after.endsWith(" …"));
	assert.ok(hit.before.length < 90 && hit.after.length < 90);
	assert.equal(foldSame(long).length, long.length);
});

test("ký tự đặc biệt của biểu thức chính quy chỉ là chữ", () => {
	for (const q of ["(((", ".*.*", "[a-z]", "\\"]) assert.equal(searchBook([chapter("a", "abc")], q).total, 0, q);
});

test("tìm trong sách thật nhiều quyển, kết quả dẫn đúng chương", async () => {
	const found = (await openBookFrom(null, "khuyen-phat-bo-de-tam-giang-luan"))!;
	const result = searchBook(await found.texts(), "bo de tam");
	assert.ok(result.total > 40 && result.hits.length === 40);
	assert.ok(result.hits.every((hit) => hit.href.startsWith("/tri-tue-phat-phap/khuyen-phat-bo-de-tam-giang-luan") && hit.volume.startsWith("Quyển ")));
});

test("chữ của chương HTML: bỏ thẻ, giải mã ký tự", () => {
	assert.equal(htmlText("<h2>Từ&nbsp;Bi</h2><p>a&amp;b<br>c</p>").replace(/\s+/g, " ").trim(), "Từ Bi a&b c");
});

// ── PDF ─────────────────────────────────────────────────────────────────────

const PDF = { key: "sach/2026/12/sach-thu-0a1b2c3d.pdf", name: "x.pdf", size: 10 };
const asked: string[] = [];
const bucket = {
	async get(key: string, options?: { range?: { offset: number; length?: number } | { suffix: number } }) {
		asked.push(key);
		if (key !== PDF.key) return null;
		const range = options?.range;
		const offset = !range ? 0 : "suffix" in range ? 10 - range.suffix : range.offset;
		if (offset >= 10) throw new Error("range");
		const length = !range || "suffix" in range ? 10 - offset : Math.min(range.length ?? 10, 10 - offset);
		return { body: new Blob(["%PDF-1.7xx".slice(offset, offset + length)]).stream(), size: 10, httpEtag: '"e"', ...(range ? { range: { offset, length } } : {}) };
	},
	head: async () => null,
} as never;

test("tải PDF: cả tệp, một khoảng, khoảng sai; tên tệp tiếng Việt", async () => {
	const all = await servePdf(PDF, "Lời Dạy Của Đức Phật", bucket, null);
	assert.deepEqual([all.status, all.headers.get("content-type"), all.headers.get("content-length"), all.headers.get("accept-ranges")], [200, "application/pdf", "10", "bytes"]);
	assert.equal(await all.text(), "%PDF-1.7xx");
	const disposition = all.headers.get("content-disposition")!;
	assert.match(disposition, /^attachment; filename="Loi Day Cua Duc Phat\.pdf"; filename\*=UTF-8''/);
	assert.equal(decodeURIComponent(disposition.split("UTF-8''")[1]), "Lời Dạy Của Đức Phật.pdf");
	const part = await servePdf(PDF, "x", bucket, "bytes=2-4");
	assert.deepEqual([part.status, part.headers.get("content-range"), part.headers.get("content-length"), await part.text()], [206, "bytes 2-4/10", "3", "DF-"]);
	assert.equal((await servePdf(PDF, "x", bucket, "bytes=99-")).status, 416);
});

test("không có PDF được phép, khóa lạ, thiếu tệp hay thiếu kho: 404 và không đọc tệp khác", async () => {
	asked.length = 0;
	for (const [pdf, store] of [[null, bucket], [{ ...PDF, key: "audio/2026/12/x-0a1b2c3d.mp3" }, bucket], [PDF, undefined]] as const) assert.equal((await servePdf(pdf, "x", store, null)).status, 404);
	assert.deepEqual(asked, []);
	assert.equal((await servePdf({ ...PDF, key: "sach/2026/12/mat-0a1b2c3d.pdf" }, "x", bucket, null)).status, 404);
});

test("tên tệp: bỏ ký tự cấm, không chèn được phần đầu mới", () => {
	const value = attachment('A"/\\:*?<>|\r\nX-Evil: 1 đ');
	assert.doesNotMatch(value, /[\r\n]/);
	assert.match(value, /filename="A X-Evil 1 d\.pdf"/);
	assert.match(attachment("经"), /filename="sach\.pdf"/);
});

// ── Nền và cỡ chữ ───────────────────────────────────────────────────────────

test("ba nền: mọi màu chữ đạt 4.5:1 trên nền trang và nền ô", () => {
	const css = readFileSync("src/features/sach/book-reader.css", "utf8");
	const luminance = (hex: string) => {
		const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
		return 0.2126 * r + 0.7152 * g + 0.0722 * b;
	};
	const contrast = (a: string, b: string) => {
		const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
		return (x + 0.05) / (y + 0.05);
	};
	const papers = [...css.matchAll(/\{([^}]*--s-bg:[^}]*)\}/g)].map(([, block]) => Object.fromEntries([...block.matchAll(/--s-(\w+):\s*(#[0-9a-f]{6})/g)].map(([, name, value]) => [name, value])));
	assert.equal(papers.length, 3);
	for (const paper of papers) for (const ground of ["bg", "soft"]) for (const ink of ["ink", "head", "accent", "muted"]) assert.ok(contrast(paper[ink], paper[ground]) >= 4.5, `${ink} trên ${ground} (${paper.bg}): ${contrast(paper[ink], paper[ground]).toFixed(2)}`);
});

test("lựa chọn đã nhớ: đúng thì dùng, hỏng hoặc lạ thì về mặc định", () => {
	assert.deepEqual(readPrefs('{"paper":"toi","size":20}'), { paper: "toi", size: 20 });
	for (const raw of [null, "", "{", "null", "[]", '{"paper":"xanh","size":900}']) assert.deepEqual(readPrefs(raw), DEFAULT_PREFS, String(raw));
});

// ── Lỗi đã gặp khi có sách nhập từ admin ────────────────────────────────────

test("chữ đậm, nghiêng, liên kết nằm giữa một từ không tách từ đó ra khi tìm", () => {
	assert.equal(htmlText("<p><strong>N</strong>hững lời <em>dạ</em>y</p><p>Từ<a href=\"/x\"> bi</a></p>").replace(/\s+/g, " ").trim(), "Những lời dạy Từ bi");
	const chapterOf = (html: string) => [chapter("a", htmlText(html))];
	assert.equal(searchBook(chapterOf("<p><strong>N</strong>hững lời dạy</p>"), "những lời").total, 1);
	assert.equal(searchBook(chapterOf("<p>Từ</p><p>bi</p>"), "từ bi").total, 1, "hai khối vẫn là hai từ");
});

test("tên chương của sách nhập cũng tìm được, không chỉ lời văn", () => {
	const book = [{ href: "a", title: "Phát tâm Bồ đề", volume: "", text: "Lời mở đầu" }, { href: "b", title: "Lời kết", volume: "", text: "phát tâm bồ đề, phát tâm bồ đề" }];
	const { hits, total } = searchBook(book, "phat tam bo de");
	assert.equal(total, 2);
	assert.deepEqual(hits.map((hit) => [hit.href, hit.match, hit.count]), [["a", "Phát tâm Bồ đề", 1], ["b", "phát tâm bồ đề", 2]]);
	assert.equal(searchBook(book, "Phát Tâm Bồ Đề").total, 2);
});

test("mã ký tự HTML ngoài bảng Unicode không làm hỏng trang", () => {
	assert.equal(htmlText("a&#99999999;b&#x110000;c&#55296;d"), "abcd");
});

test("kho tệp lỗi khi tải cả tệp: báo máy chủ bận để thử lại, không báo sai khoảng", async () => {
	const down = { get: async () => { throw new Error("R2 lỗi"); }, head: async () => null } as never;
	const response = await servePdf(PDF, "x", down, null);
	assert.deepEqual([response.status, response.headers.get("cache-control")], [503, "no-store"]);
	assert.equal((await servePdf(PDF, "x", down, "bytes=99-")).status, 416);
	assert.equal((await servePdf(PDF, "x", down, "bytes=0-")).status, 503, "khoảng nằm trong tệp thì không phải lỗi của khoảng");
});
