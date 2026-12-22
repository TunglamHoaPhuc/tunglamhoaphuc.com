// RV-33: V3 đọc dòng sự kiện và kỳ từ D1. Trang công khai chỉ thấy `published_json` của kỳ đang hiện thuộc dòng đang hiện; nháp chỉ qua mã xem thử.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { hasHtml } from "@/lib/event-series/html";
import { coverOf } from "@/lib/event-series/seo";
import { getHolding, getSeries, holdingOf, holdingPaths, listSeries } from "@/lib/event-series/read";
import type { D1Like } from "@/lib/tlhp-content/sources/d1";
import { calendarEvent, doc, instance, link, media, openEventDb, post, series, talk } from "../helpers/event-series-db";

const WWW = process.env.TLHP_WWW_SRC;
const THEIRS = WWW ? path.join(WWW, "libs/eventSeries/document.ts") : "";
const SKIP_WWW: string | false = THEIRS && existsSync(THEIRS) ? false : "TLHP_WWW_SRC chưa đặt hoặc chưa có libs/eventSeries/document.ts: bỏ qua so khớp hợp đồng";
const lf = (text: string) => text.replace(/\r\n/g, "\n");

test("hợp đồng document.ts của V3 giống từng byte bản của admin (trừ kiểu xuống dòng)", { skip: SKIP_WWW }, () => {
	assert.equal(lf(readFileSync("src/lib/event-series/document.ts", "utf8")), lf(readFileSync(THEIRS, "utf8")), "chép lại tệp của admin");
});

// Chép tệp mới của admin thì đổi mã này cùng lúc: node -e "console.log(require('crypto').createHash('sha256').update(require('fs').readFileSync('src/lib/event-series/document.ts','utf8').replace(/\r\n/g,'\n')).digest('hex'))"
const CONTRACT = "4fd16806ee726253e5b9429736fc867269396dc72f30b98634df080053d1c48c";
test("document.ts của V3 không bị sửa riêng ở đây (luôn kiểm, kể cả khi không có mã nguồn admin)", () => {
	assert.equal(createHash("sha256").update(lf(readFileSync("src/lib/event-series/document.ts", "utf8"))).digest("hex"), CONTRACT, "sửa ở admin (src/libs/eventSeries/document.ts) rồi chép sang, đổi CONTRACT theo");
});

/** Vu Lan ba năm đang hiện, cùng mọi dạng không được hiện. */
function world() {
	const t = openEventDb();
	for (const id of ["bia-dong", "bia-26", "a1", "a2"]) media(t, id);
	series(t, "vu-lan", { cover_media_id: "bia-dong", position: 2 });
	series(t, "phat-dan", { position: 1 });
	series(t, "dong-nhap", { status: "draft" });
	series(t, "dong-xoa", { deleted_at: "2026-01-01T00:00:00Z" });
	instance(t, { id: "vl24", series: "vu-lan", slug: "vu-lan-2024", published: doc("Vu Lan 2024", "2024-08-18") });
	instance(t, { id: "vl26", series: "vu-lan", slug: "vu-lan-2026", published: doc("Vu Lan 2026", "2026-08-27", { endDate: "2026-08-28", location: "Chánh điện", coverMediaId: "bia-26", gallery: [{ mediaId: "a1", title: "Ảnh một", caption: "" }, { mediaId: "a2", title: "", caption: "" }, { mediaId: "mat", title: "", caption: "" }], talks: [talk("t1", { audioUrl: "https://x.example/a.mp3", transcript: "BANCHEPLOI" }), talk("t2", { title: "" })], newsHtml: "<p>Tin</p>" }), draft: doc("NHAPKIN tựa mới", "2026-08-30", { description: "NHAPKIN mô tả" }) });
	instance(t, { id: "vl25", series: "vu-lan", slug: "vu-lan-2025", published: doc("Vu Lan 2025", "2025-09-06", { gallery: [{ mediaId: "a2", title: "", caption: "" }] }) });
	instance(t, { id: "an", series: "vu-lan", status: "hidden", published: doc("NHAPKIN kỳ ẩn", "2023-08-01") });
	instance(t, { id: "nhap", series: "vu-lan", status: "draft", draft: doc("NHAPKIN kỳ nháp", "2027-08-01") });
	instance(t, { id: "rac", series: "vu-lan", published: doc("NHAPKIN thùng rác", "2022-08-01"), over: { deleted_at: "2026-01-01T00:00:00Z" } });
	instance(t, { id: "hong", series: "vu-lan", published: "{không phải json" });
	instance(t, { id: "thieu-ngay", series: "vu-lan", published: JSON.stringify({ title: "NHAPKIN thiếu ngày" }) });
	instance(t, { id: "pd-nhap", series: "phat-dan", status: "draft", draft: doc("NHAPKIN Phật Đản", "2026-05-01") });
	instance(t, { id: "trong-dong-nhap", series: "dong-nhap", published: doc("NHAPKIN dòng nháp", "2026-05-01") });
	instance(t, { id: "trong-dong-xoa", series: "dong-xoa", published: doc("NHAPKIN dòng xóa", "2026-05-01") });
	return t;
}

