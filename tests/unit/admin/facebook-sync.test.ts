// RV-20.8 through the API: only #web, drafts only, no double, a run cut off, a refused token, the sealed token, the switch, the rights.
import { afterEach, describe, expect, it, vi } from "vitest";
import { runFacebookJob } from "../../../src/admin/facebook/job";
import { MAX_DRAFTS, runSync } from "../../../src/admin/facebook/sync";
import type { PostRow } from "../../../src/admin/facebook/service";
import type { AuthContext, Authed } from "../../../src/admin/auth/service";
import { exportStream } from "../../../src/admin/ops/backup";
import { loadPermissions } from "../../../src/admin/rbac/check";
import { contentWorld, type ContentWorld } from "../helpers/contentWorld";
import { fakeFacebook, graphError, PAGE, TOKEN, type FakePost } from "../helpers/facebookGraph";

const POSTS: FakePost[] = [
	{ id: "3", message: "Lễ Vu Lan #web\n\nKính mời quý Phật tử về chùa.", photos: 3 },
	{ id: "2", message: "Trang mới #website", created: "2026-12-19T01:00:00+0000", photos: 1 },
	{ id: "1", message: "Khóa tu mùa đông\n#Web", created: "2026-12-18T01:00:00+0000", photos: 1 },
];

afterEach(() => vi.unstubAllGlobals());

const rows = (w: ContentWorld, sql: string, ...args: string[]) => w.raw.prepare(sql).all(...args) as Record<string, unknown>[];
const drafts = (w: ContentWorld) => rows(w, "SELECT * FROM post WHERE id <> 'post-1060' ORDER BY rowid");

async function start(posts = POSTS, configured = true) {
	const w = await contentWorld();
	const facebook = fakeFacebook(posts);
	const root = await w.as("root@example.test");
	if (configured) expect((await root.call("PUT", "facebook-sync/config", { version: 0, pageId: PAGE, token: TOKEN, enabled: true })).status).toBe(200);
	const run = (client = root) => client.call("POST", "facebook-sync/run", { start: true });
	const list = async (filter = "") => (await root.call("GET", `facebook-sync/posts?filter=${filter}`)).data as PostRow[];
	const state = async () => (await root.call("GET", "facebook-sync")).data;
	return { w, facebook, root, run, list, state };
}
async function actor(w: ContentWorld, id = "root"): Promise<{ ctx: AuthContext; by: Authed }> {
	const row = rows(w, "SELECT * FROM user WHERE id = ?", id)[0];
	return {
		ctx: { db: w.db, env: w.deps.env, now: () => new Date(), ip: "", userAgent: "" },
		by: { user: { id, email: String(row.email), name: String(row.name), roleId: String(row.role_id), roleName: "", mustChangePassword: false }, session: { id: "", mfaPassed: true, createdAt: "" }, permissions: await loadPermissions(w.db, String(row.role_id)) },
	};
}

describe("before there is a token", () => {
	it("is off, says so, and asks Facebook nothing, by hand or by the clock", async () => {
		const { w, facebook, root, run, state } = await start(POSTS, false);
		expect((await state()).config).toEqual({ version: 0, enabled: false, auto: false, pageId: "", tokenAt: "", tokenSet: false, ready: false });
		const refused = await run();
		expect([refused.status, refused.error.code]).toEqual([409, "no_token"]);
		expect(refused.error.message).toContain("Chưa có mã truy cập");
		expect((await root.call("PUT", "facebook-sync/config", { version: 0, enabled: true })).error.code).toBe("no_token");
		expect((await root.call("PUT", "facebook-sync/config", { version: 0, auto: true })).status).toBe(200);
		expect(await runFacebookJob({ ...w.deps.env }, new Date())).toBeNull();
		expect(facebook.asked).toEqual([]);
	});
});

