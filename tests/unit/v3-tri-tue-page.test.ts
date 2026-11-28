// Trang /tri-tue-phat-phap: cấu trúc khối theo bố cục của admin, khối tắt, mặc định khi thiếu cài đặt, mục ghim hỏng, bộ hiện thành một mục,
// ảnh luôn có width/height và không ảnh ngoài, trang dựng đủ khi cài đặt hoặc bảng bộ chưa có.
import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import type { PostSummary, SeriesSummary } from "@/lib/tlhp-content/types";
import { buildTriTuePage, kindHref, type TriTueInput } from "@/features/tri-tue/model";
import { loadTriTuePageFrom, type TriTueSource } from "@/features/tri-tue/source";
import { TriTuePage } from "@/features/tri-tue/TriTuePage";
import { KINDS, SECTION_IDS, TRI_TUE_DEFAULTS, type Kind } from "@/lib/tlhp-site/triTueSettings";

const CATEGORY: Record<Kind, string> = { book: "an-pham-sach", article: "bai-viet", audio: "phap-am", video: "video" };

const post = (id: string, kind: Kind, date: string, over: Partial<PostSummary> = {}): PostSummary =>
	({
		id, slug: `bai-${id}`, title: `Bài ${id}`, subtitle: "", section: "tri-tue-phat-phap", category: { slug: CATEGORY[kind], name: kind }, author: "Tác giả",
		publishedDate: date, views: 1, thumbnail: { src: `/anh-goc/media-tunglamhoaphuc/x/${id}.webp`, position: "center center" }, banner: null, summary: `Tóm tắt ${id}`, galleryCount: 0, pinned: false, ...over,
	}) as PostSummary;

const series = (id: string, kind: Kind, over: Partial<SeriesSummary> = {}): SeriesSummary => ({ id, slug: `bo-${id}`, title: `Bộ ${id}`, description: "Mô tả bộ", coverUrl: "/anh-goc/media-tunglamhoaphuc/x/bia.webp", partCount: 4, kind, latestDate: "2026-11-20", viewsTotal: 9, ...over });

function input(over: Partial<TriTueInput> = {}): TriTueInput {
	const byKind = Object.fromEntries(
		KINDS.map((kind, k) => {
			const items = Array.from({ length: 6 }, (_, i) => post(`${kind}${i}`, kind, `2026-11-${String(20 - i - k).padStart(2, "0")}`));
			return [kind, { items, total: 10 + k }];
		}),
	) as TriTueInput["byKind"];
	return { settings: {}, series: [], byKind, pool: [], categories: [], media: new Map(), ...over };
}

const ids = (page: ReturnType<typeof buildTriTuePage>) => page.sections.map((s) => s.id);

test("không có cài đặt: đủ chín khối theo thứ tự mặc định, chữ mặc định, bốn loại có số bài", () => {
	const page = buildTriTuePage(input());
	assert.deepEqual(ids(page), [...SECTION_IDS]);
	assert.equal(page.header.title, TRI_TUE_DEFAULTS.header.title);
	assert.deepEqual(page.kinds.map((k) => k.count), [10, 11, 12, 13]);
	assert.equal(page.header.image.width, 1280);
	const featured = page.sections.find((s) => s.id === "featured");
	assert.equal(featured && "items" in featured ? featured.items.length : 0, 3);
});

test("bố cục của admin đổi thứ tự và tắt khối: khối tắt không dựng, thanh bốn loại dẫn tới trang con", () => {
	const settings = { layout: [{ id: "invite", enabled: true }, { id: "video", enabled: false }, { id: "audio", enabled: true }, { id: "featured", enabled: false }] };
	const page = buildTriTuePage(input({ settings }));
	assert.deepEqual(ids(page).slice(0, 2), ["invite", "audio"]);
	assert.ok(!ids(page).includes("video"));
	assert.ok(!ids(page).includes("featured"));
	const video = page.kinds.find((k) => k.kind === "video");
	assert.equal(video?.href, "/tri-tue-phat-phap/video");
	assert.equal(page.kinds.find((k) => k.kind === "audio")?.href, "#phap-am");
});

