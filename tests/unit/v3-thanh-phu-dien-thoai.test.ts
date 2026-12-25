// RV-23.3: thanh phụ trên điện thoại đứng ngay dưới đầu trang 64 px, ở đầu trang lẫn khi đã cuộn, trên cả bốn loại trang có thanh này.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const PAGES = [
	"src/app/(public)/dong-chay-hoang-phap/[slug]/DongChayDetailClient.tsx",
	"src/app/(public)/tong-chi-tu-hoc/TongChiTuHocClient.tsx",
	"src/app/(public)/tong-chi-tu-hoc/[slug]/TongChiDetailClient.tsx",
	"src/app/(public)/vu-tru-phat-giao/[slug]/AreaDetailClient.tsx",
];

test("RV-23.3: trang có thanh phụ thì body không thành khung cuộn riêng (nếu không, thanh không dính)", () => {
	assert.match(read("src/components/tong-chi-tu-hoc/SubNavbar.tsx"), /className="thanh-phu sticky md:hidden top-\[64px\]/);
	assert.match(read("src/app/globals.css"), /@media \(max-width: 767px\) \{(?:(?!\n\})[\s\S])*body:has\(\.thanh-phu\) \{\s*overflow-x: clip;/);
});

test("RV-23.3: cả bốn loại trang chừa đúng chiều cao đầu trang cho thanh phụ", () => {
	for (const file of PAGES) assert.match(read(file), /className="[^"]*min-h-screen[^"]*\bpt-16\b/, file);
});

test("RV-23.3: nền thanh phụ đặc, chữ bài cuộn phía sau không lộ qua tên bài", () => {
	const nav = read("src/components/tong-chi-tu-hoc/SubNavbar.tsx").match(/<nav className="(thanh-phu [^"]*)"/)?.[1].split(" ") ?? [];
	assert.ok(nav.includes("bg-[#2c1c11]") && !nav.some((name) => /^bg-.*\/\d+$/.test(name)), nav.join(" "));
});
