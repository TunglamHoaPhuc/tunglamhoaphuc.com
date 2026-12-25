// Khung trang công khai (đợt 25/12/2026): thanh phụ, đường dẫn bài Dòng Chảy, nút lên đầu trang, thanh neo trang chủ, phông mặc định.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import DongChayDetailClient, { type DongChayArticle } from "@/app/(public)/dong-chay-hoang-phap/[slug]/DongChayDetailClient";
import ScrollProgressButton from "@/components/common/ScrollProgressButton";
import VerticalAnchorNav from "@/components/common/VerticalAnchorNav";
import Header from "@/components/public/layout/Header";
import { EMPTY_CHROME, SiteChromeProvider, type ChromeState } from "@/components/public/SiteChrome";
import { SubNavbar } from "@/components/tong-chi-tu-hoc/SubNavbar";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

const headerHtml = (nav: ChromeState["nav"]) => renderToStaticMarkup(createElement(SiteChromeProvider, { value: { ...EMPTY_CHROME, nav } } as ComponentProps<typeof SiteChromeProvider>, createElement(Header, { scrolled: false })));
const adminNav = ["Giới thiệu", "Dòng Chảy Hoằng Pháp", "Vũ Trụ Phật Giáo", "Trí Tuệ Phật Pháp", "Văn Hóa Việt", "Lịch tu học", "Liên hệ"].map((label) => ({ label, href: "/lien-he", newTab: false, children: [] }));
const classesOf = (tag: string | undefined) => (tag?.match(/class="([^"]*)"/)?.[1] ?? "").replaceAll("&amp;", "&").split(/\s+/);

test("PT-01: đầu trang thu khoảng cách dưới 1440 px, đủ mục, nút Tìm kiếm không bị ép nhỏ", () => {
	const html = headerHtml(adminNav);
	for (const item of adminNav) assert.ok(html.includes(`<span>${item.label}</span>`), item.label);
	const nav = classesOf(html.match(/<nav[^>]*>/)?.[0]);
	assert.ok(nav.includes("xl:max-[1440px]:gap-[clamp(18px,12.2vw_-_138px,28px)]") && nav.includes("xl:gap-7"), nav.join(" "));
	assert.ok(classesOf(html.match(/<a [^>]*aria-label="Tìm kiếm"[^>]*>/)?.[0]).includes("lg:max-[1440px]:shrink-0"));
	// Menu do admin lưu giữ giãn chữ gốc từ 1280 px; chỉ menu có sẵn (nhãn dài hơn) mới thu thêm.
	assert.ok(html.includes("xl:tracking-[.1em]") && !html.includes("xl:tracking-[.08em]"));
	const builtIn = headerHtml(null);
	assert.ok(builtIn.includes("xl:tracking-[.08em]") && !builtIn.includes("xl:tracking-[.1em]"));
	assert.ok(classesOf(builtIn.match(/<nav[^>]*>/)?.[0]).includes("gap-[clamp(10px,8vw_-_72px,28px)]"));
});

test("RV-21.2: logo đầu trang bắt đầu từ mép trên màn hình, phóng to tính từ đỉnh", () => {
	const html = headerHtml(adminNav);
	const link = classesOf(html.match(/<a [^>]*title="Tùng Lâm Hòa Phúc"[^>]*>/)?.[0]);
	assert.ok(link.includes("md:self-start") && link.includes("md:-mt-2"), link.join(" "));
	// -mt-2 (8 px) bù đúng khoảng đệm trên md:py-2 (8 px) của thanh.
	assert.ok(classesOf(html.match(/<header[^>]*>/)?.[0]).includes("md:py-2"));
	assert.ok(classesOf(html.match(/<img[^>]*logo-moc-an[^>]*>/)?.[0]).includes("md:origin-top"));
});

test("RV-23.1: thanh phụ chỉ có trên điện thoại, không chiếm chỗ dưới đầu trang ở máy tính", () => {
	const html = renderToStaticMarkup(createElement(SubNavbar, { activeSection: "a", isScrolled: false, onScrollToSection: () => {}, navItems: [{ id: "a", label: "Mục A" }] }));
	const classes = html.match(/<nav class="([^"]*)"/)?.[1].split(/\s+/) ?? [];
	assert.ok(classes.includes("md:hidden"), classes.join(" "));
	assert.ok(classes.includes("sticky") && classes.includes("top-[64px]"), "điện thoại vẫn dính dưới đầu trang");
	assert.match(html, /aria-label="Mục lục trang"/);
});

