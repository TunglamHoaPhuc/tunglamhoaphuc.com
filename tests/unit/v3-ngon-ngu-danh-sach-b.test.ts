// RV-13.2, nhóm B: bản dịch của các trang danh sách Tông Chỉ, Vũ Trụ, Bảo Tượng, Văn hóa Việt Nam và liên kết Lịch tu học.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createElement, type ComponentProps, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import StatueListClient, { type StatueListItem } from "@/app/(public)/bao-tuong-phat-giao/StatueListClient";
import { LangProvider } from "@/components/public/ngon-ngu/NgonNgu";
import { SubNavbar } from "@/components/tong-chi-tu-hoc/SubNavbar";
import { UniverseGridMode } from "@/features/universe/components/UniverseGridMode";
import { hrefIn, samePageIn, TRANSLATED_LISTS } from "@/lib/ngon-ngu/dia-chi";
import { FIXED_STRINGS, INTERFACE_GROUPS, type Strings } from "@/lib/ngon-ngu/giao-dien";
import { navIn } from "@/lib/ngon-ngu/khung";
import { KIND_OPTIONS } from "@/lib/statue-list";
import type { MenuNode } from "@/lib/tlhp-site/siteData";
import type { V3Area } from "@/lib/v3-data";

const FULL: Strings = Object.fromEntries(FIXED_STRINGS.map((text) => [text, `EN ${text}`]));
const plain = (node: ReactElement) => renderToStaticMarkup(node);
const english = (node: ReactElement) => renderToStaticMarkup(createElement(LangProvider, { lang: "en", strings: FULL } as ComponentProps<typeof LangProvider>, node));

test("bốn trang danh sách có địa chỉ ở bản dịch, trang con vẫn về bản tiếng Việt", () => {
	assert.deepEqual(TRANSLATED_LISTS, ["/tong-chi-tu-hoc", "/vu-tru-phat-giao", "/bao-tuong-phat-giao", "/van-hoa-viet-nam"]);
	for (const path of TRANSLATED_LISTS) {
		assert.equal(hrefIn("en", path), `/en${path}`);
		assert.equal(hrefIn("en", `${path}/?a=1#b`), `/en${path}?a=1#b`);
		assert.equal(hrefIn(null, path), path);
		assert.equal(samePageIn("ja", path), `/ja${path}`);
		assert.equal(samePageIn("ja", `/en${path}`), `/ja${path}`);
		assert.equal(samePageIn(null, `/en${path}`), path);
	}
	for (const path of ["/tong-chi-tu-hoc/an-chay", "/vu-tru-phat-giao/tam-bao", "/vu-tru-phat-giao/tang-kinh-cac", "/bao-tuong/quan-am", "/bao-tuong-phat-giao/x", "/lich-tu-hoc/vu-lan"]) assert.equal(hrefIn("en", path), path);
});

test("Lịch tu học dẫn về khối Lịch ở trang chủ của bản dịch", () => {
	assert.equal(hrefIn("en", "/lich-tu-hoc"), "/en#lich-tu-hoc");
	assert.equal(hrefIn(null, "/lich-tu-hoc"), "/lich-tu-hoc");
});

test("menu của bản dịch dẫn vào các trang danh sách đã có bản dịch", () => {
	const node = (label: string, href: string, children: MenuNode[] = []) => ({ label, href, openNewTab: false, children }) as MenuNode;
	const names = ["Tông Chỉ Tu Học", "Vũ Trụ Phật Giáo", "Bảo Tượng Phật Giáo", "Lịch tu học", "Văn Hóa Việt", "Thanh quy"];
	const hrefs = ["/tong-chi-tu-hoc", "/vu-tru-phat-giao", "/bao-tuong-phat-giao", "/lich-tu-hoc", "https://www.tunglamhoaphuc.com/van-hoa-viet-nam", "/vu-tru-phat-giao/tam-bao"];
	const nav = navIn(names.map((name, at) => node(name, hrefs[at])), "en", { ...FULL, "Lịch tu học": "Calendar", "Thanh quy": "Rules" });
	assert.deepEqual(nav.map((item) => item.href), ["/en/tong-chi-tu-hoc", "/en/vu-tru-phat-giao", "/en/bao-tuong-phat-giao", "/en#lich-tu-hoc", "/en/van-hoa-viet-nam", "/vu-tru-phat-giao/tam-bao"]);
});

