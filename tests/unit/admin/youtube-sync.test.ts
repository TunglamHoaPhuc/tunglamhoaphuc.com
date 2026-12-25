// RV-20 through the API: drafts only, no double, the switch, the errors in words, and the suggestions a person picks.
import { afterEach, describe, expect, it, vi } from "vitest";
import { runYoutubeJob } from "../../../src/admin/youtube/job";
import { runSync } from "../../../src/admin/youtube/sync";
import { can, loadPermissions } from "../../../src/admin/rbac/check";
import type { AuthContext, Authed } from "../../../src/admin/auth/service";
import type { VideoRow } from "../../../src/admin/youtube/service";
import { contentWorld, type ContentWorld } from "../helpers/contentWorld";
import { fakeYoutube, type FakeVideo } from "../helpers/youtubeFeed";

const NEW = "newnewnew-1";
const OLD = "oldoldold_2";
const SHORT = "shortshort3";
const TWO = "twotwotwo-4";
const VIDEOS: FakeVideo[] = [
	{ id: NEW, title: "Kinh Pháp Cú (Phần 04) #phatphap", description: "Lời mở đầu.\n\nNội dung <b>chính</b>.\n\n#kinhphapcu #chanhniem", published: "2026-12-20T18:30:00+00:00" },
	{ id: OLD, title: "Đã có bài", published: "2026-12-18T01:00:00+00:00" },
	{ id: SHORT, title: "Video ngắn", short: true, published: "2026-12-19T01:00:00+00:00" },
];
const PLAYLIST = "PLabcdefghij_-1234";

afterEach(() => vi.unstubAllGlobals());

const rows = (w: ContentWorld, sql: string, ...args: string[]) => w.raw.prepare(sql).all(...args) as Record<string, unknown>[];
const posts = (w: ContentWorld) => rows(w, "SELECT * FROM post WHERE id <> 'post-1060' AND id <> 'post-old' ORDER BY rowid");

async function start(videos = VIDEOS) {
	const w = await contentWorld();
	w.raw
		.prepare("INSERT INTO post (id, slug, title, section, category_id, published_date, status, content_html) VALUES ('post-old', 'cu', 'Bài cũ', 'tri-tue-phat-phap', 'post:tri-tue-phat-phap:video', '2026-12-18', 'published', ?)")
		.run(`<iframe src="https://www.youtube.com/embed/${OLD}"></iframe>`);
	const youtube = fakeYoutube({ videos });
	const root = await w.as("root@example.test");
	const run = (client = root) => client.call("POST", "youtube-sync/run", { start: true });
	const list = async (filter = "") => (await root.call("GET", `youtube-sync/videos?filter=${filter}`)).data as VideoRow[];
	return { w, youtube, root, run, list };
}
async function actor(w: ContentWorld, id = "root"): Promise<{ ctx: AuthContext; by: Authed }> {
	const row = rows(w, "SELECT * FROM user WHERE id = ?", id)[0];
	return {
		ctx: { db: w.db, env: w.deps.env, now: () => new Date(), ip: "", userAgent: "" },
		by: { user: { id, email: String(row.email), name: String(row.name), roleId: String(row.role_id), roleName: "", mustChangePassword: false }, session: { id: "", mfaPassed: true, createdAt: "" }, permissions: await loadPermissions(w.db, String(row.role_id)) },
	};
}
const topicTables = (w: ContentWorld) => {
	if (rows(w, "SELECT name FROM sqlite_master WHERE name = 'topic'").length) return;
	w.raw.exec("CREATE TABLE topic (id TEXT PRIMARY KEY, slug TEXT, title TEXT, keywords TEXT DEFAULT '[]', position INTEGER DEFAULT 0, status TEXT DEFAULT 'draft', deleted_at TEXT); CREATE TABLE topic_item (topic_id TEXT, entity_type TEXT, entity_id TEXT, position INTEGER DEFAULT 0, PRIMARY KEY (topic_id, entity_type, entity_id))");
};

