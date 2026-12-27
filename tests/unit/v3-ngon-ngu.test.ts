// RV-13.2: bản dịch chỉ hiện khi đã duyệt, địa chỉ của bản dịch, và chữ trong mã khớp với danh sách phải dịch.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { readArticles, readOpenLanguages } from "@/lib/ngon-ngu/ban-dich";
import { hrefIn, LANG_INFO, samePageIn, splitLang } from "@/lib/ngon-ngu/dia-chi";
import { FIXED_STRINGS, LANG_NAMES, LANGS, type Strings } from "@/lib/ngon-ngu/giao-dien";
import { heroIn, navIn, settingsIn } from "@/lib/ngon-ngu/khung";
import { languageLinks } from "@/lib/ngon-ngu/seo";
import type { MenuNode } from "@/lib/tlhp-site/siteData";
import { createFakeD1, d1Over } from "../helpers/d1";

const COLUMNS = "create table translation (id text primary key, kind text, ref_id text, lang text, draft text not null, approved text, status text)";
/** Bộ chữ thử đủ mọi chữ, giữ các phần {…}. */
const FULL: Strings = Object.fromEntries(FIXED_STRINGS.map((source) => [source, `EN ${[...source.matchAll(/\{\w+\}/g)].join(" ")}`]));
function open(rows: { kind: string; ref: string; lang: string; draft?: unknown; approved?: unknown }[]) {
	const sqlite = new DatabaseSync(":memory:");
	sqlite.exec(COLUMNS);
	rows.forEach((row, at) => sqlite.prepare("insert into translation values (?, ?, ?, ?, ?, ?, 'draft')").run(String(at), row.kind, row.ref, row.lang, JSON.stringify(row.draft ?? {}), row.approved === undefined ? null : JSON.stringify(row.approved)));
	return d1Over(sqlite);
}

test("một ngôn ngữ chỉ mở khi bộ chữ đã duyệt và đủ mọi chữ của mã", async () => {
	assert.deepEqual(Object.keys(await readOpenLanguages(open([{ kind: "interface", ref: "ui", lang: "en", approved: { strings: FULL } }]))), ["en"]);
	assert.deepEqual(await readOpenLanguages(open([{ kind: "interface", ref: "ui", lang: "en", draft: { strings: FULL } }])), {}, "bản nháp đủ chữ vẫn đóng");
	const partial = { ...FULL };
	delete partial["Tìm kiếm"];
	assert.deepEqual(await readOpenLanguages(open([{ kind: "interface", ref: "ui", lang: "en", approved: { strings: partial } }])), {});
	assert.deepEqual(await readOpenLanguages(open([{ kind: "interface", ref: "ui", lang: "en", approved: { strings: { ...FULL, "Theo dõi {name}": "Follow" } } }])), {}, "thiếu {name} thì đóng");
	assert.deepEqual(await readOpenLanguages(open([{ kind: "interface", ref: "ui", lang: "fr", approved: { strings: FULL } }])), {});
	assert.deepEqual(await readOpenLanguages(open([{ kind: "interface", ref: "ui", lang: "en", approved: "hỏng" }])), {});
});

test("bản nháp của bài không bao giờ được đọc", async () => {
	const db = open([
		{ kind: "post", ref: "a", lang: "en", draft: { title: "BÍ MẬT" } },
		{ kind: "post", ref: "b", lang: "en", draft: { title: "BÍ MẬT" }, approved: { title: "Approved", contentHtml: "<p>x</p>" } },
	]);
	const read = await readArticles(db, "post", ["a", "b"], "en");
	assert.deepEqual([...read.keys()], ["b"]);
	assert.ok(!JSON.stringify([...read]).includes("BÍ MẬT"));
	assert.equal((await readArticles(db, "post", ["b"], "ja")).size, 0);
	assert.equal((await readArticles(db, "page", ["b"], "en")).size, 0);
});