describe("a run", () => {
	it("makes drafts of the #web posts only, with their photos in the library", async () => {
		const { w, run, list, state } = await start();
		const before = rows(w, "SELECT * FROM post WHERE id = 'post-1060'")[0];
		const result = await run();
		expect(result.data, JSON.stringify(result.json)).toMatchObject({ status: "ok", scanned: 3, found: 2, created: 2, existing: 0, failed: 0 });
		const [one, three, ...more] = drafts(w);
		expect(more).toEqual([]);
		expect(one).toMatchObject({ title: "Khóa tu mùa đông", status: "draft", section: "dong-chay-hoang-phap", category_id: null, album_id: null, published_date: "2026-12-18", created_by: "root" });
		expect(three).toMatchObject({ title: "Lễ Vu Lan", status: "draft", content_html: "<p>Kính mời quý Phật tử về chùa.</p>", published_date: "2026-12-21", gallery_count: 3, publish_at: null });
		const album = rows(w, "SELECT ai.media_id, m.width, m.photo_month, m.uploaded_by FROM album_item ai JOIN media m ON m.id = ai.media_id WHERE ai.album_id = ? ORDER BY ai.position", String(three.album_id));
		expect(album).toHaveLength(3);
		expect(album[0]).toMatchObject({ media_id: three.thumbnail_media_id, width: 1200, photo_month: "2026-12", uploaded_by: "root" });
		expect(w.files.size).toBe(4);
		expect(rows(w, "SELECT * FROM audit_log WHERE action = 'post.facebook_import'")).toHaveLength(2);
		expect(rows(w, "SELECT * FROM post WHERE id = 'post-1060'")[0]).toEqual(before);
		expect((await list()).map((row) => [row.id, row.status, row.imageCount, row.post?.id])).toEqual([[`${PAGE}_3`, "draft", 3, three.id], [`${PAGE}_1`, "draft", 1, one.id]]);
		// the browser is given the photos to make WebP
		expect((await state()).pictures).toHaveLength(4);
	});

	it("makes nothing the second time, not even when a draft was changed, put in the trash or removed", async () => {
		const { w, run, list } = await start();
		await run();
		const files = w.files.size;
		expect((await run()).data).toMatchObject({ status: "ok", created: 0, existing: 2 });
		const [one, three] = drafts(w).map((post) => String(post.id));
		w.raw.prepare("UPDATE post SET deleted_at = '2026-12-25' WHERE id = ?").run(one);
		w.raw.exec("PRAGMA foreign_keys = OFF");
		w.raw.prepare("DELETE FROM post WHERE id = ?").run(three);
		expect((await run()).data).toMatchObject({ created: 0, existing: 2 });
		expect(drafts(w)).toHaveLength(1);
		expect(w.files.size).toBe(files);
		expect((await list()).every((row) => row.post?.gone)).toBe(true);
	});

	it("reads page after page, and leaves what is too many for one run to the next", async () => {
		const many = Array.from({ length: 60 }, (_, n) => ({ id: String(1000 - n), message: n % 8 ? "Bài thường" : `Bài số ${n} #web`, created: new Date(Date.UTC(2026, 11, 20) - n * 3600_000).toISOString().replace(".000Z", "+0000") }));
		const { w, facebook, run } = await start(many);
		const first = (await run()).data;
		expect(facebook.asked.map((call) => new URL(call.url).searchParams.get("after"))).toEqual([null, "25", "50"]);
		expect(first).toMatchObject({ status: "ok", scanned: 60, found: 8, created: MAX_DRAFTS });
		expect(first.message).toContain("Còn 3 bài");
		expect((await run()).data).toMatchObject({ created: 3, existing: 5, message: "" });
		expect(new Set(drafts(w).map((post) => post.title)).size).toBe(8);
	});

	it("goes on after a run that was cut off, without a second draft", async () => {
		const { w, facebook, run } = await start();
		const { ctx, by } = await actor(w);
		let release = () => {};
		const held = new Promise<void>((resolve) => (release = resolve));
		let holding = true;
		// Cut off while the photos of the second draft come in.
		facebook.before = (url) => (holding && url.pathname.includes("/3_") ? held : undefined);
		const slow = runSync(ctx, by, w.deps.media, "manual");
		await vi.waitFor(() => expect(facebook.asked.some((call) => call.url.includes("/3_"))).toBe(true));
		holding = false;
		expect((await run()).error.code).toBe("already_running");
		w.raw.exec("UPDATE facebook_run SET expires_at = '2020-01-01T00:00:00.000Z' WHERE status = 'running'");
		expect((await run()).data).toMatchObject({ status: "ok", created: 1, existing: 1 });
		release();
		expect(await slow).toMatchObject({ status: "error", message: expect.stringContaining("bị ngắt giữa chừng") });
		expect(drafts(w)).toHaveLength(2);
	});

	it("finishes the gallery of a draft a run left without one, but not of a draft somebody has worked on", async () => {
		const { w, run } = await start([POSTS[0], { ...POSTS[0], id: "4", message: "Bài khác #web" }]);
		await run();
		const [a, b] = drafts(w).map((post) => String(post.id));
		w.raw.exec("UPDATE facebook_post SET gallery_pending = 1; UPDATE post SET album_id = NULL, gallery_count = 0, version = 1 WHERE id <> 'post-1060'; DELETE FROM revision WHERE entity_type = 'post' AND version = 2");
		w.raw.prepare("UPDATE post SET version = 5 WHERE id = ?").run(b);
		await run();
		expect(drafts(w).map((post) => [post.id, post.gallery_count])).toEqual([[a, 3], [b, 0]]);
		expect(rows(w, "SELECT 1 FROM facebook_post WHERE gallery_pending = 1")).toEqual([]);
	});

	it("keeps the photos waiting when the person of the next run may not touch galleries", async () => {
		const { w, run } = await start([POSTS[0]]);
		await run();
		w.raw.exec("UPDATE facebook_post SET gallery_pending = 1; UPDATE post SET album_id = NULL, gallery_count = 0, version = 1 WHERE id <> 'post-1060'; DELETE FROM revision WHERE entity_type = 'post' AND version = 2");
		const { ctx, by } = await actor(w);
		const permissions = new Map(by.permissions as Map<string, unknown>);
		permissions.delete("postGallery.update");
		await runSync(ctx, { ...by, permissions } as Authed, w.deps.media, "manual");
		expect(rows(w, "SELECT 1 FROM facebook_post WHERE gallery_pending = 1")).toHaveLength(1);
		await run();
		expect(drafts(w)[0].gallery_count).toBe(3);
	});

	it("loses the whole batch, the draft included, when the post got its row at the last moment", async () => {
		const { w, facebook, run } = await start([POSTS[2]]);
		facebook.before = (url) => {
			if (url.host.endsWith("fbcdn.net")) w.raw.exec(`INSERT OR IGNORE INTO facebook_post (fb_id, status, created_at, updated_at) VALUES ('${PAGE}_1', 'draft', '', '')`);
		};
		expect((await run()).data).toMatchObject({ created: 0, existing: 1, failed: 0 });
		expect(drafts(w)).toHaveLength(0);
	});

	it("only notes a post an article links to already", async () => {
		const { w, run, list } = await start([POSTS[2]]);
		w.raw.prepare("UPDATE post SET content_html = ? WHERE id = 'post-1060'").run(`<a href="https://www.facebook.com/${PAGE}/posts/1">Fanpage</a>`);
		expect((await run()).data).toMatchObject({ created: 0, existing: 1 });
		expect((await list())[0]).toMatchObject({ status: "existing", post: { id: "post-1060" } });
	});

	it("keeps the draft when a photo cannot be had, and says so; uses the library's own copy when it has the file", async () => {
		const { w, facebook, run, list, state } = await start([POSTS[0]]);
		facebook.before = (url) => (url.pathname.includes("/3_1") ? new Response("", { status: 403 }) : undefined);
		expect((await run()).data).toMatchObject({ status: "partial", created: 1, message: expect.stringContaining("1 bản nháp thiếu ảnh") });
		expect(drafts(w)[0]).toMatchObject({ gallery_count: 2 });
		expect((await list("error"))[0].imageError).toContain("Thiếu 1 ảnh");
		facebook.before = null;
		// One of the two photos kept is a person's own upload; the other was left by a run that was cut off.
		w.raw.exec("DELETE FROM facebook_post; UPDATE media SET original_filename = 'anh-cua-toi.jpg' WHERE id = (SELECT MAX(id) FROM media WHERE original_filename LIKE 'le-vu-lan%')");
		expect((await run()).data).toMatchObject({ created: 1 });
		expect(drafts(w)[1].thumbnail_media_id).toBe(drafts(w)[0].thumbnail_media_id);
		// The new one and the one left behind are this sync's to compress, never the person's.
		expect((await state()).pictures).toHaveLength(2);
	});

	it("tries a post that failed again, and never keeps a new one waiting for it", async () => {
		const { w, facebook, run, list } = await start(Array.from({ length: MAX_DRAFTS }, (_, n) => ({ id: `1${n}`, message: `Hỏng ${n} #web`, created: "2026-12-01T00:00:00+0000" })));
		w.raw.exec("CREATE TRIGGER no_draft BEFORE INSERT ON post WHEN NEW.title LIKE 'Hỏng%' BEGIN SELECT RAISE(ABORT, 'disk full at D1_SECRET'); END");
		const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
		expect((await run()).data).toMatchObject({ status: "partial", created: 0, failed: MAX_DRAFTS });
		facebook.posts.unshift({ id: "99", message: "Bài mới #web" });
		expect((await run()).data).toMatchObject({ created: 1 });
		quiet.mockRestore();
		expect((await list("error"))[0].error).not.toContain("SECRET");
		w.raw.exec("DROP TRIGGER no_draft");
		expect((await run()).data).toMatchObject({ status: "ok", created: MAX_DRAFTS, failed: 0 });
	});
});

