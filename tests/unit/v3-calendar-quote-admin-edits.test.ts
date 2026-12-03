// Chỉnh sửa "Slide ảnh Lịch tu học" ở admin (bảng quote_image) phải tới đúng slide: D1 → loader (sources/d1.ts) → toScheduleData → buildQuoteList.
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildQuoteList, buildSlides } from "@/features/home/calendar-slides";
import { createD1Repository } from "@/lib/tlhp-content/sources/d1";
import { toScheduleData } from "@/lib/v3-data";
import { createFakeD1, type FakeD1 } from "../helpers/d1";

type Row = { id: string; title: string; key: string | null; pos: number; deleted?: boolean };

function db(rows: Row[], missingMedia: string[] = []): FakeD1 {
	const d = createFakeD1();
	rows.forEach((r, i) => {
		const mid = `m${i}`;
		if (!missingMedia.includes(r.id)) d.insert("media", { id: mid, r2_key: r.key, url: null, deleted_at: r.deleted ? "2026-12-01T00:00:00Z" : null });
		d.insert("quote_image", { id: r.id, title: r.title, media_id: mid, position: r.pos });
	});
	return d;
}

async function gallery(d: FakeD1) {
	const data = toScheduleData(await createD1Repository(d).getSchedule());
	return data.quoteGallery;
}

const row = (id: string, pos: number, key: string | null, title = id): Row => ({ id, title, key, pos });

test("thứ tự position của admin được giữ tới danh sách slide (tháng không có ảnh riêng)", async () => {
	const g = await gallery(db([row("c", 2, "cms/c.webp"), row("a", 0, "cms/a.webp"), row("b", 1, "cms/b.webp")]));
	assert.deepEqual(buildQuoteList(g, { currentMonth: 5 }).map((i) => i.id), ["a", "b", "c"]);
});

test("tiêu đề admin đặt đi tới slide", async () => {
	const g = await gallery(db([row("a", 0, "cms/a.webp", "Tiêu đề mới của Thầy")]));
	const slides = buildSlides(buildQuoteList(g, { currentMonth: 0 }));
	assert.equal(slides.length, 2);
	assert.equal(slides[1].type === "quote" && slides[1].quote.title, "Tiêu đề mới của Thầy");
});

test("ảnh mà media bị mất hoặc đã vào thùng rác bị bỏ, danh sách còn lại vẫn đủ và đúng thứ tự", async () => {
	const rows = [row("a", 0, "cms/a.webp"), row("gone", 1, "cms/g.webp"), row("trash", 2, "cms/t.webp"), row("b", 3, "cms/b.webp"), row("nokey", 4, null)];
	rows[2].deleted = true;
	const g = await gallery(db(rows, ["gone"]));
	assert.deepEqual(buildQuoteList(g, { currentMonth: 0 }).map((i) => i.id), ["a", "b"]);
});

test("không còn dòng nào: gallery rỗng (CalendarSection quay về 12 ảnh tĩnh theo chủ đề tháng)", async () => {
	assert.deepEqual(await gallery(db([])), []);
	assert.deepEqual(buildQuoteList([], { currentMonth: 0 }), []);
});

test("hai ảnh khác nhau admin đặt tên giống nhau ở hai thư mục không bị gộp", () => {
	const list = buildQuoteList(
		[
			{ id: "a", url: "/anh-goc/b/cms/2026/12/loi-thay.webp" },
			{ id: "b", url: "/anh-goc/b/cms/2026/11/loi-thay.webp" },
			{ id: "c", url: "/anh-goc/b/cms/2026/12/thang-05-xyz.webp" },
			{ id: "d", url: "/anh-goc/b/cms/2027/01/thang-06-xyz.webp" },
		],
		{ currentMonth: 0 },
	);
	assert.deepEqual(list.map((i) => i.id), ["a", "b", "c", "d"]);
});

test("ảnh của tháng đang xem lên đầu, phần còn lại giữ thứ tự admin", async () => {
	const g = await gallery(db([row("x", 0, "cms/x.webp"), row("quote-6", 1, "cms/q6.webp"), row("y", 2, "cms/y.webp")]));
	assert.deepEqual(buildQuoteList(g, { currentMonth: 5 }).map((i) => i.id), ["quote-6", "x", "y"]);
});