test("mã công khai không nhắc tới cột draft của bảng translation", () => {
	for (const file of sources("src/lib/ngon-ngu")) assert.ok(!/\bdraft\b/.test(readFileSync(file, "utf8").replace(/\/\/.*|\/\*[\s\S]*?\*\//g, "")), file);
});

test("chưa có bảng translation: báo lỗi riêng cho bộ đọc gọi nó bắt, không có ngôn ngữ nào", async () => {
	await assert.rejects(readOpenLanguages(createFakeD1()), /no such table/);
});

test("địa chỉ của bản dịch", () => {
	assert.deepEqual(splitLang("/en/gioi-thieu"), { lang: "en", path: "/gioi-thieu" });
	assert.deepEqual(splitLang("/en"), { lang: "en", path: "/" });
	assert.deepEqual(splitLang("/enx"), { lang: null, path: "/enx" });
	assert.equal(hrefIn("en", "/"), "/en");
	assert.equal(hrefIn("bo", "/gioi-thieu#nguoi-lien-quan"), "/bo/gioi-thieu#nguoi-lien-quan");
	assert.equal(hrefIn("zh", "/dong-chay-hoang-phap/bai-1"), "/zh/dong-chay-hoang-phap/bai-1");
	assert.equal(hrefIn("en", "/dong-chay-hoang-phap"), "/en/dong-chay-hoang-phap");
	assert.equal(hrefIn("en", "/lien-he"), "/en/lien-he");
	for (const same of ["/kho-anh", "/tri-tue-phat-phap/hoc-tieng-tang", "https://x.test/", "//x.test", "#neo", "/en"]) assert.equal(hrefIn("en", same), same);
	assert.equal(hrefIn(null, "/gioi-thieu"), "/gioi-thieu");
	assert.equal(samePageIn("ja", "/en/gioi-thieu"), "/ja/gioi-thieu");
	assert.equal(samePageIn("ja", "/lien-he"), "/ja/lien-he");
	assert.equal(samePageIn("ja", "/kho-anh"), "/ja", "trang chưa có bản dịch thì về trang chủ của ngôn ngữ");
	assert.equal(samePageIn(null, "/ja/gioi-thieu"), "/gioi-thieu");
	for (const lang of LANGS) assert.equal(LANG_INFO[lang].name, LANG_NAMES[lang]);
});

test("menu của bản dịch: đổi chữ, đổi địa chỉ, bỏ mục chưa dịch", () => {
	const icon = { type: "none" as const, name: "", svg: "", url: "", color: "" };
	const node = (label: string, href: string, children: MenuNode[] = []): MenuNode => ({ id: label, label, href, openNewTab: false, icon, children });
	const nav = navIn([node("Giới thiệu", "/gioi-thieu", [node("Thanh quy", "/gioi-thieu/van-hoa-ung-xu"), node("Mục mới", "/gioi-thieu/x")]), node("Mục khác", "/lien-he"), node("Liên hệ", "/lien-he")], "en", { "Giới thiệu": "About", "Thanh quy": "Rules", "Liên hệ": "Contact" });
	assert.deepEqual(nav.map(({ label, href, children }) => [label, href, children.map((child) => [child.label, child.href])]), [["About", "/en/gioi-thieu", [["Rules", "/en/gioi-thieu/van-hoa-ung-xu"]]], ["Contact", "/en/lien-he", []]]);
});

test("cấu hình của admin: chữ chưa dịch thì trống, không lùi về chữ Việt", () => {
	const settings = {
		"site.info": { name: "Tùng Lâm Hòa Phúc", address: "Thôn A", slogan: "Khẩu hiệu", mapsUrl: "https://maps.example", phones: [{ role: "Thư ký", name: "Người A", phone: "1" }, { role: "Thư ký", name: "Người B", phone: "2" }] },
		"home.hero": { slides: [{ id: "a", enabled: true, title: "Nơi để trở về", subtitle: "Chốn", text: "", imageMediaId: null, portraitMediaId: null, imagePosition: "center 50%", ctaLabel: "", ctaHref: "" }], autoEvent: true, autoLatest: true },
	};
	const info = settingsIn(settings, { "Tùng Lâm Hòa Phúc": "Temple", "Thôn A": "Village A", "Thư ký": "Secretary", "Người A": "Person A" })["site.info"];
	assert.deepEqual(info, { name: "Temple", address: "Village A", slogan: "", mapsUrl: "https://maps.example", phones: [{ role: "Secretary", name: "Person A", phone: "1" }] });
	assert.equal(heroIn(settings, { ...FULL, "Nơi để trở về": "A place to return to" }).title, "A PLACE TO RETURN TO", "khung chữ của V3 luôn viết hoa tiêu đề");
	assert.equal(heroIn(settings, FULL).title, FULL["NƠI ĐỂ TRỞ VỀ"], "khung của admin chưa dịch thì dùng khung có sẵn đã dịch");
});

test("hreflang chỉ có khi có bản dịch", () => {
	assert.deepEqual(languageLinks("/", []), []);
	assert.deepEqual(languageLinks("/gioi-thieu", ["en", "zh"]), [
		["vi", "https://www.tunglamhoaphuc.com/gioi-thieu"],
		["en", "https://www.tunglamhoaphuc.com/en/gioi-thieu"],
		["zh-Hans", "https://www.tunglamhoaphuc.com/zh/gioi-thieu"],
		["x-default", "https://www.tunglamhoaphuc.com/gioi-thieu"],
	]);
});

function sources(dir: string, out: string[] = []): string[] {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) sources(full, out);
		else if (/\.tsx?$/.test(entry.name)) out.push(full);
	}
	return out;
}
/** Chữ đi qua `t(biến)` hay `say(biến)`: nhãn mặc định viết ở tệp khác. */
const BY_VARIABLE = ["CHỐN THIÊNG BÌNH YÊN", "Tìm hiểu Bổn tự", "Chốn thiêng bình yên – Tùng Lâm Hòa Phúc", "Video giới thiệu Tùng Lâm Hòa Phúc", "Bài viết Dòng Chảy Hoằng Pháp", "Bài giảng, pháp âm, ấn phẩm Trí Tuệ Phật Pháp", "Phật lịch", "Tông Chỉ Tu Học", "Dòng Chảy Hoằng Pháp", "Trí Tuệ Phật Pháp"];

test("mọi chữ viết trong t(…) đều nằm trong danh sách phải dịch, và danh sách không có chữ thừa", () => {
	const used = new Set(BY_VARIABLE);
	for (const file of sources("src")) {
		const code = readFileSync(file, "utf8");
		if (!/ngon-ngu\/|GioiThieuOverview/.test(code) && !file.includes("ngon-ngu") && !file.endsWith("GioiThieuOverview.tsx")) continue;
		for (const [, , literal] of code.matchAll(/\b(t|say)\(\s*(?:(?:at\.)?strings,\s*)?("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/g)) used.add(literal.slice(1, -1));
	}
	assert.deepEqual([...used].filter((text) => !FIXED_STRINGS.includes(text)), [], "chữ dùng trong mã mà chưa có trong giao-dien.ts");
	assert.deepEqual(FIXED_STRINGS.filter((text) => !used.has(text)), [], "chữ trong giao-dien.ts mà mã không dùng");
});

test("giao-dien.ts là bản chép nguyên của tệp bên admin", { skip: !process.env.TLHP_WWW_SRC }, () => {
	const theirs = path.join(process.env.TLHP_WWW_SRC ?? "", "libs/translations/interface.ts");
	if (!existsSync(theirs)) return;
	assert.equal(readFileSync("src/lib/ngon-ngu/giao-dien.ts", "utf8").replaceAll("\r\n", "\n"), readFileSync(theirs, "utf8").replaceAll("\r\n", "\n"));
});