describe("a run", () => {
	it("makes one draft of the new video, notes the one an older post holds, leaves the Short out", async () => {
		const { w, run, list } = await start();
		const before = rows(w, "SELECT * FROM post WHERE id = 'post-old'")[0];
		const result = await run();
		expect(result.status, JSON.stringify(result.json)).toBe(200);
		expect(result.data).toMatchObject({ status: "ok", found: 3, created: 1, existing: 1, skipped: 1, failed: 0 });

		const [post, ...more] = posts(w);
		expect(more).toEqual([]);
		expect(post).toMatchObject({
			title: "Kinh Pháp Cú (Phần 04)",
			section: "tri-tue-phat-phap",
			category_id: "post:tri-tue-phat-phap:video",
			status: "draft",
			version: 1,
			created_by: "root",
			summary: "Lời mở đầu.",
			// 20/12 18:30 UTC is the 21st in Vietnam.
			published_date: "2026-12-21",
			author: "",
		});
		expect(JSON.parse(String(post.extra))).toEqual({ youtubeId: NEW });
		expect(post.content_html).toBe("<p>Lời mở đầu.</p>\n<p>Nội dung &lt;b&gt;chính&lt;/b&gt;.</p>");
		expect(String(post.search_text)).toContain("kinh phap cu");
		expect(post.publish_at).toBeNull();

		// through the content service: a revision, its log line, the cover in the library and its use
		expect(rows(w, "SELECT * FROM revision WHERE entity_id = ?", String(post.id))).toHaveLength(1);
		expect(rows(w, "SELECT * FROM audit_log WHERE action = 'post.youtube_import'")).toHaveLength(1);
		expect(rows(w, "SELECT * FROM audit_log WHERE action = 'youtube.sync'")).toHaveLength(1);
		const cover = rows(w, "SELECT * FROM media WHERE id = ?", String(post.thumbnail_media_id))[0];
		expect(cover).toMatchObject({ width: 480, height: 360, uploaded_by: "root", alt: "Kinh Pháp Cú (Phần 04)", photo_month: "2026-12" });
		expect(w.files.has(String(cover.r2_key))).toBe(true);
		expect(rows(w, "SELECT * FROM media_usage WHERE media_id = ?", String(cover.id)).length).toBeGreaterThan(0);

		expect(rows(w, "SELECT * FROM post WHERE id = 'post-old'")[0]).toEqual(before);
		const seen = Object.fromEntries((await list()).map((video) => [video.id, [video.status, video.post?.id]]));
		expect(seen).toEqual({ [NEW]: ["draft", post.id], [OLD]: ["existing", "post-old"], [SHORT]: ["short", undefined] });
	});

	it("makes nothing the second time, not even when the draft was changed, put in the trash or removed", async () => {
		const { w, run } = await start();
		await run();
		const id = String(posts(w)[0].id);
		expect((await run()).data).toMatchObject({ created: 0, existing: 2 });
		w.raw.prepare("UPDATE post SET title = 'Đã sửa', extra = '{}', deleted_at = '2026-12-25' WHERE id = ?").run(id);
		expect((await run()).data).toMatchObject({ created: 0 });
		w.raw.exec("PRAGMA foreign_keys = OFF");
		w.raw.prepare("DELETE FROM post WHERE id = ?").run(id);
		expect((await run()).data).toMatchObject({ created: 0 });
		expect(posts(w)).toHaveLength(0);
	});

	it("lets one run work at a time", async () => {
		const { w, youtube, run } = await start();
		let release = () => {};
		const held = new Promise<void>((resolve) => (release = resolve));
		youtube.before = () => held;
		const first = run();
		await vi.waitFor(() => expect(youtube.asked).toHaveLength(1));
		const second = await run();
		expect([second.status, second.error.code]).toEqual([409, "already_running"]);
		release();
		expect((await first).data.created).toBe(1);
		expect(posts(w)).toHaveLength(1);
	});

	it("makes one draft even when two runs overlap because the first lost its lock while it worked", async () => {
		const { w, youtube } = await start([VIDEOS[0]]);
		const { ctx, by } = await actor(w);
		let release = () => {};
		const held = new Promise<void>((resolve) => (release = resolve));
		let holding = true;
		youtube.before = (url) => (holding && url.host === "i.ytimg.com" ? held : undefined);
		const slow = runSync(ctx, by, w.deps.media, "manual");
		await vi.waitFor(() => expect(youtube.asked.some((url) => url.includes("ytimg"))).toBe(true));
		holding = false;
		w.raw.exec("UPDATE youtube_run SET expires_at = '2020-01-01T00:00:00.000Z' WHERE status = 'running'");
		expect(await runSync(ctx, by, w.deps.media, "manual")).toMatchObject({ created: 1 });
		release();
		expect(await slow).toMatchObject({ created: 0, status: "error" });
		expect(posts(w)).toHaveLength(1);
		expect(rows(w, "SELECT status FROM youtube_run ORDER BY rowid").map((row) => row.status)).toEqual(["error", "ok"]);
	});

	it("loses the whole batch, the post included, when the video got its row at the last moment", async () => {
		const { w, youtube } = await start([VIDEOS[0]]);
		const { ctx, by } = await actor(w);
		youtube.before = (url) => {
			if (url.host === "i.ytimg.com") w.raw.exec(`INSERT OR IGNORE INTO youtube_video (video_id, status, created_at, updated_at) VALUES ('${NEW}', 'draft', '', '')`);
		};
		expect(await runSync(ctx, by, w.deps.media, "manual")).toMatchObject({ created: 0, existing: 1, failed: 0 });
		expect(posts(w)).toHaveLength(0);
		expect(rows(w, "SELECT * FROM audit_log WHERE action = 'post.youtube_import'")).toHaveLength(0);
	});

	it("keeps the draft when the cover cannot be had, and says so", async () => {
		const { w, youtube, run, list } = await start([VIDEOS[0]]);
		youtube.before = (url) => (url.host === "i.ytimg.com" ? new Response("", { status: 404 }) : undefined);
		expect((await run()).data).toMatchObject({ status: "ok", created: 1 });
		expect(posts(w)[0]).toMatchObject({ status: "draft", thumbnail_media_id: null });
		expect((await list("error"))[0].coverError).toMatch(/không có ảnh bìa/);
	});

	it("uses the library's own copy when it has that very cover already", async () => {
		const { w, run } = await start([VIDEOS[0]]);
		await run();
		const cover = posts(w)[0].thumbnail_media_id;
		w.raw.exec("DELETE FROM youtube_video");
		w.raw.prepare("UPDATE post SET extra = '{}' WHERE id = ?").run(String(posts(w)[0].id));
		expect((await run()).data.created).toBe(1);
		expect(posts(w)[1].thumbnail_media_id).toBe(cover);
	});

	it("takes the Shorts once the switch is on", async () => {
		const { w, root, run } = await start();
		await run();
		expect((await root.call("PUT", "youtube-sync/config", { version: 0, shorts: true })).status).toBe(200);
		expect((await run()).data).toMatchObject({ created: 1, skipped: 0 });
		expect(posts(w).map((post) => post.status)).toEqual(["draft", "draft"]);
	});

	it("tries a video that failed again, and goes on with the others", async () => {
		const { w, run, list } = await start([VIDEOS[0], { id: TWO, title: "Bài thứ hai" }]);
		w.raw.exec("CREATE TRIGGER no_two BEFORE INSERT ON post WHEN NEW.title = 'Bài thứ hai' BEGIN SELECT RAISE(ABORT, 'disk full at D1_SECRET'); END");
		const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
		const first = await run();
		quiet.mockRestore();
		expect(first.data).toMatchObject({ status: "partial", created: 1, failed: 1 });
		const [failed] = await list("error");
		expect(failed).toMatchObject({ id: TWO, status: "error" });
		expect(failed.error).toMatch(/Lượt sau sẽ thử lại/);
		expect(failed.error).not.toContain("SECRET");
		w.raw.exec("DROP TRIGGER no_two");
		expect((await run()).data).toMatchObject({ status: "ok", created: 1, failed: 0 });
		expect(await list("error")).toEqual([]);
	});
});

