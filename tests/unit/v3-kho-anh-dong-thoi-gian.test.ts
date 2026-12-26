// Đợt A: dòng thời gian ở đầu /kho-anh. Mốc là năm có ảnh thật của mọi bộ; chỗ đứng tính theo số mốc; thiếu dữ liệu hay cấu hình vẫn dựng được.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { orbitPath, orbitPoints } from "@/features/kho-anh/DongThoiGian";
import { SetListPage } from "@/features/kho-anh/SetPages";
import { collectionJsonLd, yearsOfSets, type KhoAnhBo, type KhoAnhMoc } from "@/lib/kho-anh";

const moc = (slug: string, date: string, count: number, cover: string | null = `/anh-goc/kho/${slug}.webp`): KhoAnhMoc => ({ slug, title: `Bài ${slug}`, date, summary: "", cover, count });
const set = (slug: string, list: KhoAnhMoc[]): KhoAnhBo => ({ slug, title: `Bộ ${slug}`, path: `/kho-anh/${slug}`, cover: null, count: list.reduce((s, m) => s + m.count, 0), moc: list });
const SETS = [set("a", [moc("a1", "2019-02-01", 2), moc("a2", "2024-03-01", 5)]), set("b", [moc("b1", "2024-01-01", 7, null), moc("b2", "2026-05-01", 1)])];
const render = (sets: KhoAnhBo[], config?: Parameters<typeof SetListPage>[0]["config"]) => renderToStaticMarkup(createElement(SetListPage, { sets, config }));

test("Dòng thời gian: năm gom từ mọi bộ, đếm bài và ảnh, ảnh bìa thật không lặp, tối đa bốn", () => {
	const years = yearsOfSets(SETS);
	assert.deepEqual(years.map((y) => [y.year, y.posts, y.count]), [["2019", 1, 2], ["2024", 2, 12], ["2026", 1, 1]]);
	assert.deepEqual(years[1].sets.map((s) => [s.slug, s.posts, s.count]), [["a", 1, 5], ["b", 1, 7]]);
	assert.deepEqual(years[1].covers, [{ src: "/anh-goc/kho/a2.webp", title: "Bài a2" }]);
	const many = yearsOfSets([set("c", Array.from({ length: 9 }, (_, i) => moc(`c${i}`, `2020-01-0${i + 1}`, 1, `/anh-goc/kho/${i % 6}.webp`)))]);
	assert.equal(new Set(many[0].covers.map((c) => c.src)).size, 4);
	assert.deepEqual(yearsOfSets([]), []);
});

test("Dòng thời gian: chỗ đứng đúng với 1, 5, 9, 15 năm; một năm thì đứng giữa và không vẽ đường cong", () => {
	for (const n of [1, 5, 9, 15]) {
		const points = orbitPoints(n);
		assert.equal(points.length, n);
		points.forEach((p, i) => {
			assert.ok(p.x > 0 && p.x < 100 && p.y >= 20 && p.y <= 75, `${n}: ${p.x}, ${p.y}`);
			if (i) assert.ok(p.x > points[i - 1].x);
		});
		assert.equal((orbitPath(points).match(/C /g) ?? []).length, n === 1 ? 0 : n + 1);
	}
	assert.deepEqual(orbitPoints(1), [{ x: 50, y: 50 }]);
});

test("Dòng thời gian: HTML máy chủ đủ mọi năm và liên kết; không cấu hình thì không nhãn, không mô tả", () => {
	const html = render(SETS);
	for (const href of ["?nam=2019", "?nam=2024", "?nam=2026", "/kho-anh/a#nam-2024", "/kho-anh/b#nam-2024"]) assert.ok(html.includes(`href="${href}"`), href);
	assert.ok(!html.includes("ka-nam__label") && !html.includes("ka-nam__text") && !html.includes("ka-orbit__bg"));
	assert.ok(!html.includes("data-open"), "máy chủ không chọn sẵn năm nào");
	assert.equal((html.match(/aria-expanded="false"/g) ?? []).length, 3);
	assert.equal((html.match(/<h2 id="ka-nam-\d{4}-ten" tabindex="-1">/g) ?? []).length, 3);
	assert.ok(!render([]).includes("ka-time"), "không có bộ nào thì ẩn dòng thời gian");
	assert.equal((render([SETS[0]]).match(/class="ka-mark"/g) ?? []).length, 2);
});

test("Dòng thời gian: cấu hình đổi tiêu đề, lời dẫn, ảnh đầu trang, nhãn, mô tả, ảnh mốc; giá trị rỗng thì dùng mặc định", () => {
	const html = render(SETS, { title: "Tựa mới", text: "Lời dẫn mới", image: "/anh-goc/kho/dau.webp", years: { "2024": { label: "Nhãn 2024", text: "Mô tả 2024", image: "/anh-goc/kho/moc.webp" }, "1999": { label: "Năm không ảnh" } } });
	for (const text of ["Tựa mới", "Lời dẫn mới", "ka-orbit__bg", "Nhãn 2024", "Mô tả 2024", "moc.webp"]) assert.ok(html.includes(text), text);
	assert.ok(!html.includes("Năm không ảnh"));
	assert.match(render(SETS, { title: "  ", text: "" }), /<h1[^>]*>Kho Ảnh Tư Liệu<\/h1>/);
});

test("Dòng thời gian: JSON-LD CollectionPage kèm danh sách bộ, địa chỉ luôn là /kho-anh", () => {
	const data = collectionJsonLd(SETS, "https://www.example.test");
	assert.equal(data["@type"], "CollectionPage");
	assert.equal(data.url, "https://www.example.test/kho-anh");
	assert.deepEqual(data.mainEntity.itemListElement.map((i) => i.url), ["https://www.example.test/kho-anh/a", "https://www.example.test/kho-anh/b"]);
});

test("Đầu trang chủ: nút kho ảnh là liên kết tới /kho-anh, ẩn ở bản dịch, không còn lớp phủ", () => {
	const hero = readFileSync("src/features/home/components/Hero.tsx", "utf8");
	assert.match(hero, /\{lang \? null : \(\s*<Link prefetch=\{false\}\s*href="\/kho-anh"/);
	assert.ok(!hero.includes("GalaxyTimelineGallery"));
});