test("danh sách dòng: chỉ dòng đang hiện có kỳ đang hiện; các kỳ mới nhất trước; không lẫn chữ của nháp, kỳ ẩn, thùng rác", async () => {
	const list = await listSeries(world().db);
	assert.deepEqual(list.map((s) => s.slug), ["vu-lan"]);
	assert.deepEqual(list[0].holdings.map((h) => h.slug), ["vu-lan-2026", "vu-lan-2025", "vu-lan-2024"]);
	assert.equal(list[0].cover, "/anh-goc/s2-cnv03/tunglamhoaphuc2/x/bia-dong.webp");
	assert.doesNotMatch(JSON.stringify(list), /NHAPKIN/);
});

test("một dòng: trường nhẹ lấy từ bản đã xuất bản, không kéo bản chép lời; ảnh bìa lùi về ảnh đầu album; đếm pháp thoại có nội dung", async () => {
	const found = await getSeries(world().db, "vu-lan");
	assert.ok(found);
	const [h26, h25, h24] = found.holdings;
	assert.deepEqual([h26.title, h26.startDate, h26.endDate, h26.location, h26.photos, h26.talks, h26.hasNews], ["Vu Lan 2026", "2026-08-27", "2026-08-28", "Chánh điện", 3, 1, true]);
	assert.equal(h26.cover, "/anh-goc/s2-cnv03/tunglamhoaphuc2/x/bia-26.webp");
	assert.equal(h25.cover, "/anh-goc/s2-cnv03/tunglamhoaphuc2/x/a2.webp");
	assert.equal(h24.cover, null);
	assert.doesNotMatch(JSON.stringify(found), /BANCHEPLOI|NHAPKIN/);
	for (const slug of ["phat-dan", "dong-nhap", "dong-xoa", "khong-co", ""]) assert.equal(await getSeries(world().db, slug), null, slug);
});

test("một kỳ: đủ bản đã xuất bản kèm ảnh, kỳ trước và kỳ sau theo ngày; ảnh không còn trong thư viện thì bỏ", async () => {
	const t = world();
	const h = await getHolding(t.db, "vu-lan", "vu-lan-2026");
	assert.ok(h);
	assert.equal(h.doc.title, "Vu Lan 2026");
	assert.equal(h.doc.talks[0].transcript, "BANCHEPLOI");
	assert.deepEqual(Object.keys(h.media).sort(), ["a1", "a2", "bia-26"]);
	assert.equal(h.previous?.slug, "vu-lan-2025");
	assert.equal(h.next, null);
	const mid = await getHolding(t.db, "vu-lan", "vu-lan-2025");
	assert.deepEqual([mid?.previous?.slug, mid?.next?.slug], ["vu-lan-2024", "vu-lan-2026"]);
	assert.doesNotMatch(JSON.stringify([h, mid]), /NHAPKIN/);
});

test("kỳ không được hiện thì không có trang: ẩn, nháp, thùng rác, JSON hỏng, thiếu ngày, dòng nháp, dòng đã xóa, sai dòng", async () => {
	const { db } = world();
	for (const [s, k] of [["vu-lan", "an"], ["vu-lan", "nhap"], ["vu-lan", "rac"], ["vu-lan", "hong"], ["vu-lan", "thieu-ngay"], ["dong-nhap", "trong-dong-nhap"], ["dong-xoa", "trong-dong-xoa"], ["phat-dan", "vu-lan-2026"], ["vu-lan", ""]]) assert.equal(await getHolding(db, s, k), null, `${s}/${k}`);
});