describe("the switch and the errors", () => {
	it("off is off: nothing is asked of YouTube, by hand or by the clock", async () => {
		const { w, youtube, root, run } = await start();
		await root.call("PUT", "youtube-sync/config", { version: 0, enabled: false, auto: true });
		const refused = await run();
		expect([refused.status, refused.error.code]).toEqual([409, "sync_off"]);
		expect(await runYoutubeJob({ ...w.deps.env }, new Date())).toBeNull();
		expect(youtube.asked).toEqual([]);
		expect(posts(w)).toEqual([]);
	});

	it("stops between two videos when it is switched off while it works", async () => {
		const { w, youtube, root, run } = await start([VIDEOS[0], { id: TWO, title: "Bài thứ hai", published: "2026-12-01T00:00:00Z" }]);
		let off = false;
		youtube.before = async (url) => {
			if (off || !url.href.includes(NEW)) return;
			off = true;
			await root.call("PUT", "youtube-sync/config", { version: 0, enabled: false });
		};
		expect((await run()).data).toMatchObject({ status: "stopped", created: 1 });
		expect(posts(w)).toHaveLength(1);
	});

	it("says in words that YouTube cannot be reached, and works again after", async () => {
		const { youtube, root, run } = await start();
		youtube.before = () => {
			throw new TypeError("fetch failed");
		};
		expect((await run()).data).toMatchObject({ status: "error", message: "Không kết nối được YouTube. Hãy kiểm tra mạng rồi thử lại." });
		const state = (await root.call("GET", "youtube-sync")).data;
		expect(state).toMatchObject({ running: false });
		expect(state.runs[0]).toMatchObject({ status: "error", message: expect.stringContaining("Không kết nối được YouTube") });
		youtube.before = null;
		expect((await run()).data.status).toBe("ok");
	});

	it("shows a run that died as an error, not as running", async () => {
		const { w, root } = await start();
		w.raw.exec("INSERT INTO youtube_run (id, mode, status, started_at, expires_at) VALUES ('dead', 'manual', 'running', '2026-12-01T00:00:00.000Z', '2026-12-01T00:05:00.000Z')");
		const state = (await root.call("GET", "youtube-sync")).data;
		expect(state.running).toBe(false);
		expect(state.runs[0]).toMatchObject({ status: "error", message: expect.stringContaining("bị ngắt giữa chừng") });
	});

	it("answers 'not ready' in words when the tables are not there", async () => {
		const { w, root, run } = await start();
		w.raw.exec("DROP TABLE youtube_video; DROP TABLE youtube_run");
		for (const answer of [await root.call("GET", "youtube-sync"), await root.call("GET", "youtube-sync/videos"), await run()]) expect([answer.status, answer.error.code]).toEqual([503, "not_ready"]);
		expect(await runYoutubeJob({ ...w.deps.env }, new Date())).toBeNull();
	});
});

