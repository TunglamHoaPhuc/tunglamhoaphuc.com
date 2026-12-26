// RV-13.2, nhóm A: bốn trang danh sách (Dòng Chảy, Trí Tuệ, Tìm kiếm, Liên hệ) ở một bản dịch, và trang tiếng Việt không đổi chữ.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import DongChayHoangPhapClient from "../../src/app/(public)/dong-chay-hoang-phap/DongChayHoangPhapClient";
import ContactView from "../../src/app/(public)/lien-he/ContactView";
import { AssistantPanel, IDLE } from "../../src/app/(public)/tim-kiem/AskAssistant";
import SearchView from "../../src/app/(public)/tim-kiem/SearchView";
import { LangProvider } from "@/components/public/ngon-ngu/NgonNgu";
import type { TtItem, TtPage } from "@/features/tri-tue/model";
import { TriTuePage } from "@/features/tri-tue/TriTuePage";
import type { DongChayArticle } from "@/lib/dong-chay";
import { type ApprovedArticle, toArticle } from "@/lib/ngon-ngu/ban-dich";
import { fill, translator } from "@/lib/ngon-ngu/chu";
import { hrefIn } from "@/lib/ngon-ngu/dia-chi";
import { articleIn, categoriesIn } from "@/lib/ngon-ngu/dong-chay";
import { FIXED_STRINGS, type Strings } from "@/lib/ngon-ngu/giao-dien";
import { navIn } from "@/lib/ngon-ngu/khung";
import { contactIn } from "@/lib/ngon-ngu/lien-he";
import { shownResults, withTranslations } from "@/lib/ngon-ngu/tim-kiem";
import { triTuePageWith } from "@/lib/ngon-ngu/tri-tue";
import type { MenuNode } from "@/lib/tlhp-site/siteData";
import { SEARCH_SECTIONS, searchItem } from "@/lib/v3-search";

/** Bộ chữ thử: mỗi chữ Việt thành "EN<số>", giữ các phần {…}, nên chữ Việt nào còn sót trong HTML là chữ chưa đi qua `t`. */
const EN: Strings = Object.fromEntries(FIXED_STRINGS.map((source, at) => [source, `EN${at} ${[...source.matchAll(/\{\w+\}/g)].join(" ")}`.trim()]));
const t = translator(EN);
const VIETNAMESE = /[ăâđêôơưàảãáạằẳẵắặầẩẫấậèẻẽéẹềểễếệìỉĩíịòỏõóọồổỗốộờởỡớợùủũúụừửữứựỳỷỹýỵ]/i;
/** Chữ người đọc và trình đọc màn hình gặp, trừ phần có `lang="vi"` (thẻ không chứa thẻ cùng tên). */
const visible = (html: string) =>
	html
		.replace(/<(\w+)([^>]*\slang="vi"[^>]*)>[\s\S]*?<\/\1>/g, "")
		.replace(/<(?!\/)[^>]*>/g, (tag) => ` ${[...tag.matchAll(/(?:aria-label|title|placeholder|alt)="([^"]*)"/g)].map((found) => found[1]).join(" ")} `)
		.replace(/<[^>]*>/g, " ");
const noVietnamese = (html: string) => assert.doesNotMatch(visible(html), VIETNAMESE);
const render = (node: ReactNode) => renderToStaticMarkup(node);
const inEnglish = (node: ReactNode) => render(createElement(() => LangProvider({ lang: "en", strings: EN, children: node })));
const done = (over: Record<string, unknown> = {}) => toArticle({ title: "Approved", summary: "Short", subtitle: "Sub", contentHtml: "<p>x</p>", ...over }) as ApprovedArticle;

test("fill và translator: điền {n}, chữ khách gõ có ngoặc nhọn thì giữ nguyên", () => {
	assert.equal(fill("Bộ {n} phần", { n: 3 }), "Bộ 3 phần");
	assert.equal(fill("“{q}”: {n}", { q: "{n}", n: 1 }), "“{n}”: 1");
	assert.equal(translator({ "Tìm": "Search" })("Tìm"), "Search");
	assert.equal(translator({})("toString"), "toString");
});

