// PT-10: /tim-kiem tìm cả trong thân bài. Kho chữ đọc bằng SQL thật trên node:sqlite.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createD1Repository, type D1Like } from "@/lib/tlhp-content/sources/d1";
import { searchItem, searchItems } from "@/lib/v3-search";
import { buildSearchIndex } from "@/lib/v3-search-index";
import { excerptOf, isBodyHit, loadSearchTexts, plainText, searchBodies, type SearchText } from "@/lib/v3-search-text";
import { hasMarks, wordKey } from "@/lib/vi-words";
import SearchView from "../../src/app/(public)/tim-kiem/SearchView";
import { createFakeD1, isoIn } from "../helpers/d1";
import { openReal, SKIP_REAL } from "../helpers/real-db";

const shown = (parts: { text: string; mark: boolean }[]) => parts.map((part) => (part.mark ? `[${part.text}]` : part.text)).join("");

test("plainText: bỏ thẻ, ảnh và địa chỉ liên kết; giữ chữ, mỗi khối một dòng; giải mã thực thể", () => {
	assert.equal(plainText("<h2>Bồ&nbsp;đề</h2><p>Tâm <strong>rộng</strong> mở<br>an vui</p><script>x()</script>"), "Bồ đề\nTâm rộng mở\nan vui");
	assert.equal(plainText("## BỒ ĐỀ TÂM\n\n> Con nguyện\n\n![](https://x.test/a.jpg)\n\nĐọc [bài này](/a) và **tu**"), "BỒ ĐỀ TÂM\nCon nguyện\nĐọc bài này và tu");
});

test("wordKey: hai cách đặt dấu thanh là một từ; khác dấu là khác từ", () => {
	assert.equal(wordKey("Hoà"), wordKey("hòa"));
	assert.equal(wordKey("thuý"), wordKey("thúy"));
	assert.notEqual(wordKey("tâm"), wordKey("tam"));
	assert.notEqual(wordKey("tử"), wordKey("tu"));
	assert.equal(hasMarks("niem phat"), false);
	assert.equal(hasMarks("đi"), true);
});

function world() {
	const db = createFakeD1();
	const post = (row: Record<string, unknown>) => db.insert("post", { section: "dong-chay-hoang-phap", published_date: "2026-05-01", extra: "{}", ...row });
	post({ id: "1", slug: "le-hoa-dang", title: "Lễ hoa đăng", summary: "Buổi tối trang nghiêm", content_html: "<p>Đại chúng cùng <em>phóng sinh</em> bên hồ rồi dâng hoa.</p>" });
	post({ id: "2", slug: "ban-nhap", title: "Bản nháp", content_html: "<p>phóng sinh bản nháp</p>", status: "draft" });
	post({ id: "3", slug: "hen-gio", title: "Hẹn giờ", content_html: "<p>phóng sinh hẹn giờ</p>", status: "scheduled", publish_at: isoIn(2) });
	post({ id: "4", slug: "da-xoa", title: "Đã xóa", content_html: "<p>phóng sinh đã xóa</p>", deleted_at: isoIn(-1) });
	post({ id: "5", slug: "phong-sinh", title: "Phóng sinh", summary: "", content_html: "<p>Bài về phóng sinh.</p>" });
	post({ id: "6", slug: "rai-rac", title: "Rải rác", content_html: "<p>Phòng khách rộng. Học sinh đến đông.</p>", published_date: "2026-06-01" });
	db.insert("category", { id: "g", slug: "pp", name: "Phương pháp", kind: "teaching" });
	db.insert("teaching_article", { id: "t", slug: "an-chay", title: "ĂN CHAY", name: "Ăn chay", group_id: "g", body: "Người ăn chay thường **phóng sinh**.", keywords: "[]" });
	db.insert("statue", { id: "s", slug: "quan_am", name: "Quan Âm", body: "Ngài cứu khổ. Tháng tháng có lễ phóng sinh." });
	return db;
}

async function find(db: D1Like, q: string) {
	const repo = createD1Repository(db);
	const [index, texts] = [await buildSearchIndex(repo), await loadSearchTexts(repo, db)];
	const found = searchItems(index, q);
	return { found: found.map((item) => item.href), body: searchBodies(index, texts, q, found) };
}