describe("the settings", () => {
	it("start with the hourly run and the Shorts off", async () => {
		const { root } = await start();
		expect((await root.call("GET", "youtube-sync")).data.config).toMatchObject({ enabled: true, auto: false, shorts: false, channelId: "UCFLExu5JEuCT0k5AVEK_L2A", playlists: [] });
	});

	it("refuse a stale version and wrong ids, and log what changed", async () => {
		const { w, root } = await start();
		const put = (body: object) => root.call("PUT", "youtube-sync/config", body);
		expect((await put({ version: 0, playlists: [`https://www.youtube.com/playlist?list=${PLAYLIST}`, PLAYLIST, ""] })).data).toMatchObject({ version: 1, playlists: [PLAYLIST] });
		expect((await put({ version: 0, shorts: true })).status).toBe(409);
		const wrong = await put({ version: 1, channelId: "https://evil.test/", playlists: ["xx"] });
		expect(wrong.status).toBe(400);
		expect(Object.keys(wrong.error.fields).sort()).toEqual(["channelId", "playlists"]);
		expect(rows(w, "SELECT * FROM audit_log WHERE action = 'youtube.config'")).toHaveLength(1);
	});

	it("keep the sync still when the stored row is damaged", async () => {
		const { w, run } = await start();
		w.raw.exec("INSERT INTO setting (key, value) VALUES ('youtube.sync', 'not json')");
		expect((await run()).status).toBe(409);
	});
});

