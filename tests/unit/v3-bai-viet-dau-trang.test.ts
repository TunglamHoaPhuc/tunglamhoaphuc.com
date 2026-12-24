// Đầu trang chung là khối cố định cao 64 px (h-16) và logo thòng xuống dưới nó. Trang bài Dòng Chảy phải chừa đúng khoảng đó:
// thiếu thì thanh điều hướng phụ nằm khuất dưới đầu trang và logo đè lên "Trang Chủ" (lỗi trên www, 24/12/2026).
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import DongChayDetailClient, { type DongChayArticle } from "@/app/(public)/dong-chay-hoang-phap/[slug]/DongChayDetailClient";

const article = { title: "Bài thử", slug: "bai-thu", content: "<p>Nội dung</p>" } as unknown as DongChayArticle;
const html = renderToStaticMarkup(createElement(DongChayDetailClient, { article, relatedArticlesFormatted: [] }));
const top = html.match(/<div class="([^"]*)"><div class="([^"]*)"><nav /);

test("trang bài Dòng Chảy chừa chỗ cho đầu trang cố định trước thanh điều hướng phụ", () => {
	assert.ok(top, "khối gốc phải bắt đầu bằng thanh điều hướng phụ");
	assert.ok(top[1].split(/\s+/).includes("pt-16"), top[1]);
});

test("khung danh sách bài mở từ thanh điều hướng phụ nằm trên ảnh bìa (từ md)", () => {
	// SubNavbar là md:static nên z-index của chính nó không có tác dụng; lớp bọc phải có vị trí và z-index.
	assert.deepEqual(top?.[2].split(/\s+/), ["contents", "md:block", "md:relative", "md:z-30"]);
});