test("địa chỉ và menu: trang Trí Tuệ và trang tìm kiếm có ở bản dịch, trang con của chuyên mục thì chưa", () => {
	assert.equal(hrefIn("en", "/tri-tue-phat-phap#phap-am"), "/en/tri-tue-phat-phap#phap-am");
	assert.equal(hrefIn("en", "/tim-kiem?q=a&trang=2"), "/en/tim-kiem?q=a&trang=2");
	assert.equal(hrefIn(null, "/tim-kiem?q=a"), "/tim-kiem?q=a");
	assert.equal(hrefIn("en", "/tim-kiem/x"), "/tim-kiem/x");
	const icon = { type: "none" as const, name: "", svg: "", url: "", color: "" };
	const node = (label: string, href: string, children: MenuNode[] = []): MenuNode => ({ id: label, label, href, openNewTab: false, icon, children });
	const [item] = navIn([node("Trí Tuệ", "/tri-tue-phat-phap", [node("Pháp âm", "/tri-tue-phat-phap/phap-am")])], "en", { "Trí Tuệ": "Wisdom", "Pháp âm": "Recordings" });
	assert.deepEqual([item.href, item.children[0].href], ["/en/tri-tue-phat-phap", "/tri-tue-phat-phap/phap-am"], "trang con chưa có bản dịch");
});

// ------------------------------------------------------------------ Dòng Chảy

const post = (id: string): DongChayArticle => ({ id, slug: id, title: `Bài ${id}`, subtitle: "Phụ đề", date: "2026-01-02", category: "cong-tu", subCategory: "", templeLogo: "tung-lam-hoa-phuc", templeName: "", views: 0, thumbnailUrl: "/images/a.webp", summary: "Tóm ý" });
const CATEGORIES = [
	{ id: "cong-tu", label: "Cộng tu định kỳ", name: "CỘNG TU ĐỊNH KỲ", iconSrc: "/i.webp" },
	{ id: "moi", label: "Chuyên mục mới", name: "CHUYÊN MỤC MỚI", iconSrc: "/i.webp" },
];

test("Dòng Chảy: bài đã duyệt hiện bản dịch, bài và chuyên mục chưa dịch mang lang=vi", () => {
	const items = [articleIn(post("a"), done()), articleIn(post("b"), undefined)];
	assert.deepEqual([items[0].title, items[0].summary, items[0].lang, items[1].title, items[1].lang], ["Approved", "Short", undefined, "Bài b", "vi"]);
	const categories = categoriesIn(CATEGORIES, EN);
	assert.deepEqual(categories.map(({ label, lang }) => [label, lang]), [[EN["Cộng Tu Định Kỳ"], undefined], ["Chuyên mục mới", "vi"]]);
	const initial = { items, total: 30, page: 1, pageCount: 3, category: "all", sort: "newest" as const };
	const html = inEnglish(createElement(DongChayHoangPhapClient, { initial, categories }));
	noVietnamese(html);
	assert.match(html, /href="\/en\/dong-chay-hoang-phap\/a"/);
	assert.match(html, /<a[^>]*lang="vi"[^>]*href="\/en\/dong-chay-hoang-phap\/b"|<a[^>]*href="\/en\/dong-chay-hoang-phap\/b"[^>]*lang="vi"/);
	const vi = render(createElement(DongChayHoangPhapClient, { initial: { ...initial, items: [post("a")] }, categories: CATEGORIES }));
	for (const text of ["DÒNG CHẢY HOẰNG PHÁP", "phụng\u00a0sự nhân\u00a0sinh &amp; hoằng\u00a0dương", "LỰA CHỌN DANH MỤC", "Phân loại", "Mới nhất", "Trang 1/3 · 30 bài", 'href="/dong-chay-hoang-phap/a"']) assert.ok(vi.includes(text), text);
	assert.ok(!vi.includes("lang="));
});

// ------------------------------------------------------------------ Trí Tuệ

const item = (key: string, over: Partial<TtItem> = {}): TtItem => ({ key, kind: "article", isSeries: false, title: `Tựa ${key}`, href: `/tri-tue-phat-phap/${key.replace(/^post:/, "")}`, source: "/images/a.webp", position: "", excerpt: "Đoạn dẫn", date: "", author: "", partCount: 0, duration: "", ...over });
const block = { title: "Tên admin đặt", lead: "Câu dẫn của admin", count: 4, pins: [], moreLabel: "Xem hết" };
const PAGE: TtPage = {
	header: { title: "Trí Tuệ Phật Pháp", text: "Câu admin viết", image: { src: "/a.webp", sizes: "", width: 1, height: 1, position: "" } },
	kinds: [{ kind: "audio", label: "Pháp âm", count: 1234, anchor: "phap-am", href: "/tri-tue-phat-phap/phap-am", enabled: true }],
	sections: [
		{ id: "featured", items: [item("post:a"), item("post:b"), item("series:c", { isSeries: true, partCount: 5, href: "/tri-tue-phat-phap/bo/c" })] },
		{ id: "book", block, items: [item("post:sach", { kind: "book", href: "/tri-tue-phat-phap/doc" })], moreHref: "/tri-tue-phat-phap/an-pham-sach", anchor: "sach" },
		{ id: "audio", block, items: [item("post:d", { kind: "audio", duration: "10:00" })], moreHref: "/tri-tue-phat-phap/phap-am", anchor: "phap-am" },
		{ id: "video", block: { ...block, moreLabel: "" }, items: [item("post:e", { kind: "video" })], moreHref: "/tri-tue-phat-phap/video", anchor: "video" },
		{ id: "reading", cards: [{ id: "di-qua-kho-vui", title: "Đi Qua Khổ Vui Cuộc Đời", text: "Quyển 1", ctaLabel: "Đọc sách", ctaHref: "/tri-tue-phat-phap/di-qua-kho-vui-cuoc-doi", image: null }] },
		{ id: "invite", invite: { title: "Mời của admin", text: "Câu của admin", ctaLabel: "Tìm trong kho", ctaHref: "/tim-kiem" } },
	],
};

