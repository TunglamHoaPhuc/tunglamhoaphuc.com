// Bộ (series), the kind of a post and the settings of Trí Tuệ Phật Pháp in the content layer (docs: tasks/trang-tri-tue-hop-dong.md, "Lớp đọc").
// The series table and the two post columns belong to migration 0006, which another branch writes: the tests add them with the
// contract's own SQL to check the branch "the table is there", and leave them out to check that a database before 0006 reads as
// "no series" without an error or a log line.
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildStatements } from "../../../src/db/import";
import { applyMigrations, applyStatements, asD1, openDatabase } from "../../../src/db/nodeSqlite";
import { kindOfPost, mediaTypeOf } from "@/libs/content/kind";
import { queryPosts, repositoryFromFiles } from "@/libs/content/repository";
import { createD1Repository } from "@/libs/content/sources/d1";
import { createFileLoaders } from "@/libs/content/sources/files";
import { content, post } from "../helpers/importContent";

const SECTION = "tri-tue-phat-phap";
const UNDO_0006 = `
DROP INDEX IF EXISTS post_series;
ALTER TABLE post DROP COLUMN series_id;
ALTER TABLE post DROP COLUMN series_position;
DROP INDEX IF EXISTS series_section_slug;
DROP TABLE series;
`;

const tt = (id: string, slug: string, name: string, patch = {}) => post(id, { section: SECTION, category: { slug, name }, publishedDate: `2026-10-${String(10 + Number(id)).padStart(2, "0")}`, ...patch });

function database({ with0006 = false, posts = [] as ReturnType<typeof post>[] } = {}) {
	const db = openDatabase();
	applyMigrations(db);
	applyStatements(db, buildStatements(content({ posts })).statements);
	// Migration 0006 is now one of applyMigrations' own; "before 0006" is made by taking its objects away again.
	if (!with0006) db.exec(UNDO_0006);
	return db;
}
type Db = ReturnType<typeof database>;
const repoOf = (db: Db) => createD1Repository(asD1(db));
const addSeries = (db: Db, id: string, slug: string, extra: { status?: string; position?: number; section?: string; deleted?: boolean } = {}) =>
	db
		.prepare("insert into series (id, slug, section, title, description, position, status, deleted_at) values (?, ?, ?, ?, ?, ?, ?, ?)")
		.run(id, slug, extra.section ?? SECTION, `Bộ ${slug}`, `Mô tả ${slug}`, extra.position ?? 0, extra.status ?? "published", extra.deleted ? "2026-11-01T00:00:00Z" : null);
const link = (db: Db, postId: string, seriesId: string | null, position = 0) => db.prepare("update post set series_id = ?, series_position = ? where id = ?").run(seriesId, position, postId);

const FIVE = () => [
	tt("1", "phap-am", "Pháp Âm"),
	tt("2", "phap-am", "Pháp Âm"),
	tt("3", "phap-am", "Pháp Âm"),
	tt("4", "video-phat-phap", "Video Phật Pháp"),
	tt("5", "bai-viet", "Bài viết"),
];

afterEach(() => vi.restoreAllMocks());

describe("kind: one rule for www and V3 (mediaTypeOf)", () => {
	it("follows what the editors filled in first, then the category slug and the title", () => {
		const base = { subCategory: "bai-viet", title: "Một bài" };
		expect(mediaTypeOf({ ...base, audio: { src: "/a.mp3" } })).toBe("audio");
		expect(mediaTypeOf({ ...base, youtubeId: "dQw4w9WgXcQ" })).toBe("video");
		expect(mediaTypeOf({ ...base, videoBlock: { videoUrl: "https://youtu.be/x" } })).toBe("video");
		expect(mediaTypeOf({ ...base, sourceBook: { title: "Sách" } })).toBe("book");
		expect(mediaTypeOf({ ...base, audio: { src: "/a.mp3" }, youtubeId: "x" })).toBe("audio");
		expect(mediaTypeOf({ subCategory: "video-phat-phap", title: "x" })).toBe("video");
		expect(mediaTypeOf({ subCategory: "phap-am", title: "x" })).toBe("audio");
		expect(mediaTypeOf({ subCategory: "x", title: "Nghe Pháp Âm hôm nay" })).toBe("audio");
		expect(mediaTypeOf({ subCategory: "an-pham-sach", title: "x" })).toBe("book");
		expect(mediaTypeOf({ subCategory: "", title: "" })).toBe("article");
	});

	it("kindOfPost reads the category and the saved fields of a post", () => {
		const extra = { audio: null, youtubeId: null, book: null };
		expect(kindOfPost({ category: { slug: "bai-viet" }, title: "x", extra })).toBe("article");
		expect(kindOfPost({ category: { slug: "bai-viet" }, title: "x", extra: { ...extra, audio: { src: "/a.mp3" } } })).toBe("audio");
	});
});

