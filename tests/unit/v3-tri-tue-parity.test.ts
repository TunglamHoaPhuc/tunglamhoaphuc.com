// Trang Trí Tuệ Phật Pháp: những gì V3 CHÉP của www phải giống www, và hai nơi tính "loại bài" phải ra cùng kết quả.
//  1. triTueSettings.ts (lược đồ zod, mặc định, các bộ đọc khoan dung): giống từng byte bản của www, cùng đáp án trên đầu vào hiểm.
//  2. kind.ts (mediaTypeOf chép nguyên văn từ V3 sang www): V3 có hai bản (src/lib/wisdom.ts của trang, src/lib/tlhp-content/kind.ts của lớp đọc)
//     và www có một; cả ba cho cùng loại trên mọi tổ hợp đầu vào, và hai tệp kind.ts giống từng byte.
//  3. Lớp đọc D1: cùng dữ liệu, V3 và www trả cùng bộ, cùng loại, cùng cài đặt.
// Phần so với www cần TLHP_WWW_SRC (thư mục `src` của www); không đặt thì bỏ qua. Phần V3 với V3 luôn chạy.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import { mediaTypeOf as contentKind } from "@/lib/tlhp-content/kind";
import { mediaTypeOf as pageKind } from "@/lib/wisdom";
import * as v3 from "@/lib/tlhp-site/triTueSettings";
import { createFakeD1 } from "../helpers/d1";

const WWW = process.env.TLHP_WWW_SRC;
const SKIP_WWW: string | false = WWW && existsSync(path.join(WWW, "libs/triTueSettings.ts")) ? false : "TLHP_WWW_SRC chưa đặt hoặc www chưa có triTueSettings.ts: bỏ qua so khớp với www";
const lf = (text: string) => text.replace(/\r\n/g, "\n");
const same = (what: string, a: unknown, b: unknown) => assert.equal(JSON.stringify(a), JSON.stringify(b), what);
const load = async <T>(rel: string) => (await import(pathToFileURL(path.join(WWW as string, rel)).href)) as T;

// ── triTueSettings.ts ──────────────────────────────────────────────────────────────────────────────────────────────

test("triTueSettings.ts của V3 giống từng byte bản của www (trừ kiểu xuống dòng)", { skip: SKIP_WWW }, () => {
	const mine = lf(readFileSync(path.resolve("src/lib/tlhp-site/triTueSettings.ts"), "utf8"));
	const theirs = lf(readFileSync(path.join(WWW as string, "libs/triTueSettings.ts"), "utf8"));
	assert.equal(mine, theirs, "lib/tlhp-site/triTueSettings.ts lệch khỏi src/libs/triTueSettings.ts của www: chép lại tệp của www");
});

const pin = (over: Record<string, unknown> = {}) => ({ type: "post", id: "p1", ...over });
const HEADER = [null, undefined, 0, "x", [], {}, { title: "" }, { title: "Tiêu đề", text: "Chữ", imageMediaId: "m1", imagePosition: "center" }, { title: "x".repeat(500), imageMediaId: 5 }, { title: "A", text: 7, imagePosition: null }];
const LAYOUT = [null, "x", [], [{ id: "video", enabled: false }], [{ id: "video", enabled: false }, { id: "video", enabled: true }, { id: "lạ", enabled: true }], [{ id: "invite" }, { id: "featured", enabled: false }, 3, null], Array.from({ length: 20 }, () => ({ id: "book", enabled: true }))];
const FEATURED = [null, {}, { mode: "pinned" }, { mode: "khác", pins: [pin()] }, { mode: "pinned", pins: [pin(), pin({ id: "p2" }), pin({ id: "p3" }), pin({ id: "p4" })] }, { mode: "pinned", pins: [pin({ type: "lạ" }), pin({ id: "" }), { id: "x" }, null, pin({ type: "series", id: "s1" })] }];
const KIND_BLOCK = [null, {}, { title: "Sách", count: 6, lead: "L", moreLabel: "Xem", pins: [pin()] }, { title: "", count: 2 }, { count: 99, pins: "không" }, { title: "T", count: 4.5 }, { pins: Array.from({ length: 9 }, (_, i) => pin({ id: `p${i}` })) }, { title: "x".repeat(200), lead: "y".repeat(400) }];
const READING = [null, [], {}, [{ id: "hoc-tieng-tang", enabled: false, title: "Tạng" }], [{ id: "di-qua-kho-vui", ctaHref: "javascript:alert(1)" }, { id: "hoc-tieng-tang", ctaHref: "//evil.example" }], [{ id: "lạ" }, { id: "di-qua-kho-vui", imageMediaId: "m9", text: "Chữ" }], Array.from({ length: 5 }, () => ({ id: "di-qua-kho-vui" }))];
const INVITE = [null, {}, { title: "T", text: "X", ctaLabel: "Đi", ctaHref: "/tim-kiem" }, { ctaHref: "http://x.example" }, { ctaHref: "https://x.example/p?q=1" }, { title: 3, text: "y".repeat(400) }];

