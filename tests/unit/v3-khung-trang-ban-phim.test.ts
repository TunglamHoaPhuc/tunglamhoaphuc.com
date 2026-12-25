// Khung trang công khai: mục cha của menu báo trạng thái mở/đóng cho trình đọc màn hình.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Header from "@/components/public/layout/Header";

test("nút có menu con mang aria-expanded", () => {
	assert.match(renderToStaticMarkup(createElement(Header, { scrolled: true })), /<button[^>]*aria-expanded="false"[^>]*><span>Giới thiệu/i);
});