test("mỗi địa chỉ có trang thật, kiểm ngôn ngữ đang mở, và trang tiếng Việt mang hreflang", () => {
	const homes: Record<string, [string, string]> = { "/van-hoa-viet-nam": ["(van-hoa)", "(van-hoa)"] };
	for (const path of TRANSLATED_LISTS) {
		const [there, here] = homes[path] ?? ["(trong)", "(public)"];
		const page = readFileSync(`src/app/[lang]/${there}${path}/page.tsx`, "utf8");
		assert.match(page, new RegExp(`mustOpen\\(\\(await params\\)\\.lang, "${path}"\\)`));
		assert.match(page, /translatedMetadata/);
		assert.match(page, /export const revalidate = 60;/);
		const own = readFileSync(`src/app/${here}${path}/page.tsx`, "utf8");
		assert.ok(own.includes(`<Hreflang path="${path}" />`), path);
		assert.match(own, /export const revalidate = 60;/);
	}
	assert.match(readFileSync("src/lib/v3-sitemap.ts", "utf8"), /TRANSLATED_LISTS\.map/);
});

test("chữ mới nằm trong nhóm riêng, không lặp chữ của nhóm khác", () => {
	const labels = INTERFACE_GROUPS.map((group) => group.label);
	for (const label of ["Trang Tông Chỉ Tu Học", "Trang Vũ Trụ Phật Giáo", "Trang Bảo Tượng Phật Giáo", "Trang Văn hóa Việt Nam"]) assert.ok(labels.includes(label), label);
	const mine = INTERFACE_GROUPS.filter((group) => /^Trang (Tông|Vũ|Bảo|Văn)/.test(group.label)).flatMap((group) => group.strings);
	const others = INTERFACE_GROUPS.filter((group) => /^(?!Trang (Tông|Vũ|Bảo|Văn))/.test(group.label)).slice(0, 7).flatMap((group) => group.strings);
	assert.equal(new Set(mine).size, mine.length);
	assert.deepEqual(mine.filter((text) => others.includes(text)), []);
});

const statue = (id: string, over: Partial<StatueListItem> = {}): StatueListItem => ({ id, slug: id, name: `Tượng ${id}`, subtitle: "", areaName: "TAM BẢO", assemblyId: "phat", assemblyName: "Chư Phật", assembly: "phat", group: "", clusterName: "", categoryType: "TƯỢNG CHÍNH", imgUrl: "/images/a.webp", imgPosition: "", imgRotation: 0, ...over }) as StatueListItem;