test("hành vi: các bộ đọc khối page.tri-tue.* của V3 và của www cho cùng kết quả trên cùng đầu vào", { skip: SKIP_WWW }, async () => {
	const www = await load<typeof v3>("libs/triTueSettings.ts");
	HEADER.forEach((input, i) => same(`readHeader #${i}`, v3.readHeader(input), www.readHeader(input)));
	LAYOUT.forEach((input, i) => same(`readLayout #${i}`, v3.readLayout(input), www.readLayout(input)));
	FEATURED.forEach((input, i) => same(`readFeatured #${i}`, v3.readFeatured(input), www.readFeatured(input)));
	for (const kind of v3.KINDS) KIND_BLOCK.forEach((input, i) => same(`readKindBlock(${kind}) #${i}`, v3.readKindBlock(kind, input), www.readKindBlock(kind, input)));
	READING.forEach((input, i) => same(`readReading #${i}`, v3.readReading(input), www.readReading(input)));
	INVITE.forEach((input, i) => same(`readInvite #${i}`, v3.readInvite(input), www.readInvite(input)));
	same("TRI_TUE_DEFAULTS", v3.TRI_TUE_DEFAULTS, www.TRI_TUE_DEFAULTS);
	same("khóa các khối", Object.entries(v3.TRI_TUE_BLOCKS).map(([name, block]) => [name, block.key]), Object.entries(www.TRI_TUE_BLOCKS).map(([name, block]) => [name, block.key]));
	for (const href of ["", "/tri-tue-phat-phap", "//evil.example", "/a b", "https://x.example/p", "javascript:alert(1)", "http://x.example"]) same(`safeHref(${href})`, v3.safeHref(href), www.safeHref(href));
});

test("mọi giá trị bị hỏng đều rơi về mặc định, không bao giờ ném lỗi hay để trống (V3)", () => {
	for (const bad of [null, undefined, 0, "x", [], Symbol.iterator.toString(), { title: {} }]) {
		assert.ok(v3.readHeader(bad).title.length > 0);
		assert.equal(v3.readLayout(bad).length, v3.SECTION_IDS.length);
		assert.ok(v3.readReading(bad).length === 2);
		for (const kind of v3.KINDS) assert.ok(v3.readKindBlock(kind, bad).title.length > 0);
	}
});

// ── loại bài ───────────────────────────────────────────────────────────────────────────────────────────────────────

const KIND_INPUTS = (() => {
	const out: Parameters<typeof pageKind>[0][] = [];
	const subs = ["", "video-phat-phap", "phap-am", "an-pham-sach", "an-pham-sach-khac", "bai-viet", "video"];
	const titles = ["", "Bài thường", "Nghe PHÁP ÂM hôm nay", "pháp âm"];
	const audios = [undefined, null, { src: "" }, { src: "/a.mp3" }];
	const youtubes = [undefined, null, "", "dQw4w9WgXcQ"];
	const blocks = [undefined, null, { videoUrl: "" }, { videoUrl: "https://youtu.be/x" }];
	const books = [undefined, null, { title: "Sách" }];
	for (const subCategory of subs) for (const title of titles) for (const audio of audios) for (const youtubeId of youtubes) for (const videoBlock of blocks) for (const sourceBook of books) out.push({ subCategory, title, audio, youtubeId, videoBlock, sourceBook } as never);
	return out;
})();