describe("Facebook refuses the token", () => {
	it("ends the run, warns until it is mended, keeps the settings, and the clock asks no more", async () => {
		const { w, facebook, root, run, state } = await start();
		await root.call("PUT", "facebook-sync/config", { version: 1, auto: true });
		await run();
		facebook.before = () => graphError(190, 463);
		const asked = facebook.asked.length;
		expect((await run()).data).toMatchObject({ status: "error", message: expect.stringContaining("hết hạn hoặc bị thu hồi (mã lỗi 190/463)") });
		expect(facebook.asked).toHaveLength(asked + 1);
		expect(await state()).toMatchObject({ running: false, alert: { message: expect.stringContaining("Mã truy cập Trang đã hết hạn") }, config: { enabled: true, auto: true, pageId: PAGE, tokenSet: true } });
		expect(drafts(w)).toHaveLength(2);
		expect(await runFacebookJob({ ...w.deps.env }, new Date())).toBeNull();
		expect(facebook.asked).toHaveLength(asked + 1);
		// a new token takes the warning away and the clock works again
		await new Promise((resolve) => setTimeout(resolve, 5));
		facebook.before = null;
		await root.call("PUT", "facebook-sync/config", { version: 2, token: `${TOKEN}New` });
		expect((await state()).alert).toBeNull();
		expect(await runFacebookJob({ ...w.deps.env }, new Date())).toMatchObject({ status: "ok", existing: 2 });
	});

	it("warns of a lost permission on a later page too, and a run that goes well ends the warning", async () => {
		const { facebook, run, state } = await start([...Array.from({ length: 30 }, (_, n) => ({ id: `5${n}`, message: "Bài thường" }))]);
		facebook.before = (url) => (url.searchParams.get("after") ? graphError(10) : undefined);
		expect((await run()).data.status).toBe("error");
		expect((await state()).alert.message).toContain("không còn quyền đọc bài");
		facebook.before = null;
		await run();
		expect((await state()).alert).toBeNull();
	});

	it("does what it can when a later page falters", async () => {
		const { facebook, run } = await start([POSTS[0], ...Array.from({ length: 30 }, (_, n) => ({ id: `5${n}`, message: "Bài thường" }))]);
		facebook.before = (url) => (url.searchParams.get("after") ? graphError(4) : undefined);
		expect((await run()).data).toMatchObject({ status: "partial", created: 1, message: expect.stringContaining("tạm giới hạn") });
	});

	it("asks for the token again when the server's key was changed", async () => {
		const { w, facebook, run, state } = await start();
		w.deps.env.ADMIN_ENC_KEY = Buffer.alloc(32, 9).toString("base64");
		expect((await run()).data).toMatchObject({ status: "error", message: expect.stringContaining("dán lại mã") });
		expect((await state()).alert).not.toBeNull();
		expect(facebook.asked).toEqual([]);
	});
});

