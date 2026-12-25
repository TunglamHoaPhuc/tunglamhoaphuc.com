// Lớp phủ (ảnh phóng to, thẻ chi tiết, hộp chào mừng) dùng được bằng bàn phím: tiêu điểm vào lớp phủ, Tab không lọt ra ngoài, Escape đóng,
// đóng xong trả tiêu điểm. Phần chạy trong trình duyệt nằm ở BanPhimLopPhu; ở đây giữ phép tính vòng Tab và việc mọi lớp phủ đều có nó.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BanPhimLopPhu, tabTarget } from "@/components/common/BanPhimLopPhu";
import { PHIM_BAM } from "@/components/common/phimBam";
import { NoiDung404 } from "@/components/public/NoiDung404";

test("Tab đi vòng trong lớp phủ", () => {
	assert.equal(tabTarget(3, 2, false), 0, "điểm cuối, Tab: về đầu");
	assert.equal(tabTarget(3, 0, true), 2, "điểm đầu, Shift+Tab: về cuối");
	assert.equal(tabTarget(3, 1, false), null, "ở giữa: trình duyệt tự đi");
	assert.equal(tabTarget(3, -1, false), 0, "mới mở, tiêu điểm ở khung");
	assert.equal(tabTarget(3, -1, true), 2);
	assert.equal(tabTarget(0, -1, false), null, "không có điểm dừng nào");
	assert.match(renderToStaticMarkup(createElement(BanPhimLopPhu, {})), /^<span hidden=""><\/span>$/);
});

// Khung phủ toàn màn hình không phải hộp bật lên (nền trang, màn chờ, chế độ xem riêng của trang) hoặc chưa được trang nào dùng.
const NOT_POPUPS = new Set([
	"app/(public)/tri-tue-phat-phap/hoc-tieng-tang/page.tsx",
	"app/(public)/vu-tru-phat-giao/VuTruPhatGiaoClient.tsx",
	"components/van-hoa-viet-nam/VanHoaScrollytelling.tsx",
	"components/gioi-thieu/TieuSuSuToOdysseyView.tsx", // dùng <dialog>; bản không phải dialog chỉ có ở chế độ trình chiếu LED
	"features/universe/components/TuAnFlipbook.tsx", // chế độ toàn màn hình của chính khung sách
	"features/home/components/GalaxyTimelineGallery.tsx",
	"components/tong-chi-tu-hoc/TongChiArticleSwitcherModal.tsx",
	"features/home/components/heritage/HeritageStoryLightbox.tsx",
	"features/statues/components/BuddhistArtGallery.tsx",
	"features/universe/components/BatBoKimCangGrid.tsx",
	"features/universe/components/ThapNhiDuocXoaGrid.tsx",
	"features/universe/components/WisdomMapOfPatriarchs.tsx",
]);

test("mọi lớp phủ `fixed inset-0` đều gắn BanPhimLopPhu", () => {
	const root = new URL("../../src/", import.meta.url);
	const missing = (readdirSync(root, { recursive: true }) as string[])
		.map((name) => name.replaceAll("\\", "/"))
		.filter((name) => name.endsWith(".tsx") && !NOT_POPUPS.has(name))
		.filter((name) => {
			const source = readFileSync(new URL(name.split("/").map(encodeURIComponent).join("/"), root), "utf8");
			return /className="fixed inset-0/.test(source) && !source.includes("<BanPhimLopPhu");
		});
	assert.deepEqual(missing, []);
});

test("nội dung 404 không tự mang Header hay Footer: bố cục (public) đã có", () => {
	const html = renderToStaticMarkup(createElement(NoiDung404));
	assert.match(html, /<h1/);
	assert.doesNotMatch(html, /<header|<footer|<main/);
});

test("thẻ bấm được: Enter và phím cách bằng một lần bấm; phím bấm trong nút con thì bỏ qua", () => {
	let clicks = 0;
	const card = { click: () => void clicks++ };
	const press = (key: string, target: unknown = card) => {
		let prevented = false;
		PHIM_BAM.onKeyDown({ key, target, currentTarget: card, preventDefault: () => void (prevented = true) } as never);
		return prevented;
	};
	assert.deepEqual([press("Enter"), press(" "), press("a"), press("Enter", {})], [true, true, false, false]);
	assert.equal(clicks, 2);
	assert.match(renderToStaticMarkup(createElement("div", PHIM_BAM)), /role="button" tabindex="0"/);
});