test("loại bài: wisdom.ts (trang) và tlhp-content/kind.ts (lớp đọc) của V3 cho cùng loại trên mọi tổ hợp", () => {
	assert.ok(KIND_INPUTS.length > 5000);
	for (const input of KIND_INPUTS) assert.equal(contentKind(input as never), pageKind(input), JSON.stringify(input));
});

test("loại bài: hàm của lớp đọc có đúng thân hàm của wisdom.ts (so chữ, bỏ chú thích kiểu)", () => {
	const body = (file: string) => {
		const text = lf(readFileSync(path.resolve(file), "utf8"));
		const start = text.indexOf("{\n\tif (post.audio?.src)");
		return text.slice(start, text.indexOf("\n}\n", start) + 2);
	};
	assert.ok(body("src/lib/wisdom.ts").includes('return "article"'));
	assert.equal(body("src/lib/tlhp-content/kind.ts"), body("src/lib/wisdom.ts"));
});

test("kind.ts của V3 giống từng byte bản của www, và mediaTypeOf của www cho cùng loại", { skip: SKIP_WWW }, async () => {
	const www = await load<{ mediaTypeOf: typeof contentKind }>("libs/content/kind.ts");
	assert.equal(lf(readFileSync(path.resolve("src/lib/tlhp-content/kind.ts"), "utf8")), lf(readFileSync(path.join(WWW as string, "libs/content/kind.ts"), "utf8")));
	for (const input of KIND_INPUTS) assert.equal(www.mediaTypeOf(input as never), pageKind(input), JSON.stringify(input));
});

// ── lớp đọc D1: cùng dữ liệu, cùng đáp án ──────────────────────────────────────────────────────────────────────────

test("lớp đọc D1: V3 và www trả cùng bộ, cùng loại, cùng cài đặt trên cùng dữ liệu (có và chưa có bảng series)", { skip: SKIP_WWW }, async () => {
	const { createD1Repository } = await import("@/lib/tlhp-content/sources/d1");
	const www = await load<{ createD1Repository: typeof createD1Repository }>("libs/content/sources/d1.ts");
	const SECTION = "tri-tue-phat-phap";
	for (const with0006 of [false, true]) {
		const db = createFakeD1();
		for (const [slug, name] of [["phap-am", "Pháp Âm"], ["video-phat-phap", "Video"], ["bai-viet", "Bài viết"]]) db.insert("category", { id: `post:${slug}`, slug, name, kind: "post", section: SECTION });
		[["1", "phap-am"], ["2", "phap-am"], ["3", "video-phat-phap"], ["4", "bai-viet"]].forEach(([id, cat]) => db.insert("post", { id, slug: `bai-${id}`, title: `Bài ${id}`, section: SECTION, category_id: `post:${cat}`, published_date: `2026-10-0${id}`, legacy_views: Number(id) }));
		db.insert("setting", { key: "page.tri-tue.header", value: JSON.stringify({ title: "Đang chạy" }) });
		db.insert("setting", { key: "page.tri-tue.header.draft", value: JSON.stringify({ title: "Nháp" }) });
		if (with0006) {
			db.exec("create table series (id text primary key, slug text, section text, title text, description text default '', cover_media_id text, position integer default 0, status text default 'published', deleted_at text); alter table post add series_id text; alter table post add series_position integer default 0;");
			db.insert("series", { id: "s1", slug: "bo-mot", section: SECTION, title: "Bộ một" });
			db.exec("update post set series_id = 's1', series_position = id where id in ('1', '2')");
		}
		const mine = createD1Repository(db);
		const theirs = www.createD1Repository(db);
		same(`listSeries (0006=${with0006})`, await mine.listSeries(SECTION), await theirs.listSeries(SECTION));
		same(`getSeries (0006=${with0006})`, await mine.getSeries(SECTION, "bo-mot"), await theirs.getSeries(SECTION, "bo-mot"));
		same(`getTriTueSettings (0006=${with0006})`, await mine.getTriTueSettings(), await theirs.getTriTueSettings());
		same(`getTriTueSettings draft (0006=${with0006})`, await mine.getTriTueSettings({ draft: true }), await theirs.getTriTueSettings({ draft: true }));
		for (const kind of ["audio", "video", "article", "book"] as const) for (const excludeSeriesParts of [false, true]) same(`listPosts ${kind} ${excludeSeriesParts}`, await mine.listPosts({ kind, excludeSeriesParts }), await theirs.listPosts({ kind, excludeSeriesParts }));
	}
});