describe("the token", () => {
	it("is sealed in the database and nowhere else: not in an answer, the log, a run or a backup", async () => {
		const { w, facebook, root, run } = await start();
		const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
		await run();
		facebook.before = () => {
			throw new TypeError(`fetch failed for ${TOKEN}`);
		};
		await run();
		const logged = JSON.stringify(quiet.mock.calls);
		quiet.mockRestore();
		const stored = String(rows(w, "SELECT value FROM setting WHERE key = 'facebook.sync'")[0].value);
		const sealed = JSON.parse(stored).tokenEnc as string;
		expect(sealed.length).toBeGreaterThan(20);
		expect(stored).not.toContain(TOKEN);
		const answers = [await root.call("GET", "facebook-sync"), await root.call("GET", "facebook-sync/posts"), await root.call("PUT", "facebook-sync/config", { version: 1, token: TOKEN }), await root.call("PUT", "facebook-sync/config", { version: 2, token: "ngắn quá" }), await root.call("GET", "audit?pageSize=100")];
		const backup = await new Response(exportStream(w.db, new Date()).pipeThrough(new DecompressionStream("gzip") as never)).text();
		expect(backup).toContain("facebook.sync");
		const seen = [logged, JSON.stringify(answers), JSON.stringify(rows(w, "SELECT * FROM audit_log")), JSON.stringify(rows(w, "SELECT * FROM facebook_run")), backup];
		for (const text of seen) {
			expect(text).not.toContain(TOKEN);
			expect(text).not.toContain(sealed);
			expect(text).not.toContain("tokenEnc");
		}
		expect(facebook.asked.every((call) => !call.url.includes(TOKEN))).toBe(true);
	});

	it("does not go over to another Page, and a stale or wrong form is refused", async () => {
		const { root, state } = await start();
		const put = (body: object) => root.call("PUT", "facebook-sync/config", body);
		expect(Object.keys((await put({ version: 1, pageId: "200000000000002" })).error.fields)).toEqual(["token"]);
		expect(Object.keys((await put({ version: 1, pageId: "ten-trang" })).error.fields)).toEqual(["pageId"]);
		expect((await put({ version: 0, auto: true })).status).toBe(409);
		expect((await put({ version: 1, pageId: "200000000000002", token: `${TOKEN}Two` })).status).toBe(200);
		expect((await state()).config).toMatchObject({ pageId: "200000000000002", enabled: true });
	});
});