test("RV-23.2: đường dẫn và nút Quay lại của bài Dòng Chảy nằm sau ảnh bìa", () => {
	const article = { title: "Bài thử", slug: "bai-thu", content: "<p>Nội dung</p>" } as unknown as DongChayArticle;
	const html = renderToStaticMarkup(createElement(DongChayDetailClient, { article, relatedArticlesFormatted: [] }));
	const hero = html.indexOf('<section id="overview"');
	const crumb = html.indexOf('aria-label="Đường dẫn"');
	assert.ok(hero > 0 && crumb > hero, `ảnh bìa ở ${hero}, đường dẫn ở ${crumb}`);
	assert.ok(html.indexOf("Quay lại Dòng Chảy Hoằng Pháp") > hero);
	assert.ok(crumb < html.indexOf('id="article-body"'));
});

test("RV-11.4: nút lên đầu trang không còn số phần trăm, có nhãn", () => {
	const html = renderToStaticMarkup(createElement(ScrollProgressButton));
	assert.doesNotMatch(html, /\d%/);
	assert.match(html, /aria-label="Lên đầu trang"/);
});

test("RV-21.1: thanh neo hiện từ 1536 px, nhãn mục đang xem hiện sẵn từ 1760 px, bàn phím vẫn thấy nhãn", () => {
	const sections = [{ id: "a", label: "Mục A" }, { id: "b", label: "Mục B" }];
	const html = renderToStaticMarkup(createElement(VerticalAnchorNav, { sections, pageTitle: "Trang chủ" }));
	const aside = classesOf(html.match(/<aside[^>]*>/)?.[0]);
	assert.ok(aside.includes("hidden") && aside.includes("2xl:flex"), aside.join(" "));
	const labels = [...html.matchAll(/<span [^>]*>(?=Mục [AB]<)/g)].map((match) => classesOf(match[0]));
	assert.equal(labels.length, 2);
	for (const label of labels) assert.ok(label.includes("opacity-0") && label.includes("group-focus-visible:opacity-100"), label.join(" "));
	assert.equal(labels.filter((label) => label.includes("min-[1760px]:opacity-100")).length, 1, "chỉ mục đang xem hiện sẵn");
	for (const button of html.matchAll(/<button[^>]*>/g)) assert.ok(classesOf(button[0]).includes("focus-visible:ring-2"));
});

test("PT-02: --font-sans không tự trỏ vào chính nó", () => {
	assert.match(read("src/app/globals.css"), /--font-sans: 'UTM Avo'/);
});

test("PT-02: mọi biến phông được dùng đều có khai báo (biến thiếu làm hỏng cả dòng font-family)", () => {
	const files = readdirSync(join(ROOT, "src"), { recursive: true, encoding: "utf8" }).filter((path) => /\.(?:tsx?|css)$/.test(path)).map((path) => ({ path, text: read(join("src", path)) }));
	const declared = new Set(files.flatMap(({ text }) => [...text.matchAll(/(--font-[a-z0-9-]+)["']?\s*:/g)].map((match) => match[1])));
	const missing = files.flatMap(({ path, text }) => [...text.matchAll(/var\((--font-[a-z0-9-]+)/g)].filter((match) => !declared.has(match[1])).map((match) => `${path}: ${match[1]}`));
	assert.deepEqual(missing, []);
});

test("PT-02: tiêu đề Bảo Tượng, Bảo Tháp và bài viết dùng UTM Niagara, không đậm giả", () => {
	const files = {
		"src/app/(public)/bao-tuong-phat-giao/StatueListClient.tsx": 2,
		"src/features/statues/components/StatueDetailCoreLayout.tsx": 6,
		"src/features/universe/components/StatueCollectionGrid.tsx": 2,
		"src/features/universe/components/BaoThapGrid.tsx": 3,
		"src/components/tong-chi-tu-hoc/chi-tiet/TaiNguyenLienQuanCompact.tsx": 1,
		"src/components/tong-chi-tu-hoc/chi-tiet/ReferenceBooksSection.tsx": 2,
		"src/components/tong-chi-tu-hoc/chi-tiet/InfographicArticleRenderer.tsx": 5,
	};
	for (const [path, count] of Object.entries(files)) {
		const tags = [...read(path).matchAll(/<(?:h[1-6]|p|span)\b[^>]*'UTM Niagara'[^>]*>/g)].map((match) => match[0]);
		assert.ok(tags.length >= count, `${path}: ${tags.length}`);
		for (const tag of tags) assert.doesNotMatch(tag, /(?<![\w:-])(?:font-(?:medium|semibold|bold|extrabold|black)|italic)(?![\w-])/, `${path}: ${tag}`);
	}
});

test("PT-08: nút Đăng ký cộng tu dẫn về Lịch tu học", () => {
	const hero = read("src/features/home/components/Hero.tsx");
	const block = hero.slice(hero.indexOf("4. ĐĂNG KÝ CỘNG TU"), hero.indexOf("5. TÌM KIẾM"));
	assert.match(block, /href="\/lich-tu-hoc"/);
});