test("lớp đọc D1: bài có cột `extra` (âm thanh, YouTube, sách có bìa) V3 và www trả cùng bài, cùng media, cùng địa chỉ ảnh", { skip: SKIP_WWW }, async () => {
	const { createD1Repository } = await import("@/lib/tlhp-content/sources/d1");
	const www = await load<{ createD1Repository: typeof createD1Repository }>("libs/content/sources/d1.ts");
	const SECTION = "tri-tue-phat-phap";
	const db = createFakeD1();
	for (const [slug, name] of [["phap-am", "Pháp Âm"], ["video-phat-phap", "Video"], ["an-pham-sach", "Ấn phẩm & Sách"], ["bai-viet", "Bài viết"]]) db.insert("category", { id: `post:${slug}`, slug, name, kind: "post", section: SECTION });
	db.insert("media", { id: "m-audio", r2_key: "audio/thoi-phap.mp3", url: null });
	db.insert("media", { id: "m-cover", r2_key: "anh/bia-sach.jpg", url: null });
	db.insert("media", { id: "m-ngoai", r2_key: null, url: "https://example.org/bia.jpg" });
	const rows: [string, string, string, unknown][] = [
		["1", "phap-am", "Thời pháp", { audioMediaId: "m-audio", duration: "45:10" }],
		["2", "phap-am", "Pháp âm theo địa chỉ", { audioUrl: "https://example.org/a.mp3", duration: "10:00" }],
		["3", "video-phat-phap", "Video YouTube", { youtubeId: "dQw4w9WgXcQ" }],
		["4", "an-pham-sach", "Sách có bìa", { book: { title: "Sách A", author: "Tác giả A", coverMediaId: "m-cover", link: "https://example.org/sach" } }],
		["5", "an-pham-sach", "Sách bìa ngoài", { book: { title: "Sách B", author: "", coverMediaId: "m-ngoai" } }],
		["6", "bai-viet", "Bài thường", {}],
		["7", "bai-viet", "Bài extra hỏng", "không phải JSON"],
	];
	for (const [id, cat, title, extra] of rows) db.insert("post", { id, slug: `bai-${id}`, title, section: SECTION, category_id: `post:${cat}`, published_date: `2026-10-0${id}`, legacy_views: Number(id), extra: typeof extra === "string" ? extra : JSON.stringify(extra) });
	const mine = createD1Repository(db);
	const theirs = www.createD1Repository(db);
	same("listPosts", await mine.listPosts({ pageSize: 60 }), await theirs.listPosts({ pageSize: 60 }));
	for (const kind of ["audio", "video", "article", "book"] as const) same(`listPosts ${kind}`, await mine.listPosts({ kind, pageSize: 60 }), await theirs.listPosts({ kind, pageSize: 60 }));
	for (const [id] of rows) same(`getPostBySlug bai-${id}`, await mine.getPostBySlug(`bai-${id}`, SECTION), await theirs.getPostBySlug(`bai-${id}`, SECTION));
	same("resolveMediaUrls", await mine.resolveMediaUrls(["m-audio", "m-cover", "m-ngoai", "không-có"]), await theirs.resolveMediaUrls(["m-audio", "m-cover", "m-ngoai", "không-có"]));
	// Phía V3 tự nó cũng phải đọc đúng (không chỉ giống www): âm thanh, video, sách có bìa.
	const byId = new Map((await mine.listPosts({ pageSize: 60 })).items.map((p) => [p.id, p]));
	assert.equal(byId.get("1")?.kind, "audio");
	assert.equal(byId.get("3")?.kind, "video");
	assert.equal(byId.get("4")?.kind, "book");
	assert.ok(byId.get("4")?.media?.cover, "sách có bìa");
	assert.equal(byId.get("1")?.media?.duration, "45:10");
});