test("sitemap: chỉ địa chỉ đang hiện, có ngày xuất bản", async () => {
	assert.deepEqual(await holdingPaths(world().db), [
		{ path: "/khoa-tu" },
		{ path: "/khoa-tu/vu-lan" },
		{ path: "/khoa-tu/vu-lan/vu-lan-2026", lastModified: "2026-09-01" },
		{ path: "/khoa-tu/vu-lan/vu-lan-2025", lastModified: "2026-09-01" },
		{ path: "/khoa-tu/vu-lan/vu-lan-2024", lastModified: "2026-09-01" },
	]);
	const empty = openEventDb();
	series(empty, "vu-lan");
	assert.deepEqual(await holdingPaths(empty.db), []);
});

test("bài gắn sẵn: chỉ mục đang hiện, theo thứ tự biên tập viên xếp, đúng địa chỉ", async () => {
	const t = openEventDb();
	media(t, "m1");
	series(t, "vu-lan");
	post(t, "p1", { thumbnail_media_id: "m1" });
	post(t, "p2", { section: "tri-tue-phat-phap" });
	post(t, "p-nhap", { status: "draft", title: "NHAPKIN" });
	post(t, "p-hen", { status: "scheduled", publish_at: "2999-01-01T00:00:00.000Z", title: "NHAPKIN" });
	post(t, "p-rac", { deleted_at: "2026-01-01T00:00:00Z", title: "NHAPKIN" });
	calendarEvent(t, "e1");
	calendarEvent(t, "e-an", { status: "hidden", title: "NHAPKIN" });
	const linked = [["post", "p2"], ["event", "e1"], ["post", "p-nhap"], ["post", "p-hen"], ["post", "p-rac"], ["event", "e-an"], ["post", "khong-co"], ["post", "p1"]].map(([type, id]) => ({ type: type as "post" | "event", id }));
	instance(t, { id: "k", series: "vu-lan", published: doc("K", "2026-08-27", { linked }) });
	const h = await getHolding(t.db, "vu-lan", "k");
	assert.deepEqual(h?.linked.map((item) => item.href), ["/tri-tue-phat-phap/bai-p2", "/lich-tu-hoc/lich-e1", "/dong-chay-hoang-phap/bai-p1"]);
	assert.equal(h?.linked[2].image?.src, "/anh-goc/s2-cnv03/tunglamhoaphuc2/x/m1.webp");
	assert.doesNotMatch(JSON.stringify(h), /NHAPKIN/);
});

test("bài hoặc sự kiện thuộc kỳ nào: chỉ khi kỳ đang hiện; mục gắn sẵn phải có trong bản ĐÃ XUẤT BẢN, gắn ở nháp chưa tính", async () => {
	const t = openEventDb();
	series(t, "vu-lan", { title: "Vu Lan" });
	for (const id of ["sinh", "gan", "gan-nhap", "cua-ky-an", "le"]) post(t, id);
	calendarEvent(t, "e1");
	const published = doc("Vu Lan 2026", "2026-08-27", { linked: [{ type: "post", id: "gan" }] });
	instance(t, { id: "k", series: "vu-lan", slug: "vu-lan-2026", published, draft: { ...published, title: "NHAPKIN", linked: [...published.linked, { type: "post", id: "gan-nhap" }] } });
	instance(t, { id: "an", series: "vu-lan", status: "hidden", published: doc("NHAPKIN ẩn", "2025-08-27") });
	link(t, "k", "post", "sinh", { role: "news", managed: 1 });
	link(t, "k", "calendar_event", "e1", { role: "event", managed: 1 });
	link(t, "k", "post", "gan");
	link(t, "k", "post", "gan-nhap");
	link(t, "an", "post", "cua-ky-an", { role: "news", managed: 1 });
	const expected = { title: "Vu Lan 2026", seriesTitle: "Vu Lan", seriesPath: "/khoa-tu/vu-lan", path: "/khoa-tu/vu-lan/vu-lan-2026", dates: "27/08/2026" };
	assert.deepEqual(await holdingOf(t.db, "post", "sinh"), expected);
	assert.deepEqual(await holdingOf(t.db, "post", "gan"), expected);
	assert.deepEqual(await holdingOf(t.db, "event", "e1"), expected);
	for (const id of ["gan-nhap", "cua-ky-an", "le", "e1", ""]) assert.equal(await holdingOf(t.db, "post", id), null, id);
});

test("địa chỉ âm thanh có `..` lưu trong D1 không ra tới trang", async () => {
	const t = openEventDb();
	series(t, "vu-lan");
	instance(t, { id: "k", series: "vu-lan", published: doc("K", "2026-08-27", { talks: [talk("t", { audioUrl: "/anh-goc/audio/../../quan-tri" })] }) });
	assert.equal((await getHolding(t.db, "vu-lan", "k"))?.doc.talks[0].audioUrl, "");
});