test("khối loại không có mục nào thì không dựng", () => {
	const empty = input();
	empty.byKind.book = { items: [], total: 0 };
	assert.ok(!ids(buildTriTuePage(empty)).includes("book"));
});

test("số mục theo cài đặt (3–8), phần thừa bị bỏ", () => {
	const page = buildTriTuePage(input({ settings: { article: { title: "Bài", lead: "", count: 3, pins: [], moreLabel: "Xem" } } }));
	const article = page.sections.find((s) => s.id === "article");
	assert.equal(article && "items" in article ? article.items.length : -1, 3);
});

test("một bộ hiện thành một mục ghi số phần, dẫn tới /bo/<slug>; phần của bộ không hiện riêng", () => {
	const data = input({ series: [series("a", "audio")] });
	data.byKind.audio.items[0] = post("audio0", "audio", "2026-11-19", { series: { id: "a", slug: "bo-a", title: "Bộ a", position: 1, count: 4 } });
	const page = buildTriTuePage(data);
	const audio = page.sections.find((s) => s.id === "audio");
	assert.ok(audio && "items" in audio);
	const bo = audio.items.filter((i) => i.isSeries);
	assert.equal(bo.length, 1);
	assert.equal(bo[0].href, "/tri-tue-phat-phap/bo/bo-a");
	assert.equal(bo[0].partCount, 4);
	assert.ok(!audio.items.some((i) => i.key === "post:audio0"));
	const html = renderToStaticMarkup(createElement(TriTuePage, { page }));
	assert.match(html, /Bộ 4 phần/);
});

test("mục ghim: còn sống lên đầu, mục trỏ tới thứ không còn bị bỏ qua, ghim sai loại không vào khối loại", () => {
	const extra = post("lac", "video", "2020-01-01");
	const settings = {
		audio: { title: "Pháp âm", lead: "", count: 5, moreLabel: "Xem", pins: [{ type: "post", id: "da-xoa" }, { type: "series", id: "khong-co" }, { type: "post", id: "audio3" }, { type: "post", id: "lac" }] },
	};
	const page = buildTriTuePage(input({ settings, pool: [extra] }));
	const audio = page.sections.find((s) => s.id === "audio");
	assert.ok(audio && "items" in audio);
	assert.equal(audio.items[0].key, "post:audio3");
	assert.ok(!audio.items.some((i) => i.key === "post:lac"));
	assert.equal(new Set(audio.items.map((i) => i.key)).size, audio.items.length);
});

test("Nổi bật ghim: ghim còn sống đứng trước, đủ ba thì thôi; ghim hỏng hết thì rơi về tự động", () => {
	const pinned = buildTriTuePage(input({ settings: { featured: { mode: "pinned", pins: [{ type: "post", id: "video2" }] } } }));
	const f = pinned.sections.find((s) => s.id === "featured");
	assert.ok(f && "items" in f);
	assert.equal(f.items[0].key, "post:video2");
	assert.equal(f.items.length, 3);
	const broken = buildTriTuePage(input({ settings: { featured: { mode: "pinned", pins: [{ type: "post", id: "mất" }] } } }));
	const b = broken.sections.find((s) => s.id === "featured");
	assert.ok(b && "items" in b);
	assert.equal(b.items.length, 3);
});

test("cài đặt hỏng (sai kiểu) không làm mất trang", () => {
	const page = buildTriTuePage(input({ settings: { header: 5, layout: "x", featured: [], book: { count: 99 }, reading: "x", invite: null } }));
	assert.deepEqual(ids(page), [...SECTION_IDS]);
});

test("Phòng đọc tắt từng thẻ; thẻ tắt hết thì không dựng khối", () => {
	const off = TRI_TUE_DEFAULTS.reading.map((c) => ({ ...c, enabled: false }));
	assert.ok(!ids(buildTriTuePage(input({ settings: { reading: off } }))).includes("reading"));
	const one = [{ ...TRI_TUE_DEFAULTS.reading[0] }, { ...TRI_TUE_DEFAULTS.reading[1], enabled: false }];
	const reading = buildTriTuePage(input({ settings: { reading: one } })).sections.find((s) => s.id === "reading");
	assert.ok(reading && "cards" in reading);
	assert.equal(reading.cards.length, 1);
});