test("Bảo Tượng: tiếng Việt giữ nguyên chữ, bản dịch đổi khung và đánh dấu tên tượng là chữ Việt", () => {
	const list = createElement(StatueListClient, { statues: [statue("a"), statue("b", { categoryType: "NTPG" }), statue("c", { assemblyId: "" })], assemblies: [{ id: "phat", name: "Chư Phật" }] });
	const vi = plain(list);
	for (const text of ["BẢO TƯỢNG PHẬT GIÁO", "3 Bảo tượng", "1 Tôn tượng", "LỰA CHỌN:", 'placeholder="Tìm tên bảo tượng..."', "Chưa xếp chúng hội", "Tùng\u00a0Lâm\u00a0Hòa\u00a0Phúc."]) assert.ok(vi.includes(text), text);
	assert.doesNotMatch(vi, /lang=/);
	const en = english(list);
	for (const text of ["EN BẢO TƯỢNG PHẬT GIÁO", "EN 3 Bảo tượng", "EN 1 Tôn tượng", "EN LỰA CHỌN:", "EN Chưa xếp chúng hội", "EN Nghệ thuật Phật giáo"]) assert.ok(en.includes(text), text);
	assert.match(vi, /<h1 [^>]*tracking-wider [^>]* whitespace-nowrap flex-shrink-0">/);
	assert.match(en, /<h1 [^>]* sm:whitespace-nowrap sm:shrink-0">/, "tên dịch dài được xuống dòng ở điện thoại");
	assert.match(en, /<h2 lang="vi"[^>]*>Chư Phật</);
	assert.match(en, /<div lang="vi"[^>]*><h3[^>]*>Tượng a</);
	assert.ok(en.includes('href="/bao-tuong/a"'), "trang tượng chưa có bản dịch");
});

test("bộ lọc Loại của Bảo Tượng có đúng các mục của lib/statue-list.ts", () => {
	const code = readFileSync("src/app/(public)/bao-tuong-phat-giao/StatueListClient.tsx", "utf8");
	const own = [...code.slice(code.indexOf("const kindOptions")).matchAll(/\{ id: '(\w+)', name: t\('([^']+)'\) \}/g)].slice(0, KIND_OPTIONS.length).map(([, id, name]) => ({ id, name }));
	assert.deepEqual(own, KIND_OPTIONS);
});

test("Vũ Trụ: bộ lọc và nút theo ngôn ngữ, tên chùa và khu vực vẫn là chữ Việt", () => {
	const area = { id: "a", pinNumber: 1, slug: "tam-bao", name: "Tam Bảo", subtitle: "", temple: "tung-lam-hoa-phuc", templeName: "Tùng Lâm Hòa Phúc", imgUrl: "/images/a.webp" } as V3Area;
	const areas = Array.from({ length: 13 }, (_, at) => ({ ...area, id: `a${at}`, pinNumber: at + 1 }));
	const grid = createElement(UniverseGridMode, { areas, viewMode: "grid", onToggleViewMode: () => {} });
	const vi = plain(grid);
	for (const text of [">SƠ ĐỒ 2D<", ">DẠNG LƯỚI GRID<", ">Tất cả<", ">Phân loại<", ">Mới nhất<", ">XEM THÊM KHU VỰC<"]) assert.ok(vi.includes(text), text);
	assert.doesNotMatch(vi, /lang=/);
	const en = english(grid);
	for (const text of [">EN SƠ ĐỒ 2D<", ">EN Tất cả<", ">EN Mới nhất<", ">EN XEM THÊM KHU VỰC<"]) assert.ok(en.includes(text), text);
	assert.match(en, /<button type="button" lang="vi"[^>]*>Tùng Lâm Hòa Phúc</);
	assert.match(en, /<a [^>]*lang="vi"[^>]*href="\/vu-tru-phat-giao\/tam-bao"|<a [^>]*href="\/vu-tru-phat-giao\/tam-bao"[^>]*lang="vi"/);
});

test("Tông Chỉ: thanh phụ và nút cuộn theo ngôn ngữ, tên nhóm vẫn là chữ Việt", () => {
	const nav = createElement(SubNavbar, { activeSection: "a", isScrolled: false, onScrollToSection: () => {}, navItems: [{ id: "a", label: "Nhóm một" }] });
	assert.ok(plain(nav).includes('aria-label="Mục lục trang"'));
	assert.ok(plain(nav).includes('href="/tong-chi-tu-hoc"'));
	assert.ok(english(nav).includes('aria-label="EN Mục lục trang"'));
	assert.ok(english(nav).includes('href="/en/tong-chi-tu-hoc"'));
	const carousel = readFileSync("src/components/tong-chi-tu-hoc/SectionCarousel.tsx", "utf8");
	assert.match(carousel, /title=\{t\('Cuộn sang trái'\)\}/);
	assert.match(carousel, /<h2\s+lang=\{vi\}/);
});