test("chưa có bảng 0009: mọi hàm trả rỗng hoặc null, không ném lỗi, không ghi log lỗi", async () => {
	const { db } = openEventDb({ tables: false });
	const logged: unknown[] = [];
	const original = console.error;
	console.error = (...args: unknown[]) => void logged.push(args);
	try {
		assert.deepEqual(await listSeries(db), []);
		assert.equal(await getSeries(db, "vu-lan"), null);
		assert.equal(await getHolding(db, "vu-lan", "k"), null);
		assert.equal(await holdingOf(db, "post", "p1"), null);
		assert.deepEqual(await holdingPaths(db), []);
	} finally {
		console.error = original;
	}
	assert.deepEqual(logged, []);
});

test("D1 hỏng thật (không phải thiếu bảng): trang của kỳ báo lỗi lên, không giả làm 404 rồi bị giữ trong bộ nhớ đệm", async () => {
	const statement = { bind: () => statement, all: async () => Promise.reject(new Error("D1 DB is overloaded")) };
	const broken: D1Like = { prepare: () => statement };
	await assert.rejects(getHolding(broken, "vu-lan", "k"), /overloaded/);
	await assert.rejects(listSeries(broken), /overloaded/);
});

test("hai kỳ cùng ngày bắt đầu: kỳ trước và kỳ sau theo đúng thứ tự của danh sách", async () => {
	const t = openEventDb();
	series(t, "tu");
	instance(t, { id: "a-ngan", series: "tu", published: doc("Ngắn", "2026-08-27") });
	instance(t, { id: "b-dai", series: "tu", published: doc("Dài", "2026-08-27", { endDate: "2026-08-30" }) });
	instance(t, { id: "c-ngan", series: "tu", published: doc("Ngắn hai", "2026-08-27") });
	const order = (await getSeries(t.db, "tu"))!.holdings.map((h) => h.slug);
	assert.deepEqual(order, ["b-dai", "a-ngan", "c-ngan"], "mới nhất trước");
	for (const [i, slug] of order.entries()) {
		const h = await getHolding(t.db, "tu", slug);
		assert.deepEqual([h?.next?.slug, h?.previous?.slug], [order[i - 1], order[i + 1]], slug);
	}
});

test("ảnh bìa đã mất khỏi thư viện: danh sách lùi về ảnh đầu album còn lại, như trang của kỳ", async () => {
	const t = openEventDb();
	series(t, "tu");
	media(t, "con");
	const gallery = ["mat-2", "con"].map((mediaId) => ({ mediaId, title: "", caption: "" }));
	instance(t, { id: "k", series: "tu", published: doc("K", "2026-08-27", { coverMediaId: "mat-1", gallery }) });
	instance(t, { id: "la", series: "tu", published: JSON.stringify({ ...doc("Lạ", "2025-08-27"), gallery: ["không phải ảnh", 5, { mediaId: "con" }] }) });
	const [k, la] = (await getSeries(t.db, "tu"))!.holdings;
	const expected = "/anh-goc/s2-cnv03/tunglamhoaphuc2/x/con.webp";
	assert.deepEqual([k.cover, la.cover], [expected, expected]);
	assert.equal(coverOf((await getHolding(t.db, "tu", "k"))!)?.src, expected);
});

test("danh sách và trang của kỳ cùng một luật có tin hay không", async () => {
	const t = openEventDb();
	series(t, "tu");
	const cases: Record<string, string> = { trong: "<p>&nbsp;</p><p><br></p>", ma: "<script>x()</script>", chu: "<p>Tin</p>", anh: '<p><img src="/anh-goc/a.jpg"></p>', dai: `<p>${"chữ ".repeat(2000)}</p>` };
	for (const [id, newsHtml] of Object.entries(cases)) instance(t, { id, series: "tu", published: doc(id, "2026-08-27", { newsHtml }) });
	const list = (await getSeries(t.db, "tu"))!.holdings;
	const news: Record<string, boolean> = Object.fromEntries(list.map((h) => [h.slug, h.hasNews]));
	for (const [id, html] of Object.entries(cases)) assert.equal(hasHtml(html), news[id], id);
	assert.deepEqual(news, { trong: false, ma: false, chu: true, anh: true, dai: true });
	assert.doesNotMatch(JSON.stringify(list), /chữ chữ/, "không kéo bài tin theo danh sách");
});