describe("the hourly job", () => {
	it("does nothing until it is switched on, then works in the name of the person who did", async () => {
		const { w, root } = await start();
		const editor = await w.as("editor@example.test");
		const env = { ...w.deps.env, MEDIA: { put: async () => {}, delete: async () => {} } };
		expect(await runYoutubeJob(env, new Date())).toBeNull();
		expect(posts(w)).toEqual([]);
		expect((await editor.call("PUT", "youtube-sync/config", { version: 0, auto: true })).status).toBe(200);
		expect(await runYoutubeJob(env, new Date())).toMatchObject({ status: "ok", created: 1 });
		expect(posts(w)[0]).toMatchObject({ status: "draft", created_by: "editor" });
		expect((await root.call("GET", "youtube-sync")).data).toMatchObject({ autoByName: "Biên tập", runs: [{ mode: "auto" }] });
	});

	it("stops with a clear word, said once, when that person's account is locked", async () => {
		const { w, youtube } = await start();
		const editor = await w.as("editor@example.test");
		await editor.call("PUT", "youtube-sync/config", { version: 0, auto: true });
		w.raw.exec("UPDATE user SET locked_at = '2026-12-25' WHERE id = 'editor'");
		await runYoutubeJob({ ...w.deps.env }, new Date());
		await runYoutubeJob({ ...w.deps.env }, new Date());
		expect(youtube.asked).toEqual([]);
		expect(rows(w, "SELECT status, message FROM youtube_run")).toEqual([{ status: "error", message: expect.stringContaining("bị khóa") }]);
	});
});

describe("who may", () => {
	it("an Author looks only; a role without the module sees nothing; the editor may run it", async () => {
		const { w } = await start();
		const author = await w.as("author@example.test");
		expect((await author.call("GET", "youtube-sync")).status).toBe(200);
		expect((await author.call("POST", "youtube-sync/run", { start: true })).status).toBe(403);
		expect((await author.call("PUT", "youtube-sync/config", { version: 0, auto: true })).status).toBe(403);
		const viewer = await w.as("viewer@example.test");
		expect((await viewer.call("GET", "youtube-sync")).status).toBe(403);
		const editor = await actor(w, "editor");
		expect(["view", "create", "update", "delete", "publish"].filter((action) => can(editor.by.permissions, "youtubeSync", action as "view"))).toEqual(["view", "create", "update"]);
	});
});