test("tìm trong thân bài: thêm bài chỉ khớp trong nội dung, bỏ nháp, hẹn giờ, đã xóa; bài khớp tiêu đề không lặp lại", async () => {
	for (const q of ["phóng sinh", "phong sinh"]) {
		const { found, body } = await find(world(), q);
		assert.deepEqual(found, ["/dong-chay-hoang-phap/phong-sinh"], q);
		const hrefs = body.map((hit) => hit.href);
		assert.deepEqual(hrefs.filter((href) => href !== "/dong-chay-hoang-phap/rai-rac").sort(), ["/bao-tuong/quan_am", "/dong-chay-hoang-phap/le-hoa-dang", "/tong-chi-tu-hoc/an-chay"], q);
	}
	assert.equal((await find(world(), "phóng sinh")).body.some((hit) => hit.href.endsWith("rai-rac")), false, "gõ có dấu: 'phòng … sinh' nằm rải rác không phải 'phóng sinh'");
	assert.equal((await find(world(), "phong sinh")).body.at(-1)?.href, "/dong-chay-hoang-phap/rai-rac", "gõ không dấu: bài có từ rải rác đứng cuối, dù mới nhất");
	assert.deepEqual((await find(world(), "   ")).body, []);
	assert.deepEqual((await find(world(), "khongcotunay")).body, []);
});

test("bảng chưa có hoặc D1 hỏng: phần đó trống, tìm theo tiêu đề vẫn chạy", async (t) => {
	t.mock.method(console, "error", () => undefined);
	const db = world();
	const repo = createD1Repository(db);
	const broken: D1Like = { prepare: () => { throw new Error("no such table: post"); } };
	const texts = await loadSearchTexts(repo, broken);
	assert.deepEqual(texts, []);
	assert.equal(searchItems(await buildSearchIndex(repo), "phong sinh").length, 1);
	assert.deepEqual(await loadSearchTexts(repo, null), []);
});

test("đoạn trích: đánh dấu đúng từ, ưu tiên chỗ có nguyên cụm, có dấu ba chấm ở chỗ cắt", () => {
	const long = `${"mở đầu dài dòng ".repeat(20)}niệm một mình. ${"chữ đệm thêm vào ".repeat(20)}Pháp hội Niệm Phật tháng này. ${"đoạn cuối bài ".repeat(20)}`;
	const text = shown(excerptOf(long, "niem phat"));
	assert.match(text, /^… .*\[Niệm Phật\] tháng này.* …$/);
	assert.ok(text.length < 260);
	assert.equal(shown(excerptOf("Tâm Phật.", "tâm phật")), "[Tâm Phật].");
	assert.equal(shown(excerptOf("Giữ tam nghiệp, phát Bồ Đề tâm.", "bồ đề tâm")), "Giữ tam nghiệp, phát [Bồ Đề tâm].", "gõ có dấu thì 'tam' không được đánh dấu");
	assert.deepEqual(excerptOf("", "a"), []);
});

const item = searchItem({ section: "gioi-thieu", title: "Lịch sử", text: "Chùa ra đời", href: "/gioi-thieu/lich-su", date: "" });
const text = (body: string): SearchText => ({ href: "/gioi-thieu/lich-su", body, bareAll: " " });

test("trang kết quả: đoạn trích có <mark>, chữ trong bài được thoát, bài khớp tiêu đề giữ tóm tắt như cũ", () => {
	const hit = { ...item, body: text('Cụ già kể <img src=x onerror=alert(1)> chuyện phóng sinh.').body };
	assert.equal(isBodyHit(hit), true);
	assert.equal(isBodyHit(item), false);
	const html = renderToStaticMarkup(createElement(SearchView, { query: { q: "phóng sinh", section: "", page: 1 }, results: [item, hit] }));
	assert.match(html, /<mark[^>]*>phóng sinh<\/mark>/);
	assert.ok(!html.includes("<img src=x"));
	assert.ok(html.includes("Chùa ra đời"));
});

test("dữ liệu thật: mọi địa chỉ của kho chữ đều có trong chỉ mục, và tìm trong thân bài thêm được kết quả", { skip: SKIP_REAL }, async () => {
	const { d1 } = openReal();
	const repo = createD1Repository(d1);
	const [index, texts] = [await buildSearchIndex(repo), await loadSearchTexts(repo, d1)];
	const hrefs = new Set(index.map((entry) => entry.href));
	assert.deepEqual(texts.filter((entry) => !hrefs.has(entry.href)), []);
	assert.ok(texts.length > 700);
	const found = searchItems(index, "quy y");
	const body = searchBodies(index, texts, "quy y", found);
	assert.ok(body.length > 5);
	for (const hit of body) assert.ok(excerptOf(hit.body, "quy y").some((part) => part.mark) || / quy y /.test(` ${hit.bareTitle}${hit.bareText}`), hit.href);
});
