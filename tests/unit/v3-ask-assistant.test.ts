// Giao diện của trợ lý hỏi đáp (RV-03.4) và khối tìm kiếm ở trang chủ (RV-03.2): từng trạng thái dựng bằng máy chủ React, không trình duyệt.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HomeSearch } from "@/features/home/components/HomeSearch";
import type { AssistantEvent } from "@/lib/tro-ly/events";
import { AssistantPanel, type AssistantState, IDLE, nextState } from "../../src/app/(public)/tim-kiem/AskAssistant";
import SearchView from "../../src/app/(public)/tim-kiem/SearchView";

const SOURCES = [
	{ number: 1, title: "Ăn chay", href: "/tong-chi-tu-hoc/an-chay", section: "Tông Chỉ Tu Học", date: "" },
	{ number: 2, title: "Tin tháng 5", href: "/dong-chay-hoang-phap/tin", section: "Dòng Chảy Hoằng Pháp", date: "2026-05-01" },
];
const after = (...events: AssistantEvent[]) => events.reduce(nextState, { ...IDLE, phase: "asking" } as AssistantState);
const panel = (state: AssistantState) => renderToStaticMarkup(createElement(AssistantPanel, { state, onAsk: () => undefined }));

test("trả lời xong: nói rõ do máy tổng hợp, chỉ còn các nguồn được dẫn, mỗi số là liên kết tới bài gốc", () => {
	const html = panel(after({ type: "sources", sources: SOURCES }, { type: "text", text: "[2] Tháng 5 " }, { type: "text", text: "có lễ [2][7]." }, { type: "done", cited: [2], cut: false }));
	assert.match(html, /do máy tổng hợp/);
	assert.match(html, /aria-label="Nguồn 2: Tin tháng 5"/);
	assert.match(html, /01\/05\/2026/);
	assert.ok(!html.includes("/tong-chi-tu-hoc/an-chay"), "nguồn không được dẫn thì bỏ");
	assert.ok(!html.includes("[7]") && !html.includes(">7<"), "số nguồn không có thật thì bỏ");
	assert.match(html, /role="status"/);
	assert.match(html, /<p[^>]*>Tháng 5 có lễ /, "số mở đầu chỉ là dấu cho máy chủ, không vẽ");
});

test("chữ của mô hình luôn được thoát, không thành thẻ", () => {
	const html = panel(after({ type: "sources", sources: SOURCES }, { type: "text", text: "[1] <img src=x onerror=alert(1)>" }));
	assert.ok(!html.includes("<img"));
	assert.match(html, /aria-busy="true"/);
});

test("hết lượt hoặc hỏng: mời dùng tìm kiếm, không có chữ báo lỗi; chưa có nguồn thì nói chưa tìm thấy trong bài của chùa", () => {
	const rest = panel(after({ type: "rest", sources: SOURCES }));
	assert.match(rest, /tạm nghỉ/);
	assert.doesNotMatch(rest, /lỗi|error|quota|hết hạn mức/i);
	assert.match(rest, /Các bài gần với câu hỏi/);
	const none = panel(after({ type: "none", sources: [] }));
	assert.match(none, /chưa tìm thấy câu trả lời trong các bài của chùa/);
	assert.ok(!none.includes("<ol"));
	assert.match(panel(after({ type: "sources", sources: SOURCES }, { type: "text", text: "[1] A" }, { type: "done", cited: [1], cut: true })), /dừng ở đây/);
});

test("trang tìm kiếm: khối trợ lý chỉ có khi admin bật và đã có từ khóa", () => {
	const view = (q: string, assistant: { auto: boolean } | null) => renderToStaticMarkup(createElement(SearchView, { query: { q, section: "", page: 1 }, results: [], assistant }));
	assert.ok(!view("ăn chay", null).includes("tro-ly"));
	assert.ok(!view("", { auto: false }).includes('id="tro-ly"'));
	assert.match(view("ăn chay", { auto: false }), /Nhờ trợ lý trả lời/);
});

test("khối tìm kiếm trang chủ: biểu mẫu GET tới /tim-kiem, chạy không cần JavaScript, nút hỏi trợ lý chỉ có khi bật", () => {
	const off = renderToStaticMarkup(createElement(HomeSearch));
	assert.match(off, /<form[^>]*action="\/tim-kiem"[^>]*method="get"/);
	assert.match(off, /name="q"/);
	assert.ok(!off.includes("trợ lý"));
	const on = renderToStaticMarkup(createElement(HomeSearch, { assistant: true }));
	assert.match(on, /<button(?=[^>]*name="hoi")(?=[^>]*value="1")/);
	assert.ok(on.indexOf(">Tìm<") < on.indexOf("Hỏi trợ lý</button>"), "Enter chạy nút Tìm (nút gửi đầu tiên)");
});