describe("a database before migration 0006 (no series table, no post columns)", () => {
	it("reads as no series, with no error and no log line", async () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		const repo = repoOf(database({ posts: FIVE() }));
		expect(await repo.listSeries(SECTION)).toEqual([]);
		expect(await repo.getSeries(SECTION, "bo-a")).toBeNull();
		const { items } = await repo.listPosts({ section: SECTION, excludeSeriesParts: true });
		expect(items).toHaveLength(5);
		expect(items.every((item) => item.series === null)).toBe(true);
		expect((await repo.getPostBySlug("bai-1", SECTION))?.series).toBeNull();
		expect(error).not.toHaveBeenCalled();
	});

	it("filters by kind from the category and the saved fields", async () => {
		const db = database({ posts: FIVE() });
		db.prepare("update post set extra = ? where id = '5'").run(JSON.stringify({ audioUrl: "https://x.example/a.mp3", duration: "10:00" }));
		db.prepare("update post set extra = ? where id = '1'").run(JSON.stringify({ book: { title: "Sách", author: "A" } }));
		const repo = repoOf(db);
		const ids = async (kind: "audio" | "video" | "article" | "book") => (await repo.listPosts({ section: SECTION, kind, sort: "oldest" })).items.map((item) => item.id);
		expect(await ids("audio")).toEqual(["2", "3", "5"]);
		expect(await ids("video")).toEqual(["4"]);
		expect(await ids("book")).toEqual(["1"]);
		expect(await ids("article")).toEqual([]);
	});

	it("answers getTriTueSettings with {} when nothing was saved", async () => {
		expect(await repoOf(database()).getTriTueSettings()).toEqual({});
		expect(await repoOf(database()).getTriTueSettings({ draft: true })).toEqual({});
	});
});