describe("suggestions (RV-20.6)", () => {
	async function withDraft(topics: boolean) {
		const all = await start([VIDEOS[0]]);
		const { w, youtube, root, run } = all;
		if (topics) {
			topicTables(w);
			w.raw.exec("INSERT INTO topic (id, slug, title, keywords, status) VALUES ('t1', 'chanh-niem', 'Chánh niệm', '[]', 'published')");
		}
		w.raw.exec("INSERT INTO series (id, slug, title, section) VALUES ('s1', 'kinh-phap-cu', 'Kinh Pháp Cú', 'tri-tue-phat-phap')");
		youtube.playlists[PLAYLIST] = { title: "Kinh Pháp Cú", videos: [VIDEOS[0]] };
		await root.call("PUT", "youtube-sync/config", { version: 0, playlists: [PLAYLIST] });
		expect((await run()).data).toMatchObject({ created: 1 });
		return all;
	}

	it("only offers: the draft carries nothing until somebody picks", async () => {
		const { w, list } = await withDraft(true);
		const [video] = await list("waiting");
		expect(video.suggestions).toEqual({
			series: [{ id: "s1", title: "Kinh Pháp Cú", reason: "Playlist “Kinh Pháp Cú”", part: 4 }],
			topics: [{ id: "t1", title: "Chánh niệm", draft: false, reason: "Hashtag #chanhniem" }],
			hashtags: ["phatphap", "kinhphapcu"],
		});
		expect(posts(w)[0].series_id).toBeNull();
		expect(rows(w, "SELECT * FROM topic_item")).toEqual([]);
	});

	it("puts on what was picked, in one step, and the draft stays a draft", async () => {
		const { w, root, list } = await withDraft(true);
		const picks = { postVersion: 1, seriesId: "s1", seriesPosition: 4, topicIds: ["t1"] };
		const done = await root.call("POST", `youtube-sync/videos/${NEW}/apply`, picks);
		expect(done.status, JSON.stringify(done.json)).toBeLessThan(300);
		const post = posts(w)[0];
		expect(post).toMatchObject({ series_id: "s1", series_position: 4, version: 2, status: "draft" });
		expect(rows(w, "SELECT topic_id, entity_type, entity_id FROM topic_item")).toEqual([{ topic_id: "t1", entity_type: "post", entity_id: post.id }]);
		expect(rows(w, "SELECT * FROM audit_log WHERE action = 'youtube.apply'")).toHaveLength(1);
		expect((await list())[0]).toMatchObject({ reviewed: true, suggestions: null, series: { title: "Kinh Pháp Cú", part: 4 }, topics: ["Chánh niệm"] });
		expect((await root.call("POST", `youtube-sync/videos/${NEW}/apply`, { ...picks, postVersion: 2 })).status).toBe(409);
	});

	it("raises the draft's version for topics alone too, so an open form cannot save its old tags over them", async () => {
		const { w, root } = await withDraft(true);
		expect((await root.call("POST", `youtube-sync/videos/${NEW}/apply`, { postVersion: 1, seriesId: null, topicIds: ["t1"] })).status).toBeLessThan(300);
		expect(posts(w)[0]).toMatchObject({ version: 2, series_id: null });
		expect(rows(w, "SELECT topic_id FROM topic_item")).toEqual([{ topic_id: "t1" }]);
	});

	it("puts on nothing at all when the draft was changed in the meantime", async () => {
		const { w, root } = await withDraft(true);
		await root.call("PATCH", `posts/${posts(w)[0].id}`, { version: 1, title: "Tên mới" });
		expect((await root.call("POST", `youtube-sync/videos/${NEW}/apply`, { postVersion: 1, seriesId: "s1", seriesPosition: 4, topicIds: ["t1"] })).status).toBe(409);
		expect(rows(w, "SELECT * FROM topic_item")).toEqual([]);
	});

	it("shows the hashtags and refuses to tag when the topics are not in the database", async () => {
		const { w, root, list } = await withDraft(false);
		if (rows(w, "SELECT name FROM sqlite_master WHERE name = 'topic'").length) return;
		expect((await root.call("GET", "youtube-sync")).data.topicsReady).toBe(false);
		expect((await list())[0].suggestions).toMatchObject({ topics: [], hashtags: ["phatphap", "kinhphapcu", "chanhniem"] });
		expect((await root.call("POST", `youtube-sync/videos/${NEW}/apply`, { postVersion: 1, seriesId: null, topicIds: ["t1"] })).error.code).toBe("no_topics");
		expect((await root.call("POST", `youtube-sync/videos/${NEW}/apply`, { postVersion: 1, seriesId: "s1", seriesPosition: 4, topicIds: [] })).status).toBeLessThan(300);
		expect(posts(w)[0].series_id).toBe("s1");
	});

	it("passes over the suggestions, and never writes to a post that was there before", async () => {
		const { w, root, run, list } = await start([VIDEOS[0], VIDEOS[1]]);
		await run();
		expect((await root.call("POST", `youtube-sync/videos/${NEW}/dismiss`, {})).status).toBeLessThan(300);
		expect((await list("waiting"))).toEqual([]);
		expect(posts(w)[0].version).toBe(1);
		const old = await root.call("POST", `youtube-sync/videos/${OLD}/apply`, { postVersion: 1, seriesId: "s1", seriesPosition: 1, topicIds: [] });
		expect([old.status, old.error.code]).toEqual([409, "no_draft"]);
	});

	it("goes on without a playlist that cannot be read", async () => {
		const { root, run } = await start([VIDEOS[0]]);
		await root.call("PUT", "youtube-sync/config", { version: 0, playlists: [PLAYLIST] });
		expect((await run()).data).toMatchObject({ status: "partial", created: 1, message: expect.stringContaining("không tìm thấy playlist") });
	});
});