test("ảnh nền đầu trang lấy từ thư viện theo id", () => {
	const page = buildTriTuePage(input({ settings: { header: { title: "T", text: "", imageMediaId: "m1", imagePosition: "top" } }, media: new Map([["m1", "/anh-goc/media-tunglamhoaphuc/x/nen.webp"]]) }));
	assert.match(page.header.image.src, /nen\.webp/);
	assert.equal(page.header.image.position, "top");
});

test("kindHref lấy slug chuyên mục có trong D1, thiếu thì dùng slug quen thuộc", () => {
	assert.equal(kindHref("audio", [{ slug: "phap-am-2", name: "x", count: 5 }]), "/tri-tue-phat-phap/phap-am-2");
	assert.equal(kindHref("book", []), "/tri-tue-phat-phap/an-pham-sach");
});

test("HTML: một h1, nút nghe có nhãn, mọi ảnh có width/height, không ảnh ngoài, không địa chỉ B2", () => {
	const page = buildTriTuePage(input({ series: [series("v", "video")] }));
	const html = renderToStaticMarkup(createElement(TriTuePage, { page }));
	assert.equal((html.match(/<h1[ >]/g) ?? []).length, 1);
	assert.match(html, /aria-label="Nghe: Bài audio0"/);
	const imgs = html.match(/<img [^>]*>/g) ?? [];
	assert.ok(imgs.length > 10);
	for (const img of imgs) {
		assert.match(img, /width="\d+"/);
		assert.match(img, /height="\d+"/);
		assert.doesNotMatch(img, /src="https?:\/\/(?!www\.tunglamhoaphuc\.com|v3\.tunglamhoaphuc\.com)/);
	}
	assert.doesNotMatch(html, /backblazeb2|congngheviet/);
	assert.match(html, /action="\/tim-kiem"/);
});

// ------------------------------------------------------------------ bộ nạp

function fakeSource(over: Partial<TriTueSource> = {}): TriTueSource {
	const data = input();
	return {
		settings: async () => ({}),
		series: async () => [],
		categories: async () => [],
		media: async () => new Map(),
		posts: async ({ kind, pageSize, page = 1 }) => {
			const pool = kind ? data.byKind[kind].items : KINDS.flatMap((k) => data.byKind[k].items);
			return { items: pool.slice((page - 1) * pageSize, page * pageSize), total: pool.length, pageCount: Math.max(1, Math.ceil(pool.length / pageSize)) };
		},
		...over,
	};
}

test("bộ nạp: cài đặt, bộ, chuyên mục, ảnh đọc hỏng (chưa có bảng) vẫn dựng đủ trang", async () => {
	const boom = async () => {
		throw new Error("no such table: series");
	};
	const quiet = console.error;
	console.error = () => undefined;
	try {
		const page = await loadTriTuePageFrom(fakeSource({ settings: boom, series: boom, categories: boom, media: boom }));
		assert.deepEqual(ids(page), [...SECTION_IDS]);
	} finally {
		console.error = quiet;
	}
});

test("bộ nạp: đọc bài hỏng thì lỗi đi lên (không hiện trang cũ)", async () => {
	await assert.rejects(loadTriTuePageFrom(fakeSource({ posts: async () => { throw new Error("d1 down"); } })), /d1 down/);
});

test("bộ nạp: chỉ đọc cả danh sách bài khi có mục ghim", async () => {
	let wholeReads = 0;
	const base = fakeSource();
	const counting = fakeSource({ posts: async (q) => { if (!q.kind) wholeReads++; return base.posts(q); } });
	await loadTriTuePageFrom(counting);
	assert.equal(wholeReads, 0);
	await loadTriTuePageFrom(fakeSource({ settings: async () => ({ featured: { mode: "pinned", pins: [{ type: "post", id: "book1" }] } }), posts: async (q) => { if (!q.kind) wholeReads++; return base.posts(q); } }));
	assert.ok(wholeReads > 0);
});