describe("bộ (series) when the table is there", () => {
	function world() {
		const db = database({ with0006: true, posts: FIVE() });
		addSeries(db, "s1", "bo-phap-am", { position: 2 });
		addSeries(db, "s2", "bo-video", { position: 1 });
		link(db, "1", "s1", 2);
		link(db, "2", "s1", 1);
		link(db, "3", "s1", 3);
		link(db, "4", "s2", 1);
		return db;
	}

	it("lists the bộ of a section in the editors' order, with the parts that show, their views and newest date", async () => {
		const db = world();
		db.prepare("update post set legacy_views = ? where id = ?").run(100, "1");
		const list = await repoOf(db).listSeries(SECTION);
		expect(list.map((item) => item.slug)).toEqual(["bo-video", "bo-phap-am"]);
		const bo = list[1];
		expect(bo).toMatchObject({ id: "s1", title: "Bộ bo-phap-am", description: "Mô tả bo-phap-am", coverUrl: null, partCount: 3, kind: "audio", latestDate: "2026-10-13" });
		expect(bo.viewsTotal).toBe(100 + 12 + 12);
		expect(list[0]).toMatchObject({ partCount: 1, kind: "video" });
		expect(await repoOf(db).listSeries("dong-chay-hoang-phap")).toEqual([]);
	});

	it("gives a bộ its cover from the media library", async () => {
		const db = world();
		db.prepare("insert into media (id, r2_key, folder, filename) values ('m1', 'bia/bo.webp', '', 'bo.webp')").run();
		db.prepare("update series set cover_media_id = 'm1' where id = 's1'").run();
		expect((await repoOf(db).listSeries(SECTION)).find((item) => item.id === "s1")?.coverUrl).toMatch(/bia\/bo\.webp$/);
	});

	it("getSeries returns the parts in order of position, each knowing its bộ", async () => {
		const detail = await repoOf(world()).getSeries(SECTION, "bo-phap-am");
		expect(detail?.parts.map((part) => part.id)).toEqual(["2", "1", "3"]);
		expect(detail?.parts[0].series).toEqual({ id: "s1", slug: "bo-phap-am", title: "Bộ bo-phap-am", position: 1, count: 3 });
		expect(await repoOf(world()).getSeries(SECTION, "khong-co")).toBeNull();
		expect(await repoOf(world()).getSeries("dong-chay-hoang-phap", "bo-phap-am")).toBeNull();
	});

	it("orders parts that share a part number by date, then id (the admin's order for the same list)", async () => {
		const db = world();
		link(db, "1", "s1", 5);
		link(db, "2", "s1", 5);
		link(db, "3", "s1", 5);
		// 1, 2 and 3 are dated 2026-10-11, -12 and -13: oldest first; the same date falls back to the id
		db.prepare("update post set published_date = '2026-10-11' where id = '3'").run();
		const detail = await repoOf(db).getSeries(SECTION, "bo-phap-am");
		expect(detail?.parts.map((part) => part.id)).toEqual(["1", "3", "2"]);
		const admin = db.prepare("select id from post where series_id = 's1' order by series_position, published_date, id").all() as { id: string }[];
		expect(admin.map((row) => row.id)).toEqual(detail?.parts.map((part) => part.id));
	});

	it("resolveMediaUrls leaves out a picture that is in the trash", async () => {
		const db = world();
		db.prepare("insert into media (id, r2_key, folder, filename) values ('ok', 'a/ok.webp', '', 'ok.webp')").run();
		db.prepare("insert into media (id, r2_key, folder, filename, deleted_at) values ('gone', 'a/gone.webp', '', 'gone.webp', '2026-11-01T00:00:00Z')").run();
		const urls = await repoOf(db).resolveMediaUrls(["ok", "gone", "missing"]);
		expect(Object.keys(urls)).toEqual(["ok"]);
	});

	it("counts only the parts that show: a draft or a trashed part is not a part", async () => {
		const db = world();
		db.prepare("update post set status = 'draft' where id = '1'").run();
		db.prepare("update post set deleted_at = '2026-11-01T00:00:00Z' where id = '3'").run();
		const repo = repoOf(db);
		const detail = await repo.getSeries(SECTION, "bo-phap-am");
		expect(detail?.partCount).toBe(1);
		expect(detail?.parts.map((part) => part.id)).toEqual(["2"]);
		expect(detail?.parts[0].series?.count).toBe(1);
		expect(detail?.viewsTotal).toBe(12);
	});

	it("leaves a bộ out when none of its parts shows, and its posts are then not in a bộ", async () => {
		const db = world();
		db.prepare("update post set status = 'draft' where id = '4'").run();
		const repo = repoOf(db);
		expect((await repo.listSeries(SECTION)).map((item) => item.id)).toEqual(["s1"]);
		expect(await repo.getSeries(SECTION, "bo-video")).toBeNull();
	});

	it("shows a draft or trashed bộ nowhere, and its posts are ordinary posts", async () => {
		const db = world();
		db.prepare("update series set status = 'draft' where id = 's1'").run();
		db.prepare("update series set deleted_at = '2026-11-01T00:00:00Z' where id = 's2'").run();
		const repo = repoOf(db);
		expect(await repo.listSeries(SECTION)).toEqual([]);
		expect(await repo.getSeries(SECTION, "bo-phap-am")).toBeNull();
		const { items } = await repo.listPosts({ section: SECTION, excludeSeriesParts: true });
		expect(items.map((item) => item.id).sort()).toEqual(["1", "2", "3", "4", "5"]);
	});

	it("excludeSeriesParts keeps only the posts in no bộ; without it every post is listed", async () => {
		const repo = repoOf(world());
		expect((await repo.listPosts({ section: SECTION, excludeSeriesParts: true })).items.map((item) => item.id)).toEqual(["5"]);
		expect((await repo.listPosts({ section: SECTION })).total).toBe(5);
		expect((await repo.listPosts({ section: SECTION, excludeSeriesParts: false })).total).toBe(5);
		// together with the kind
		expect((await repo.listPosts({ section: SECTION, kind: "audio", excludeSeriesParts: true })).total).toBe(0);
		expect((await repo.listPosts({ section: SECTION, kind: "audio" })).total).toBe(3);
		expect((await repo.listPosts({ section: SECTION, kind: "article", excludeSeriesParts: true })).items.map((item) => item.id)).toEqual(["5"]);
	});

	it("a post page knows its bộ (series on the full post)", async () => {
		const post2 = await repoOf(world()).getPostBySlug("bai-2", SECTION);
		expect(post2?.series).toMatchObject({ id: "s1", position: 1, count: 3 });
		expect((await repoOf(world()).getPostBySlug("bai-5", SECTION))?.series).toBeNull();
	});

	it("takes the kind most parts have, the first part's on a tie", async () => {
		const db = database({ with0006: true, posts: FIVE() });
		addSeries(db, "s3", "bo-hon-hop");
		link(db, "4", "s3", 1); // video
		link(db, "1", "s3", 2); // audio
		link(db, "5", "s3", 3); // article
		expect((await repoOf(db).listSeries(SECTION))[0].kind).toBe("video");
		link(db, "2", "s3", 4); // a second audio: audio now leads
		expect((await repoOf(db).listSeries(SECTION))[0].kind).toBe("audio");
	});
});