test("Trí Tuệ: nhãn đổi hết, câu admin viết chưa dịch thì bỏ, bài đã duyệt hiện bản dịch, sách và bộ giữ địa chỉ tiếng Việt", () => {
	const page = triTuePageWith(PAGE, new Map([["a", done()]]), "en", EN);
	const html = render(createElement(TriTuePage, { page, t, lang: "en" }));
	// Nhãn của nút Nghe gồm chữ đã dịch và tên bài; tên bài chưa dịch là chữ Việt.
	noVietnamese(html.replace(`${EN["Nghe"]}: Tựa post:d`, ""));
	for (const gone of ["Câu admin viết", "Câu dẫn của admin", "Mời của admin", "Câu của admin", "Tên admin đặt"]) assert.ok(!html.includes(gone), gone);
	assert.match(html, /<h3 class="tt-title"><a href="\/en\/tri-tue-phat-phap\/a">Approved</);
	assert.match(html, /lang="vi"><a href="\/en\/tri-tue-phat-phap\/b">Tựa post:b</);
	for (const same of ["/tri-tue-phat-phap/bo/c", "/tri-tue-phat-phap/doc", "/tri-tue-phat-phap/phap-am", "/tri-tue-phat-phap/di-qua-kho-vui-cuoc-doi"]) assert.ok(html.includes(`href="${same}"`), same);
	assert.match(html, /action="\/en\/tim-kiem"/);
	assert.ok(html.includes("1,234"), "số viết theo ngôn ngữ của trang");
});

test("Trí Tuệ tiếng Việt: đúng chữ cũ, không có thuộc tính lang", () => {
	const html = render(createElement(TriTuePage, { page: PAGE }));
	for (const text of ["<b>1.234</b> bài", "Bộ 5 phần", "Thời lượng 10:00", "Đọc <svg", 'aria-label="Nghe: Tựa post:d"', 'action="/tim-kiem"', '<a href="/">Trang chủ</a>', "Tên admin đặt", "Mời của admin"]) assert.ok(html.includes(text), text);
	assert.ok(!html.includes("lang="));
});

// ------------------------------------------------------------------ Tìm kiếm

const found = Array.from({ length: 14 }, (_, at) => searchItem({ section: "dong-chay-hoang-phap", title: `Niệm Phật ${at}`, text: "Tóm ý", href: `/dong-chay-hoang-phap/b${at}`, date: "2026-01-02" }));

test("Tìm kiếm: chỉ hỏi bản dịch của kết quả đang hiện; kết quả có bản dịch bỏ đoạn trích tiếng Việt", () => {
	assert.equal(shownResults(found, { q: "x", section: "", page: 1 }).length, 4);
	assert.deepEqual(shownResults(found, { q: "x", section: "dong-chay-hoang-phap", page: 2 }).map((entry) => entry.href), ["/dong-chay-hoang-phap/b12", "/dong-chay-hoang-phap/b13"]);
	assert.deepEqual(shownResults(found, { q: "x", section: "gioi-thieu", page: 1 }), []);
	const [first, second] = withTranslations([{ ...found[0], body: "thân bài" } as (typeof found)[0], found[1]], new Map([[found[0].href, done()]]));
	assert.deepEqual([first.title, first.text, first.lang, "body" in first], ["Approved", "Short", undefined, false]);
	assert.deepEqual([second.title, second.lang], ["Niệm Phật 1", "vi"]);
});

