// RV-33: trang /khoa-tu dựng ra HTML đúng, không rò nháp; SEO, JSON-LD, sitemap, khối "Thuộc khóa tu", header no-store.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import nextConfig from "../../next.config";
import { FIRST_PHOTOS, largeSources } from "@/features/khoa-tu/Album";
import JsonLd from "@/components/public/JsonLd";
import { HoldingNote } from "@/features/khoa-tu/HoldingNote";
import { HoldingPage, PreviewUnavailable } from "@/features/khoa-tu/HoldingPage";
import { RootPage, SeriesPage } from "@/features/khoa-tu/SeriesPages";
import { todayInVietnam } from "@/features/khoa-tu/today";
import { getHolding, getSeries, listSeries, type Holding } from "@/lib/event-series/read";
import { readDraftHolding } from "@/lib/event-series/preview";
import { holdingJsonLd, holdingMetadata, isoDuration, seriesMetadata } from "@/lib/event-series/seo";
import { eventSeriesPaths, holdingOfItem } from "@/lib/event-series/source";
import type { D1Like } from "@/lib/tlhp-content/sources/d1";
import { doc, instance, link, media, openEventDb, post, series, signToken, talk } from "../helpers/event-series-db";

const SECRET = "bí-mật-thử-nghiệm-đủ-dài-0123456789abcdef";
const long = Array.from({ length: 60 }, (_, i) => `[${String(i).padStart(2, "0")}:00] Đoạn chép lời số ${i} của bản mẫu.`).join("\n");
const full = doc("Vu Lan 2026", "2026-08-27", {
	endDate: "2026-08-28", location: "Chánh điện", description: "Đại lễ Vu Lan.", coverMediaId: "bia", introHtml: '<p>Lời mời</p><script>alert(1)</script><p onclick="x()">Hai</p>',
	sessions: [{ label: "Lễ chính", date: "2026-08-28", start: "08:00", end: "10:30" }, { label: "Khai mạc", date: "2026-08-27", start: "19:00", end: "" }],
	talks: [talk("t1", { title: "Bài một", speaker: "Người giảng", audioUrl: "/anh-goc/audio/2026/08/a-12345678.mp3", duration: "1:02:03", points: ["Ý một", "Ý hai"], transcript: long, quotes: [{ text: "Lời mẫu", time: "02:05" }], clips: [{ youtubeId: "abcdefghijk", title: "Clip mẫu" }] })],
	newsTitle: "Tin sau lễ", newsHtml: "<p>Nội dung tin</p>", gallery: Array.from({ length: 15 }, (_, i) => ({ mediaId: `a${i}`, title: "", caption: "" })),
});

function world() {
	const t = openEventDb();
	media(t, "bia");
	for (let i = 0; i < 15; i++) media(t, `a${i}`);
	series(t, "vu-lan", { title: "Vu Lan" });
	instance(t, { id: "k26", series: "vu-lan", slug: "vu-lan-2026", published: full, draft: { ...full, title: "NHAPKIN tựa", description: "NHAPKIN", introHtml: "<p>NHAPKIN</p>" } });
	instance(t, { id: "k25", series: "vu-lan", slug: "vu-lan-2025", published: doc("Vu Lan 2025", "2025-09-06") });
	instance(t, { id: "k27", series: "vu-lan", slug: "vu-lan-2027", status: "draft", draft: doc("NHAPKIN 2027", "2027-08-16") });
	instance(t, { id: "k23", series: "vu-lan", slug: "vu-lan-2023", status: "hidden", published: doc("NHAPKIN 2023", "2023-08-30") });
	return t;
}
const page = (holding: Holding, over: { today?: string; preview?: boolean } = {}) => renderToStaticMarkup(createElement(HoldingPage, { holding, today: "2026-08-01", ...over }));

test("trang kỳ: đủ ba chặng, tiếng không tự tải, mốc giờ là nút bấm, bản chép lời dài thu gọn mà chữ vẫn trong HTML", async () => {
	const html = page((await getHolding(world().db, "vu-lan", "vu-lan-2026"))!);
	for (const id of ["truoc", "trong", "sau"]) assert.match(html, new RegExp(`<section id="${id}"`));
	assert.match(html, /<audio controls="" preload="none" src="\/anh-goc\/audio\/2026\/08\/a-12345678\.mp3" aria-label="Pháp âm: Bài một"/);
	assert.match(html, /<button type="button" class="kt-time" aria-label="Nghe từ 02:05">/);
	assert.match(html, /<details class="kt-transcript">/);
	assert.match(html, /Đoạn chép lời số 59/);
	assert.doesNotMatch(html, /youtube|iframe/, "clip chỉ nạp YouTube khi bấm");
	assert.ok(html.indexOf("Khai mạc") < html.indexOf("Lễ chính"), "buổi theo thứ tự thời gian");
	assert.match(html, /href="\/khoa-tu\/vu-lan\/vu-lan-2025"[^>]*rel="prev"/);
	assert.doesNotMatch(html, /NHAPKIN|rel="next"/);
	assert.equal((html.match(/<h1/g) ?? []).length, 1);
});

