import { describe, expect, it } from "vitest";
import { PREVIEW_TTL_MS, verifyPreview } from "../../../src/admin/content/preview";
import { bare } from "../../../src/libs/content/normalize";
import { TRI_TUE_BLOCKS, TRI_TUE_DEFAULTS } from "../../../src/libs/triTueSettings";
import { contentWorld, type ContentWorld } from "../helpers/contentWorld";

type Raw = Record<string, unknown>;
const row = (w: ContentWorld, sql: string, ...args: (string | number | null)[]) => w.raw.prepare(sql).get(...args) as Raw | undefined;
const count = (w: ContentWorld, table: string, where = "1 = 1") => (row(w, `SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`)!.n as number);
const stored = (w: ContentWorld, key: string) => {
	const found = row(w, "SELECT value FROM setting WHERE key = ?", key);
	return found ? JSON.parse(found.value as string) : undefined;
};

function post(w: ContentWorld, id: string, title: string, category: string, over: { status?: string; extra?: object; deleted?: boolean; section?: string; date?: string } = {}) {
	w.raw
		.prepare("INSERT INTO post (id, slug, title, section, category_id, published_date, status, extra, search_text, deleted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
		.run(id, id, title, over.section ?? "tri-tue-phat-phap", `post:tri-tue-phat-phap:${category}`, over.date ?? "2026-05-01", over.status ?? "published", JSON.stringify(over.extra ?? {}), bare(title), over.deleted ? "2026-06-01" : null);
}

async function world() {
	const w = await contentWorld();
	post(w, "audio-1", "Pháp âm Vãng sanh", "phap-am", { extra: { audioUrl: "https://example.test/a.mp3" } });
	post(w, "audio-2", "Pháp âm Niệm Phật", "phap-am", { date: "2026-05-02" });
	post(w, "video-1", "Video Khóa tu", "video", { extra: { youtubeId: "abcdefghijk" } });
	post(w, "book-1", "Sách Đi Qua Khổ Vui", "an-pham-sach", { extra: { book: { title: "Sách" } } });
	post(w, "article-1", "Bài viết về Bồ Đề tâm", "bai-viet");
	post(w, "article-draft", "Bài viết nháp", "bai-viet", { status: "draft" });
	post(w, "article-gone", "Bài viết đã xóa", "bai-viet", { deleted: true });
	post(w, "elsewhere", "Bài ở chuyên trang khác", "bai-viet", { section: "dong-chay-hoang-phap" });
	return w;
}

const editor = async (w: ContentWorld) => w.as("editor@example.test");
const KIND = { title: "Pháp âm", lead: "", count: 5, pins: [] as unknown[], moreLabel: "Xem tất cả" };
const HEADER = { title: "Trí Tuệ", text: "Mô tả", imageMediaId: null, imagePosition: "center 25%" };

describe("reading the page", () => {
	it("lists the nine blocks with their values and drafts, the defaults, and a count of published posts by kind", async () => {
		const w = await world();
		w.raw.prepare("INSERT INTO setting (key, value) VALUES ('page.tri-tue.audio', ?)").run(JSON.stringify({ ...KIND, count: 6 }));
		const got = await (await editor(w)).call("GET", "tri-tue");
		expect(got.status, JSON.stringify(got.json)).toBe(200);
		expect(got.data.blocks.map((block: Raw) => block.block)).toEqual(Object.keys(TRI_TUE_BLOCKS));
		expect(got.data.blocks.find((block: Raw) => block.block === "audio")).toMatchObject({ key: "page.tri-tue.audio", label: "Pháp âm", live: { count: 6 }, draft: null, hasDraft: false });
		expect(got.data.blocks.find((block: Raw) => block.block === "header")).toMatchObject({ live: null, hasDraft: false });
		expect(got.data.defaults).toEqual(JSON.parse(JSON.stringify(TRI_TUE_DEFAULTS)));
		// Drafts, trashed posts and other sections are not counted.
		expect(got.data.counts).toEqual({ book: 1, article: 1, audio: 2, video: 1 });
		expect(got.data.warnings).toEqual([]);
	});

	it("names the pictures the blocks use, so the form can show them", async () => {
		const w = await world();
		const ed = await editor(w);
		await ed.call("PUT", "tri-tue/header", { value: { ...HEADER, imageMediaId: "media-a" } });
		const got = await ed.call("GET", "tri-tue");
		expect(got.data.media["media-a"]).toContain("media-a");
	});

	it("can be read by an author (view) but not changed", async () => {
		const w = await world();
		const author = await w.as("author@example.test");
		expect((await author.call("GET", "tri-tue")).status).toBe(200);
		expect((await author.call("PUT", "tri-tue/header", { value: HEADER })).status).toBe(403);
		expect((await author.call("GET", "tri-tue/pin-options?type=post")).status).toBe(200);
		const viewer = await w.as("viewer@example.test");
		expect((await viewer.call("GET", "tri-tue")).status).toBe(403);
	});
});

describe("drafts and publishing", () => {
	it("saves a draft under <key>.draft, leaves the live value alone, records the picture it uses and logs before and after", async () => {
		const w = await world();
		const ed = await editor(w);
		const saved = await ed.call("PUT", "tri-tue/header", { value: { ...HEADER, imageMediaId: "media-a" } });
		expect(saved.status, JSON.stringify(saved.json)).toBe(200);
		expect(saved.data).toMatchObject({ block: "header", live: null, hasDraft: true, draft: { title: "Trí Tuệ", imageMediaId: "media-a" } });
		expect(stored(w, "page.tri-tue.header.draft").title).toBe("Trí Tuệ");
		expect(stored(w, "page.tri-tue.header")).toBeUndefined();
		expect(count(w, "media_usage", "entity_type = 'setting' AND entity_id = 'page.tri-tue.header.draft' AND media_id = 'media-a'")).toBe(1);
		await ed.call("PUT", "tri-tue/header", { value: { ...HEADER, title: "Tiêu đề khác" } });
		const logs = w.raw.prepare("SELECT action, entity_id, data_before, data_after FROM audit_log WHERE entity_type = 'setting' ORDER BY id").all() as { action: string; entity_id: string; data_before: string | null; data_after: string }[];
		expect(logs.map((log) => [log.action, log.entity_id])).toEqual([["tri_tue.save_draft", "page.tri-tue.header.draft"], ["tri_tue.save_draft", "page.tri-tue.header.draft"]]);
		expect(logs[0].data_before).toBeNull();
		expect(JSON.parse(logs[1].data_before as string).title).toBe("Trí Tuệ");
		expect(JSON.parse(logs[1].data_after).title).toBe("Tiêu đề khác");
		expect(count(w, "media_usage", "entity_id = 'page.tri-tue.header.draft'")).toBe(0);
	});

	it("publishes the draft over the live key, moves the picture usage to it and removes the draft", async () => {
		const w = await world();
		const ed = await editor(w);
		await ed.call("PUT", "tri-tue/header", { value: { ...HEADER, imageMediaId: "media-b" } });
		const published = await ed.call("POST", "tri-tue/header/publish");
		expect(published.status, JSON.stringify(published.json)).toBe(200);
		expect(published.data).toMatchObject({ hasDraft: false, draft: null, live: { imageMediaId: "media-b" } });
		expect(stored(w, "page.tri-tue.header").imageMediaId).toBe("media-b");
		expect(stored(w, "page.tri-tue.header.draft")).toBeUndefined();
		expect(count(w, "media_usage", "entity_id = 'page.tri-tue.header' AND media_id = 'media-b'")).toBe(1);
		expect(count(w, "media_usage", "entity_id = 'page.tri-tue.header.draft'")).toBe(0);
		expect((row(w, "SELECT entity_id FROM audit_log WHERE action = 'tri_tue.publish'")!).entity_id).toBe("page.tri-tue.header");
	});

	it("saves straight to the live key with publish: true, and replaces it (an upsert) the next time", async () => {
		const w = await world();
		const ed = await editor(w);
		await ed.call("PUT", "tri-tue/invite", { value: { title: "A", text: "", ctaLabel: "", ctaHref: "" } });
		const live = await ed.call("PUT", "tri-tue/invite", { value: { title: "B", text: "", ctaLabel: "Đi", ctaHref: "/tim-kiem" }, publish: true });
		expect(live.data).toMatchObject({ live: { title: "B" }, hasDraft: false });
		await ed.call("PUT", "tri-tue/invite", { value: { title: "C", text: "", ctaLabel: "", ctaHref: "" }, publish: true });
		expect(count(w, "setting", "key = 'page.tri-tue.invite'")).toBe(1);
		expect(stored(w, "page.tri-tue.invite").title).toBe("C");
		expect(stored(w, "page.tri-tue.invite.draft")).toBeUndefined();
	});

	it("discards a draft, and answers 409 when there is none to publish or discard", async () => {
		const w = await world();
		const ed = await editor(w);
		expect((await ed.call("POST", "tri-tue/header/publish")).error.code).toBe("no_draft");
		expect((await ed.call("DELETE", "tri-tue/header/draft")).status).toBe(409);
		await ed.call("PUT", "tri-tue/header", { value: HEADER });
		const gone = await ed.call("DELETE", "tri-tue/header/draft");
		expect(gone.data).toMatchObject({ hasDraft: false, draft: null });
		expect(stored(w, "page.tri-tue.header.draft")).toBeUndefined();
		expect(count(w, "audit_log", "action = 'tri_tue.discard_draft'")).toBe(1);
	});

	it("needs the publish right to go live: an update-only role may keep drafts but not publish", async () => {
		const w = await world();
		w.raw.prepare("INSERT INTO role (id, name, description, is_system, created_at, updated_at) VALUES ('role-draft', 'Chỉ nháp', '', 0, '2026', '2026')").run();
		for (const action of ["view", "update"]) w.raw.prepare("INSERT INTO role_permission (role_id, module, action, scope) VALUES ('role-draft', 'pageTriTue', ?, 'all')").run(action);
		const { hashPassword } = await import("../../../src/admin/auth/password");
		const { FAST, PASSWORD } = await import("../helpers/adminWorld");
		w.raw.prepare("INSERT INTO user (id, email, name, role, role_id, password_hash, created_at) VALUES ('drafter', 'drafter@example.test', 'Nháp', 'viewer', 'role-draft', ?, '2026')").run(hashPassword(PASSWORD, FAST));
		const drafter = await w.as("drafter@example.test");
		expect((await drafter.call("PUT", "tri-tue/header", { value: HEADER })).status).toBe(200);
		expect((await drafter.call("PUT", "tri-tue/header", { value: HEADER, publish: true })).status).toBe(403);
		expect((await drafter.call("POST", "tri-tue/header/publish")).status).toBe(403);
		expect(stored(w, "page.tri-tue.header")).toBeUndefined();
	});

	it("checks the picture again at publish: a draft whose picture was deleted since cannot go live", async () => {
		const w = await world();
		const ed = await editor(w);
		await ed.call("PUT", "tri-tue/header", { value: { ...HEADER, imageMediaId: "media-b" } });
		w.raw.prepare("UPDATE media SET deleted_at = '2026-11-01' WHERE id = 'media-b'").run();
		expect((await ed.call("POST", "tri-tue/header/publish")).status).toBe(400);
		expect(stored(w, "page.tri-tue.header")).toBeUndefined();
	});
});

describe("what is refused", () => {
	it("checks each block's shape and says which field is wrong", async () => {
		const w = await world();
		const ed = await editor(w);
		const bad = async (block: string, value: unknown) => (await ed.call("PUT", `tri-tue/${block}`, { value })).error;
		expect((await bad("header", { ...HEADER, title: "" })).fields.title).toBeTruthy();
		expect((await bad("header", { ...HEADER, imageMediaId: "khong-co" })).fields.imageMediaId).toBeTruthy();
		expect((await bad("audio", { ...KIND, count: 2 })).fields.count).toBeTruthy();
		expect((await bad("audio", { ...KIND, count: 9 })).fields.count).toBeTruthy();
		expect((await bad("audio", { ...KIND, pins: Array.from({ length: 5 }, (_, i) => ({ type: "post", id: `p${i}` })) })).fields.pins).toBeTruthy();
		expect((await bad("featured", { mode: "pinned", pins: Array.from({ length: 4 }, (_, i) => ({ type: "post", id: `p${i}` })) })).fields.pins).toBeTruthy();
		expect((await bad("featured", { mode: "tu-chon", pins: [] })).fields.mode).toBeTruthy();
		expect((await bad("layout", [{ id: "book", enabled: true }, { id: "book", enabled: false }])).fields._).toBeTruthy();
		expect((await bad("layout", [{ id: "khong-co", enabled: true }])).code).toBe("invalid_input");
		const card = { id: "hoc-tieng-tang", enabled: true, title: "T", text: "", imageMediaId: null, ctaLabel: "Vào", ctaHref: "/tri-tue-phat-phap/hoc-tieng-tang" };
		for (const evil of ["javascript:alert(1)", "//evil.example", "/a b", "http://khong-bao-mat.example", "/\\evil"]) {
			expect((await bad("reading", [{ ...card, ctaHref: evil }])).fields["0.ctaHref"], evil).toBeTruthy();
			expect((await bad("invite", { title: "A", text: "", ctaLabel: "", ctaHref: evil })).fields.ctaHref, evil).toBeTruthy();
		}
		expect((await bad("reading", [card, card])).fields._).toBeTruthy();
		expect((await bad("header", "x")).code).toBe("invalid_input");
		expect(count(w, "setting", "key LIKE 'page.tri-tue.%'")).toBe(0);
	});

	it("answers 404 for a block that does not exist, and 400 for a body without value", async () => {
		const w = await world();
		const ed = await editor(w);
		expect((await ed.call("PUT", "tri-tue/khong-co", { value: {} })).status).toBe(404);
		expect((await ed.call("POST", "tri-tue/khong-co/publish")).status).toBe(404);
		expect((await ed.call("DELETE", "tri-tue/khong-co/draft")).status).toBe(404);
		expect((await ed.call("PUT", "tri-tue/header", {})).status).toBe(400);
	});

	it("refuses a pin to something that never existed (or sits in another section) and the same pin twice", async () => {
		const w = await world();
		const ed = await editor(w);
		const pins = (list: unknown[]) => ed.call("PUT", "tri-tue/audio", { value: { ...KIND, pins: list } });
		const ghost = await pins([{ type: "post", id: "audio-1" }, { type: "post", id: "khong-co" }]);
		expect(ghost.status).toBe(400);
		expect(ghost.error.fields["pins.1"]).toBeTruthy();
		expect((await pins([{ type: "post", id: "elsewhere" }])).status).toBe(400);
		expect((await pins([{ type: "series", id: "khong-co" }])).status).toBe(400);
		expect((await pins([{ type: "post", id: "audio-1" }, { type: "post", id: "audio-1" }])).error.fields.pins).toBeTruthy();
		expect((await pins([{ type: "post", id: "audio-1" }, { type: "post", id: "audio-2" }])).status).toBe(200);
	});
});

describe("pins that lead nowhere", () => {
	it("warns about a pin to a post or series that is gone, hidden or of another kind, in the live value and in the draft", async () => {
		const w = await world();
		const ed = await editor(w);
		const series = await ed.call("POST", "series", { title: "Bộ Pháp Âm" });
		await ed.call("PUT", `series/${series.data.id}/parts`, { version: 1, postIds: ["audio-1"] });
		await ed.call("PUT", "tri-tue/audio", { value: { ...KIND, pins: [{ type: "post", id: "article-gone" }, { type: "post", id: "article-draft" }, { type: "series", id: series.data.id }, { type: "post", id: "video-1" }] }, publish: true });
		let got = await ed.call("GET", "tri-tue");
		const messages = (got.data.warnings as { block: string; message: string }[]).map((warning) => `${warning.block}: ${warning.message}`);
		expect(messages).toHaveLength(3);
		expect(messages.join("\n")).toContain("Bài viết đã xóa");
		expect(messages.join("\n")).toContain("Bài viết nháp");
		expect(messages.join("\n")).toContain("không thuộc loại");
		expect(got.data.warnings.every((warning: Raw) => warning.block === "audio")).toBe(true);
		// The series goes to the trash: a new warning. A draft with a bad pin is reported as a draft.
		await ed.call("DELETE", `series/${series.data.id}`);
		await ed.call("PUT", "tri-tue/featured", { value: { mode: "pinned", pins: [{ type: "post", id: "article-gone" }] } });
		got = await ed.call("GET", "tri-tue");
		const text = (got.data.warnings as { block: string; message: string }[]).map((warning) => `${warning.block}: ${warning.message}`);
		expect(text.some((line) => line.startsWith("audio:") && line.includes("Bộ Pháp Âm") && line.includes("thùng rác"))).toBe(true);
		expect(text.some((line) => line.startsWith("featured: Bản nháp:") && line.includes("Bài viết đã xóa"))).toBe(true);
		// Nothing was refused or rewritten: the live value still holds all four pins.
		expect(stored(w, "page.tri-tue.audio").pins).toHaveLength(4);
	});
});

describe("names of the pins", () => {
	it("answers pinTitles for the pins of the live value and of the draft, and leaves out what does not exist", async () => {
		const w = await world();
		const ed = await editor(w);
		const series = await ed.call("POST", "series", { title: "Bộ Pháp Âm" });
		await ed.call("PUT", "tri-tue/audio", { value: { ...KIND, pins: [{ type: "post", id: "audio-1" }, { type: "series", id: series.data.id }] }, publish: true });
		await ed.call("PUT", "tri-tue/featured", { value: { mode: "pinned", pins: [{ type: "post", id: "article-1" }] } });
		const got = await ed.call("GET", "tri-tue");
		expect(got.data.pinTitles).toEqual({ "post:audio-1": "Pháp âm Vãng sanh", [`series:${series.data.id}`]: "Bộ Pháp Âm", "post:article-1": "Bài viết về Bồ Đề tâm" });
	});
});

describe("finding something to pin", () => {
	it("finds published posts of the section by words without accents, with kind and date, at most 20", async () => {
		const w = await world();
		const ed = await editor(w);
		const found = await ed.call("GET", `tri-tue/pin-options?type=post&q=${encodeURIComponent("Bồ đề")}`);
		expect(found.status, JSON.stringify(found.json)).toBe(200);
		expect(found.data.items).toEqual([{ type: "post", id: "article-1", title: "Bài viết về Bồ Đề tâm", kind: "article", date: "2026-05-01" }]);
		const phapAm = await ed.call("GET", `tri-tue/pin-options?type=post&q=${encodeURIComponent("pháp âm")}`);
		expect(phapAm.data.items.map((item: Raw) => [item.id, item.kind])).toEqual([["audio-2", "audio"], ["audio-1", "audio"]]);
		const none = await ed.call("GET", "tri-tue/pin-options?type=post");
		expect(none.data.items.map((item: Raw) => item.id)).not.toContain("article-draft");
		expect(none.data.items.map((item: Raw) => item.id)).not.toContain("article-gone");
		expect(none.data.items.map((item: Raw) => item.id)).not.toContain("elsewhere");
		for (let i = 0; i < 25; i++) post(w, `many-${i}`, `Bài nhiều ${i}`, "bai-viet");
		expect((await ed.call("GET", "tri-tue/pin-options?type=post&q=nhieu")).data.items).toHaveLength(20);
	});

	it("finds published series, shows the kind of their first part and the latest date, and skips hidden ones", async () => {
		const w = await world();
		const ed = await editor(w);
		const shown = await ed.call("POST", "series", { title: "Bộ Pháp Âm Vãng Sanh" });
		await ed.call("PUT", `series/${shown.data.id}/parts`, { version: 1, postIds: ["audio-1", "audio-2"] });
		await ed.call("POST", "series", { title: "Bộ Pháp Âm ẩn", status: "draft" });
		const found = await ed.call("GET", `tri-tue/pin-options?type=series&q=${encodeURIComponent("phap am")}`);
		expect(found.data.items).toEqual([{ type: "series", id: shown.data.id, title: "Bộ Pháp Âm Vãng Sanh", kind: "audio", date: "2026-05-02" }]);
	});

	it("refuses another type", async () => {
		const w = await world();
		expect((await (await editor(w)).call("GET", "tri-tue/pin-options?type=statue")).status).toBe(400);
	});
});

describe("scheduled posts count as showing once their time has come (the same rule as the public reader)", () => {
	const schedule = (w: ContentWorld, id: string, at: string) => w.raw.prepare("UPDATE post SET status = 'scheduled', publish_at = ? WHERE id = ?").run(at, id);

	it("counts, offers and stops warning about a scheduled post that is due, and not one that is not due yet", async () => {
		const w = await world();
		post(w, "due", "Pháp âm hẹn giờ đã tới", "phap-am", { extra: { audioUrl: "https://example.test/d.mp3" } });
		post(w, "later", "Pháp âm hẹn giờ chưa tới", "phap-am", { extra: { audioUrl: "https://example.test/l.mp3" } });
		schedule(w, "due", "2020-01-01T00:00:00.000Z");
		schedule(w, "later", "2999-01-01T00:00:00.000Z");
		const ed = await editor(w);
		const before = await ed.call("GET", "tri-tue");
		expect(before.data.counts.audio).toBe(3); // audio-1, audio-2 and the due one
		const found = await ed.call("GET", `tri-tue/pin-options?type=post&q=${encodeURIComponent("hen gio")}`);
		expect(found.data.items.map((item: Raw) => item.id)).toEqual(["due"]);
		// pinned in the audio block: the due one gives no warning, the one not due yet does
		const saved = await ed.call("PUT", "tri-tue/audio", { value: { ...KIND, pins: [{ type: "post", id: "due" }, { type: "post", id: "later" }] }, publish: true });
		expect(saved.status, JSON.stringify(saved.json)).toBe(200);
		const warnings = (await ed.call("GET", "tri-tue")).data.warnings as { block: string; message: string }[];
		expect(warnings.filter((item) => item.block === "audio").map((item) => item.message).join(" ")).toContain("hẹn giờ chưa tới");
		expect(warnings.filter((item) => item.block === "audio").map((item) => item.message).join(" ")).not.toContain("đã tới");
	});
});

describe("the preview code of the page", () => {
	const SECRET = "p".repeat(40);
	const ADMIN_SECRET = "j".repeat(40);
	const worldWithKey = async (env: Record<string, string> = {}) => {
		const w = await world();
		Object.assign(w.deps.env, { PREVIEW_SECRET: SECRET }, env);
		return w;
	};

	it("is signed with PREVIEW_SECRET for the whole page, checks with verifyPreview, and gives the absolute address to open", async () => {
		const w = await worldWithKey();
		const got = await (await editor(w)).call("POST", "tri-tue/preview-token");
		expect(got.status, JSON.stringify(got.json)).toBe(200);
		const { token, expiresAt, path } = got.data as { token: string; expiresAt: string; path: string };
		expect(path).toBe(`https://v3.tunglamhoaphuc.com/tri-tue-phat-phap?xem-thu=${encodeURIComponent(token)}`);
		expect(new URL(path).origin).toBe("https://v3.tunglamhoaphuc.com");
		const claims = await verifyPreview(token, "tri-tue", "trang", SECRET, new Date());
		expect(claims).toMatchObject({ kind: "tri-tue", id: "trang", version: 0 });
		expect(new Date(expiresAt).getTime()).toBe(claims!.expires);
		expect(claims!.expires - Date.now()).toBeGreaterThan(PREVIEW_TTL_MS - 5000);
		// Not a code for a post, not under another secret (the admin's own token key included), and it runs out.
		expect(await verifyPreview(token, "posts", "trang", SECRET, new Date())).toBeNull();
		expect(await verifyPreview(token, "tri-tue", "trang", ADMIN_SECRET, new Date())).toBeNull();
		expect(await verifyPreview(token, "tri-tue", "trang", "k".repeat(40), new Date())).toBeNull();
		expect(await verifyPreview(token, "tri-tue", "trang", SECRET, new Date(Date.now() + PREVIEW_TTL_MS + 1000))).toBeNull();
		expect(await verifyPreview(`${token}x`, "tri-tue", "trang", SECRET, new Date())).toBeNull();
	});

	it("takes the origin from PUBLIC_PREVIEW_ORIGIN, and is closed on an origin that is not a plain https host", async () => {
		const w = await worldWithKey({ PUBLIC_PREVIEW_ORIGIN: "https://xem-thu.tunglamhoaphuc.com/" });
		const ok = await (await editor(w)).call("POST", "tri-tue/preview-token");
		expect(ok.status, JSON.stringify(ok.json)).toBe(200);
		expect(new URL(ok.data.path).origin).toBe("https://xem-thu.tunglamhoaphuc.com");
		for (const bad of ["http://v3.tunglamhoaphuc.com", "https://user:pw@v3.tunglamhoaphuc.com", "https://v3.tunglamhoaphuc.com/duong-dan", "https://localhost", "javascript:alert(1)", "https://bad host.test"]) {
			w.deps.env.PUBLIC_PREVIEW_ORIGIN = bad;
			const refused = await (await editor(w)).call("POST", "tri-tue/preview-token");
			expect(refused.status, bad).toBe(503);
			expect(refused.error.message).toContain("PUBLIC_PREVIEW_ORIGIN");
		}
	});

	it("is closed without PREVIEW_SECRET (503), and never falls back to ADMIN_JWT_SECRET", async () => {
		const w = await world();
		const refused = await (await editor(w)).call("POST", "tri-tue/preview-token");
		expect(refused.status).toBe(503);
		expect(refused.error.message).toBe("Xem thử chưa được bật: thiếu PREVIEW_SECRET.");
		expect(JSON.stringify(refused.json)).not.toContain("token");
	});

	it("needs the update right: an author and a viewer role are refused", async () => {
		const w = await worldWithKey();
		expect((await (await w.as("author@example.test")).call("POST", "tri-tue/preview-token")).status).toBe(403);
		expect((await (await w.as("viewer@example.test")).call("POST", "tri-tue/preview-token")).status).toBe(403);
	});
});