test("Tìm kiếm: mọi trạng thái của trang không còn chữ Việt ngoài kết quả chưa dịch, liên kết ở lại trong ngôn ngữ", () => {
	const view = (q: string, section = "", page = 1, results = withTranslations(found, new Map())) => inEnglish(createElement(SearchView, { query: { q, section, page }, results, assistant: { auto: false }, t, lang: "en" }));
	for (const html of [view("", "", 1, []), view("zzz", "", 1, []), view("niem phat"), view("niem phat", "dong-chay-hoang-phap", 2), view("niem phat", "dong-chay-hoang-phap", 9)]) {
		noVietnamese(html);
		assert.match(html, /<form[^>]* action="\/en\/tim-kiem"/);
	}
	const html = view("niem phat");
	assert.ok(html.includes('href="/en/tim-kiem?q=niem+phat&amp;muc=dong-chay-hoang-phap"'));
	assert.match(html, /<li[^>]*lang="vi"[^>]*>/);
	const empty = view("", "", 1, []);
	for (const { slug, href } of SEARCH_SECTIONS) assert.ok(empty.includes(`href="${hrefIn("en", href)}"`), slug);
});

test("Trợ lý ở bản dịch: chữ của khối đổi, câu trả lời tiếng Việt mang lang=vi", () => {
	const sources = [{ number: 1, title: "Ăn chay", href: "/gioi-thieu/a", section: "Giới thiệu", date: "" }];
	for (const phase of ["idle", "wait", "asking", "answering", "done", "cut", "none", "rest"] as const) {
		const html = inEnglish(createElement(AssistantPanel, { state: { ...IDLE, phase, sources, text: phase === "done" ? "Lời đáp [1]" : "" }, onAsk: () => undefined }));
		// Nhãn của liên kết nguồn chứa tên bài tiếng Việt nằm trong đoạn lang="vi".
		noVietnamese(html);
		if (phase === "done") assert.match(html, /<p[^>]*lang="vi"[^>]*>Lời đáp /);
	}
});

// ------------------------------------------------------------------ Liên hệ

const INFO = { name: "Tùng Lâm Hòa Phúc", address: "Thôn A", slogan: "Khẩu hiệu", openingHours: "Sáng", mapsUrl: "https://maps.app.goo.gl/x", phones: [{ role: "Thư ký", name: "Người A", phone: "0900000001" }], social: [] };

test("Liên hệ: ô chưa dịch không hiện, bản đồ vẫn tìm bằng địa chỉ gốc", () => {
	const strings = { ...EN, "Tùng Lâm Hòa Phúc": "Temple", "Thôn A": "Village A", "Thư ký": "Secretary", "Người A": "Person A" };
	const data = contactIn({ "site.info": INFO }, false, strings);
	assert.deepEqual([data.title, data.address, data.slogan, data.openingHours, data.phones.length], ["Temple", "Village A", "", "", 1]);
	assert.match(data.mapEmbedUrl, new RegExp(encodeURIComponent("Thôn A")));
	const view = (of: typeof data) => inEnglish(createElement(ContactView, { data: of, t: translator(strings), lang: "en" }));
	noVietnamese(view(data));
	assert.match(view(data), /Secretary: Person A/);
	const failed = contactIn({}, true, strings);
	assert.equal(failed.known, false);
	noVietnamese(view(failed));
	noVietnamese(view(contactIn({ "site.info": INFO }, false, EN)));
});

test("bốn trang mới dùng khung chung: chưa mở ngôn ngữ thì 404, trang tìm kiếm không cho lập chỉ mục", () => {
	for (const name of ["dong-chay-hoang-phap", "tri-tue-phat-phap", "tim-kiem", "lien-he"]) {
		const file = `src/app/[lang]/(trong)/${name}/page.tsx`;
		assert.ok(existsSync(file), file);
		assert.match(readFileSync(file, "utf8"), new RegExp(`mustOpen\\(\\(await params\\)\\.lang, "/${name}"\\)`));
	}
	assert.match(readFileSync("src/app/[lang]/(trong)/tim-kiem/page.tsx", "utf8"), /index: false, follow: true/);
});

test("trang tiếng Việt không kéo danh sách chữ vào gói trình duyệt: tệp dùng ở trình duyệt chỉ lấy kiểu từ giao-dien.ts", () => {
	for (const file of ["src/lib/ngon-ngu/chu.ts", "src/lib/ngon-ngu/dia-chi.ts", "src/components/public/ngon-ngu/NgonNgu.tsx", "src/components/common/CategoryFilter.tsx", "src/app/(public)/dong-chay-hoang-phap/DongChayHoangPhapClient.tsx", "src/app/(public)/tim-kiem/AskAssistant.tsx"]) {
		for (const [line] of readFileSync(file, "utf8").matchAll(/^import.*giao-dien.*$/gm)) assert.match(line, /^import type /, `${file}: ${line}`);
	}
});