describe("the switch, the clock and the rights", () => {
	it("off is off, also between two posts of a run", async () => {
		const { w, facebook, root, run } = await start();
		let off = false;
		facebook.before = async (url) => {
			if (off || !url.pathname.includes("/3_")) return;
			off = true;
			await root.call("PUT", "facebook-sync/config", { version: 1, enabled: false });
		};
		expect((await run()).data).toMatchObject({ status: "stopped", created: 1 });
		expect(drafts(w)).toHaveLength(1);
		const refused = await run();
		expect([refused.status, refused.error.code]).toEqual([409, "sync_off"]);
	});

	it("the clock works only once it is switched on, in the name of the person who did, and says once that the account is locked", async () => {
		const { w } = await start();
		const env = { ...w.deps.env, MEDIA: { put: async () => {}, delete: async () => {} } };
		expect(await runFacebookJob(env, new Date())).toBeNull();
		const editor = await w.as("editor@example.test");
		expect((await editor.call("PUT", "facebook-sync/config", { version: 1, auto: true })).status).toBe(200);
		expect(await runFacebookJob(env, new Date())).toMatchObject({ status: "ok", created: 2 });
		expect(drafts(w)[0]).toMatchObject({ status: "draft", created_by: "editor" });
		w.raw.exec("UPDATE user SET locked_at = '2026-12-25' WHERE id = 'editor'");
		await runFacebookJob(env, new Date());
		await runFacebookJob(env, new Date());
		expect(rows(w, "SELECT 1 FROM facebook_run WHERE message LIKE '%bị khóa%'")).toHaveLength(1);
	});

	it("an Author looks only; a role without the module sees nothing", async () => {
		const { w } = await start();
		const author = await w.as("author@example.test");
		expect((await author.call("GET", "facebook-sync")).status).toBe(200);
		expect((await author.call("POST", "facebook-sync/run", { start: true })).status).toBe(403);
		expect((await author.call("PUT", "facebook-sync/config", { version: 1, auto: true })).status).toBe(403);
		const viewer = await w.as("viewer@example.test");
		expect((await viewer.call("GET", "facebook-sync")).status).toBe(403);
	});

	it("answers 'not ready' in words when the tables are not there", async () => {
		const { w, root, run } = await start();
		w.raw.exec("DROP TABLE facebook_post; DROP TABLE facebook_run");
		for (const answer of [await root.call("GET", "facebook-sync"), await root.call("GET", "facebook-sync/posts"), await run()]) expect([answer.status, answer.error.code]).toEqual([503, "not_ready"]);
		await root.call("PUT", "facebook-sync/config", { version: 1, auto: true });
		expect(await runFacebookJob({ ...w.deps.env }, new Date())).toBeNull();
	});
});