describe("getTriTueSettings", () => {
	function withSettings() {
		const db = database();
		const set = (key: string, value: unknown) => db.prepare("insert into setting (key, value) values (?, ?)").run(key, JSON.stringify(value));
		set("page.tri-tue.header", { title: "Đang chạy" });
		set("page.tri-tue.header.draft", { title: "Bản nháp" });
		set("page.tri-tue.audio", { title: "Pháp âm", count: 5 });
		set("page.tri-tue.video.draft", { title: "Chỉ có nháp" });
		set("page.tri-tue.unknown", { x: 1 });
		set("page.tri-tue-khac", { x: 1 });
		set("home.hero", { slides: [] });
		db.prepare("insert into setting (key, value) values (?, ?)").run("page.tri-tue.book", "không phải JSON {");
		return db;
	}

	it("returns the live values by block, and nothing of other pages, other keys or a value that is not JSON", async () => {
		expect(await repoOf(withSettings()).getTriTueSettings()).toEqual({ header: { title: "Đang chạy" }, audio: { title: "Pháp âm", count: 5 } });
	});

	it("with draft, a draft stands in for its live value and a block with only a draft shows it", async () => {
		expect(await repoOf(withSettings()).getTriTueSettings({ draft: true })).toEqual({ header: { title: "Bản nháp" }, audio: { title: "Pháp âm", count: 5 }, video: { title: "Chỉ có nháp" } });
	});
});

describe("snapshot and B2 have no series and no settings", () => {
	it("answer empty, and every post is in no bộ", async () => {
		const repo = repositoryFromFiles({ ...createFileLoaders(async () => null), posts: async () => [tt("1", "phap-am", "Pháp Âm"), tt("2", "video-phat-phap", "Video"), tt("3", "bai-viet", "Bài", { extra: { audio: null, youtubeId: "dQw4w9WgXcQ", book: null } })] });
		expect(await repo.listSeries(SECTION)).toEqual([]);
		expect(await repo.getSeries(SECTION, "bat-ky")).toBeNull();
		expect(await repo.getTriTueSettings()).toEqual({});
		expect(await repo.getTriTueSettings({ draft: true })).toEqual({});
		const { items } = await repo.listPosts({ section: SECTION, excludeSeriesParts: true, sort: "oldest" });
		expect(items.map((item) => [item.id, item.kind, item.series])).toEqual([
			["1", "audio", null],
			["2", "video", null],
			["3", "video", null],
		]);
		expect((await repo.listPosts({ kind: "video" })).total).toBe(2);
	});
});

describe("queryPosts", () => {
	it("keeps the old behaviour when the new options are not given", () => {
		const summaries = [
			{ id: "a", section: "s", category: { slug: "c", name: "C" }, publishedDate: "2026-01-02", title: "A", views: 1, pinned: false },
			{ id: "b", section: "s", category: { slug: "c", name: "C" }, publishedDate: "2026-01-01", title: "B", views: 1, pinned: false, series: { id: "x", slug: "x", title: "X", position: 1, count: 1 } },
		] as never[];
		expect(queryPosts(summaries).total).toBe(2);
		expect(queryPosts(summaries, { excludeSeriesParts: true }).items.map((item: { id: string }) => item.id)).toEqual(["a"]);
	});
});