test("HTML của biên tập viên đi qua bộ lọc; ảnh album có kích thước, tải lười, chỉ một phần lúc đầu", async () => {
	const html = page((await getHolding(world().db, "vu-lan", "vu-lan-2026"))!);
	assert.match(html, /Lời mời/);
	assert.doesNotMatch(html, /<script|onclick/);
	const album = html.slice(html.indexOf('class="kt-album"'), html.indexOf("<dialog"));
	const images = album.match(/<img[^>]*>/g) ?? [];
	assert.equal(images.length, FIRST_PHOTOS);
	for (const img of images) assert.ok(/width="\d+"/.test(img) && /height="\d+"/.test(img) && /loading="lazy"/.test(img) && /srcSet="/i.test(img), img);
	assert.match(album, /Xem thêm 3 ảnh/);
});

test("chặng chưa có nội dung không hiện; mốc giờ không có tệp tiếng thì là chữ", async () => {
	const t = openEventDb();
	series(t, "vu-lan");
	instance(t, { id: "it", series: "vu-lan", published: doc("Kỳ ít chữ", "2026-08-27", { talks: [talk("t", { transcript: "[00:10] Ngắn" }), talk("trong", { title: "" })], introHtml: "<p></p>", newsHtml: "<p></p>" }) });
	assert.equal((await getSeries(t.db, "vu-lan"))?.holdings[0].hasNews, false, "bài tin để trống không tính là có tin");
	const html = page((await getHolding(t.db, "vu-lan", "it"))!);
	assert.doesNotMatch(html, /id="truoc"|id="sau"|kt-stages|<audio|class="kt-player"/);
	assert.match(html, /<span class="kt-time">00:10<\/span>/);
	assert.match(html, /<details class="kt-transcript" open="">/);
	assert.equal((html.match(/<article/g) ?? []).length, 1, "bài pháp thoại trống không vẽ");
	assert.doesNotMatch(html, /Kỳ trước|Kỳ sau/);
});

test("nút Thêm vào lịch chỉ khi kỳ chưa qua và không phải bản xem thử", async () => {
	const holding = (await getHolding(world().db, "vu-lan", "vu-lan-2026"))!;
	assert.match(page(holding, { today: "2026-08-28" }), /href="\/khoa-tu\/vu-lan\/vu-lan-2026\/lich\.ics"/);
	assert.doesNotMatch(page(holding, { today: "2026-08-29" }), /lich\.ics/);
	assert.doesNotMatch(page(holding, { preview: true }), /lich\.ics/);
	assert.equal(todayInVietnam(Date.parse("2026-08-27T17:00:00Z")), "2026-08-28");
});

test("xem thử: cùng trang với bản nháp và dải báo; trang công khai không có dải này", async () => {
	const { db } = world();
	const draft = await readDraftHolding(db, await signToken(["event-instance", "k26", "nonce-k26", Date.now() + 60_000], SECRET), { secret: SECRET });
	const html = page(draft!, { preview: true });
	assert.match(html, /Bản xem thử/);
	assert.match(html, /NHAPKIN tựa/);
	assert.doesNotMatch(page((await getHolding(db, "vu-lan", "vu-lan-2026"))!), /Bản xem thử/);
});

test("danh sách dòng và dòng thời gian: năm mới trước, không có kỳ nháp hay ẩn", async () => {
	const { db } = world();
	const timeline = renderToStaticMarkup(createElement(SeriesPage, { series: (await getSeries(db, "vu-lan"))! }));
	assert.deepEqual([...timeline.matchAll(/class="kt-year">(\d+)</g)].map((m) => m[1]), ["2026", "2025"]);
	assert.match(timeline, /1 bài pháp thoại · 15 ảnh · Tin sau khóa tu/);
	const root = renderToStaticMarkup(createElement(RootPage, { all: await listSeries(db) }));
	assert.match(root, /href="\/khoa-tu\/vu-lan"/);
	assert.doesNotMatch(timeline + root, /NHAPKIN/);
});

test("metadata: canonical và ảnh chia sẻ ở host công khai, SEO của biên tập viên thắng, không có chữ nháp", async () => {
	const holding = (await getHolding(world().db, "vu-lan", "vu-lan-2026"))!;
	const meta = holdingMetadata(holding, "27/08/2026 – 28/08/2026");
	assert.equal(meta.title, "Vu Lan 2026 | Tùng Lâm Hòa Phúc");
	assert.equal(meta.description, "Đại lễ Vu Lan.");
	assert.equal(meta.alternates?.canonical, "https://www.tunglamhoaphuc.com/khoa-tu/vu-lan/vu-lan-2026");
	assert.deepEqual(meta.openGraph?.images, ["https://www.tunglamhoaphuc.com/anh-goc/s2-cnv03/tunglamhoaphuc2/x/bia.webp"]);
	const own = holdingMetadata({ ...holding, doc: { ...holding.doc, seoTitle: "Tựa SEO", seoDescription: "Mô tả SEO" } }, "");
	assert.deepEqual([own.title, own.description], ["Tựa SEO | Tùng Lâm Hòa Phúc", "Mô tả SEO"]);
	const bare = holdingMetadata({ ...holding, doc: { ...holding.doc, description: "" } }, "27/08/2026");
	assert.equal(bare.description, "Vu Lan 2026, 27/08/2026, Chánh điện");
	assert.doesNotMatch(JSON.stringify([meta, seriesMetadata((await getSeries(world().db, "vu-lan"))!)]), /NHAPKIN/);
});

test("JSON-LD: Event có giờ Việt Nam, AudioObject có tệp và thời lượng, BreadcrumbList; không chữ nháp", async () => {
	const holding = (await getHolding(world().db, "vu-lan", "vu-lan-2026"))!;
	const [event, audio, crumbs] = holdingJsonLd(holding) as Record<string, unknown>[];
	assert.deepEqual([event["@type"], event.startDate, event.endDate], ["Event", "2026-08-27T19:00:00+07:00", "2026-08-28T10:30:00+07:00"]);
	assert.deepEqual([audio["@type"], audio.contentUrl, audio.duration], ["AudioObject", "https://www.tunglamhoaphuc.com/anh-goc/audio/2026/08/a-12345678.mp3", "PT1H2M3S"]);
	assert.equal(crumbs["@type"], "BreadcrumbList");
	assert.doesNotMatch(JSON.stringify([event, audio, crumbs]), /NHAPKIN/);
	const plain = holdingJsonLd((await getHolding(world().db, "vu-lan", "vu-lan-2025"))!) as Record<string, unknown>[];
	assert.deepEqual([plain.length, plain[0].startDate], [2, "2025-09-06"]);
	assert.deepEqual([isoDuration("05:00"), isoDuration(""), isoDuration("00:00")], ["PT5M", undefined, undefined]);
});

test("khối Thuộc khóa tu: có kỳ thì vẽ liên kết, không thì không vẽ gì; D1 lỗi, treo hay thiếu bảng cũng không làm hỏng trang cũ", async () => {
	const t = world();
	post(t, "p1");
	link(t, "k26", "post", "p1", { role: "news", managed: 1 });
	const html = renderToStaticMarkup(createElement(HoldingNote, { holding: await holdingOfItem("post", "p1", { db: t.db }) }));
	assert.match(html, /Thuộc khóa tu <a href="\/khoa-tu\/vu-lan\/vu-lan-2026"[^>]*>Vu Lan 2026<\/a>/);
	assert.equal(renderToStaticMarkup(createElement(HoldingNote, { holding: null })), "");
	assert.equal(await holdingOfItem("post", "p1", { db: openEventDb({ tables: false }).db }), null);
	assert.equal(await holdingOfItem("post", "p1"), null, "nguồn không phải D1");

	const dbWith = (all: () => Promise<never>): D1Like => {
		const statement = { bind: () => statement, all };
		return { prepare: () => statement };
	};
	const started = Date.now();
	assert.equal(await holdingOfItem("post", "p1", { db: dbWith(() => new Promise<never>(() => undefined)), timeoutMs: 50 }), null);
	assert.ok(Date.now() - started < 1000);
	const original = console.error;
	console.error = () => undefined;
	try {
		const broken = dbWith(() => Promise.reject(new Error("D1 DB is overloaded")));
		assert.equal(await holdingOfItem("post", "p1", { db: broken }), null);
		assert.deepEqual(await eventSeriesPaths(broken), [], "sitemap vẫn đủ các trang khác");
	} finally {
		console.error = original;
	}
	assert.deepEqual(await eventSeriesPaths(), []);
});

test("trang xem thử không lưu đệm ở đâu cả", async () => {
	const rules = await nextConfig.headers!();
	assert.deepEqual(rules.find((rule) => rule.source === "/khoa-tu/xem-thu")?.headers, [{ key: "Cache-Control", value: "private, no-store" }, { key: "Referrer-Policy", value: "no-referrer" }]);
	assert.ok(rules.findIndex((rule) => rule.source === "/khoa-tu/xem-thu") > rules.findIndex((rule) => rule.headers.some((h) => h.key === "Referrer-Policy")), "luật riêng đứng sau luật chung nên thắng");
});

test("chữ thô của biên tập viên (tựa, nơi, SEO) không thành thẻ HTML ở trang, JSON-LD hay metadata", async () => {
	const evil = '</script><script>alert("x")</script>';
	const t = openEventDb();
	series(t, "vu-lan", { title: evil, description: evil });
	instance(t, { id: "k", series: "vu-lan", published: doc(evil, "2026-08-27", { location: evil, description: evil, tags: [evil], seoTitle: evil, seoDescription: evil, talks: [talk("t", { title: evil, speaker: evil, audioUrl: "/anh-goc/audio/a.mp3", points: [evil], transcript: evil, quotes: [{ text: evil, time: "" }] })] }) });
	const holding = (await getHolding(t.db, "vu-lan", "k"))!;
	const html = page(holding) + renderToStaticMarkup(createElement(SeriesPage, { series: (await getSeries(t.db, "vu-lan"))! })) + renderToStaticMarkup(createElement(RootPage, { all: await listSeries(t.db) }));
	assert.doesNotMatch(html, /<script/);
	const data = renderToStaticMarkup(createElement(JsonLd, { data: holdingJsonLd(holding) }));
	assert.equal((data.match(/<script/g) ?? []).length, 3);
	assert.equal((data.match(/<\/script>/g) ?? []).length, 3);
	const first = JSON.parse(data.slice(data.indexOf(">") + 1, data.indexOf("</script>")));
	assert.equal(first.name, evil, "đọc lại đúng nguyên chữ");
	const meta = holdingMetadata(holding, "27/08/2026");
	const head = renderToStaticMarkup(createElement("head", null, createElement("title", null, String(meta.title)), createElement("meta", { name: "description", content: String(meta.description) })));
	assert.doesNotMatch(head, /<script/, "metadata là chuỗi thường, React thoát khi vẽ");
});

const crumbsOf = (html: string) => html.slice(html.indexOf('class="tt-crumbs"'), html.indexOf("</nav>", html.indexOf('class="tt-crumbs"')));

test("đường dẫn ở bản xem thử: dòng hay trang gốc chưa mở (404) thì là chữ, không phải liên kết", async () => {
	const { db } = world();
	const draft = (await readDraftHolding(db, await signToken(["event-instance", "k26", "nonce-k26", Date.now() + 60_000], SECRET), { secret: SECRET }))!;
	const html = (open?: { root: boolean; series: boolean }) => crumbsOf(renderToStaticMarkup(createElement(HoldingPage, { holding: draft, today: "2026-08-01", preview: true, open })));
	const hrefs = (part: string) => [...part.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
	assert.deepEqual(hrefs(html()), ["/", "/khoa-tu", "/khoa-tu/vu-lan"]);
	assert.deepEqual(hrefs(html({ root: true, series: false })), ["/", "/khoa-tu"]);
	const closed = html({ root: false, series: false });
	assert.deepEqual(hrefs(closed), ["/"]);
	assert.match(closed, /<span>Vu Lan<\/span>/, "tên dòng vẫn đọc được");
	assert.equal((closed.match(/aria-current="page"/g) ?? []).length, 1, "chỉ mục cuối là trang đang xem");
	assert.equal((closed.match(/<svg/g) ?? []).length, 3);
});

test("mã xem thử không dùng được: lời báo cho người nhận link và lối về trang chủ", () => {
	const html = renderToStaticMarkup(createElement(PreviewUnavailable));
	assert.match(html, /Link này đã hết hạn hoặc bị thiếu ký tự\. Xin nhắn người gửi để nhận link mới\./);
	assert.match(html, /<a href="\/"[^>]*>Về trang chủ<\/a>/);
	assert.doesNotMatch(html, /quản trị/);
});

test("ảnh lớn của album: srcset không vượt bề rộng thật; không biết bề rộng thì không có srcset", () => {
	const src = "/anh-goc/s2-cnv03/tunglamhoaphuc2/x/a.webp";
	const widths = (width: number | null) => [...(largeSources({ src, width }).srcSet ?? "").matchAll(/ (\d+)w/g)].map((m) => Number(m[1]));
	assert.deepEqual(widths(500), [500]);
	assert.deepEqual(widths(1000), [640, 960, 1000]);
	assert.deepEqual(widths(4000), [640, 960, 1280, 1920]);
	assert.equal(largeSources({ src, width: 500 }).sizes, "min(100vw, 500px)", "ảnh nhỏ không bị phóng to");
	const unknown = largeSources({ src, width: null });
	assert.deepEqual(Object.keys(unknown), ["src"]);
	assert.ok(unknown.src.startsWith(src));
});

test("chữ của nút chỉ có một lần trong HTML, không nhờ CSS lặp lại cho hiệu ứng", async () => {
	const html = page((await getHolding(world().db, "vu-lan", "vu-lan-2026"))!);
	assert.match(html, /<span class="tt-btn__text"><span>Nghe pháp thoại<\/span><\/span>/);
	assert.doesNotMatch(html, /data-label/);
});

test("JSON-LD: giờ kết thúc là giờ muộn nhất của ngày cuối; một buổi ngày cuối thiếu giờ thì chỉ ghi ngày", async () => {
	const holding = (await getHolding(world().db, "vu-lan", "vu-lan-2026"))!;
	const session = (date: string, start: string, end: string) => ({ label: "", date, start, end });
	const endDate = (...sessions: ReturnType<typeof session>[]) => (holdingJsonLd({ ...holding, doc: { ...holding.doc, sessions } })[0] as { endDate: string }).endDate;
	assert.equal(endDate(session("2026-08-28", "08:00", "17:00"), session("2026-08-28", "14:00", "15:00"), session("2026-08-27", "19:00", "21:00")), "2026-08-28T17:00:00+07:00");
	assert.equal(endDate(session("2026-08-28", "08:00", ""), session("2026-08-28", "14:00", "15:00")), "2026-08-28");
	assert.equal(endDate(session("2026-08-27", "19:00", ""), session("2026-08-28", "14:00", "15:00")), "2026-08-28T15:00:00+07:00", "thiếu giờ ở ngày trước thì không sao");
});

test("sitemap: D1 lỗi thoáng qua thì đọc lại một lần; lỗi mãi thì thôi, không đọc lần thứ ba", async () => {
	const { db } = world();
	const flaky = (failures: number) => {
		const state = { calls: 0, db: { prepare: (sql: string) => {
			if (state.calls++ < failures) throw new Error("D1 DB is overloaded");
			return db.prepare(sql);
		} } as D1Like };
		return state;
	};
	const original = console.error;
	console.error = () => undefined;
	try {
		assert.ok((await eventSeriesPaths(flaky(1).db)).some(({ path }) => path === "/khoa-tu/vu-lan/vu-lan-2026"));
		const broken = flaky(9);
		assert.deepEqual(await eventSeriesPaths(broken.db), []);
		assert.equal(broken.calls, 2);
	} finally {
		console.error = original;
	}
});

test("ảnh bìa hẹp hơn bậc đang chào: đầu trang, video và clip dùng chung một địa chỉ tệp gốc, không tải trùng", async () => {
	const holding = (await getHolding(world().db, "vu-lan", "vu-lan-2026"))!;
	const cover = holding.media.bia;
	assert.ok(cover);
	const sets = (width: number | null) => [...page({ ...holding, media: { ...holding.media, bia: { ...cover, src: "/anh-goc/s2-cnv03/cms/media-bia/v1/bia.webp", width } } }).matchAll(/<img[^>]*srcSet="([^"]*bia\.webp[^"]*)"/gi)].map((m) => m[1]);
	const narrow = sets(1121).filter((_, i) => i < 2);
	assert.equal(narrow.length, 2);
	for (const set of narrow) {
		assert.match(set, /@max[^ ]* 1121w/);
		assert.doesNotMatch(set, /1280w|1920w/);
	}
	// Clip trên điện thoại màn nét cần hơn 640px.
	assert.match(narrow[1], /960w/);
	// Không biết bề rộng thật thì chào các bậc như cũ.
	assert.match(sets(null)[0], /1280w.*1920w/);
});
