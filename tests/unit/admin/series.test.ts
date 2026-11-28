import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { trashableOf } from "../../../src/admin/trash";
import { contentWorld, type ContentWorld } from "../helpers/contentWorld";

type Raw = Record<string, unknown>;
const row = (w: ContentWorld, sql: string, ...args: (string | number | null)[]) => w.raw.prepare(sql).get(...args) as Raw | undefined;
const rows = (w: ContentWorld, sql: string, ...args: (string | number | null)[]) => w.raw.prepare(sql).all(...args) as Raw[];

/** A published post of Trí Tuệ Phật Pháp (or another section) made straight in the database. */
function post(w: ContentWorld, id: string, title: string, over: { section?: string; category?: string; extra?: object; date?: string } = {}) {
	w.raw
		.prepare("INSERT INTO post (id, slug, title, section, category_id, published_date, status, extra, search_text) VALUES (?, ?, ?, ?, ?, ?, 'published', ?, ?)")
		.run(id, id, title, over.section ?? "tri-tue-phat-phap", over.category ?? "post:tri-tue-phat-phap:phap-am", over.date ?? "2026-05-01", JSON.stringify(over.extra ?? {}), title.toLowerCase());
}

async function world() {
	const w = await contentWorld();
	post(w, "p1", "Kinh Dược Sư phần 1", { date: "2026-05-01" });
	post(w, "p2", "Kinh Dược Sư phần 2", { date: "2026-05-02" });
	post(w, "p3", "Kinh Dược Sư phần 3", { date: "2026-05-03" });
	post(w, "other", "Bài ở chuyên trang khác", { section: "dong-chay-hoang-phap", category: "post:dong-chay-hoang-phap:cong-tu" });
	return w;
}

const make = async (w: ContentWorld, email = "editor@example.test", body: Raw = {}) => {
	const client = await w.as(email);
	const created = await client.call("POST", "series", { title: "Giảng Giải Kinh Dược Sư", ...body });
	return { client, created };
};

describe("who may do what with series", () => {
	it("lets an author look but not change, and a viewer role only reach the options box", async () => {
		const w = await world();
		const { created } = await make(w);
		const author = await w.as("author@example.test");
		expect((await author.call("GET", "series")).status).toBe(200);
		expect((await author.call("GET", `series/${created.data.id}`)).status).toBe(200);
		expect((await author.call("POST", "series", { title: "X" })).status).toBe(403);
		expect((await author.call("PUT", `series/${created.data.id}`, { title: "Y", version: 1 })).status).toBe(403);
		expect((await author.call("PUT", `series/${created.data.id}/parts`, { version: 1, postIds: [] })).status).toBe(403);
		expect((await author.call("DELETE", `series/${created.data.id}`)).status).toBe(403);
		const viewer = await w.as("viewer@example.test");
		expect((await viewer.call("GET", "series")).status).toBe(403);
		expect((await viewer.call("GET", "series/options")).status).toBe(200); // posts.view is enough for the post form's box
	});
});

describe("creating and editing a series", () => {
	it("makes it with a slug from the title, a revision, the cover usage and an audit entry", async () => {
		const w = await world();
		const { created } = await make(w, "editor@example.test", { description: "Bốn phần", coverMediaId: "media-a" });
		expect(created.status, JSON.stringify(created.json)).toBe(200);
		expect(created.data).toMatchObject({ slug: "giang-giai-kinh-duoc-su", section: "tri-tue-phat-phap", status: "published", version: 1, partCount: 0, posts: [], coverMediaId: "media-a" });
		expect(created.data.coverUrl).toContain("media-a");
		const id = created.data.id as string;
		expect(row(w, "SELECT created_by, version FROM series WHERE id = ?", id)).toEqual({ created_by: "editor", version: 1 });
		expect(row(w, "SELECT version, summary FROM revision WHERE entity_type = 'series' AND entity_id = ?", id)).toEqual({ version: 1, summary: "Tạo bộ" });
		expect(row(w, "SELECT media_id FROM media_usage WHERE entity_type = 'series' AND entity_id = ?", id)).toEqual({ media_id: "media-a" });
		expect(row(w, "SELECT user_email FROM audit_log WHERE action = 'series.create' AND entity_id = ?", id)).toEqual({ user_email: "editor@example.test" });
	});

	it("refuses a missing title, an unknown cover and a taken address (but a trashed series frees its address)", async () => {
		const w = await world();
		const { client, created } = await make(w);
		expect((await client.call("POST", "series", { title: "" })).status).toBe(400);
		expect((await client.call("POST", "series", { title: "A", status: "hidden" })).status).toBe(400);
		const gone = await client.call("POST", "series", { title: "A", coverMediaId: "media-gone" });
		expect(gone.status).toBe(400);
		expect(gone.error.fields.coverMediaId).toBeTruthy();
		const twice = await client.call("POST", "series", { title: "Khác", slug: created.data.slug });
		expect(twice.status).toBe(409);
		expect(twice.error.code).toBe("slug_taken");
		await client.call("DELETE", `series/${created.data.id}`);
		expect((await client.call("POST", "series", { title: "Khác", slug: created.data.slug })).status).toBe(200);
	});

	it("saves a change with its version, logs before and after, and refuses a stale version", async () => {
		const w = await world();
		const { client, created } = await make(w);
		const id = created.data.id as string;
		const saved = await client.call("PUT", `series/${id}`, { version: 1, title: "Kinh Dược Sư", status: "draft", coverMediaId: "media-b" });
		expect(saved.status, JSON.stringify(saved.json)).toBe(200);
		expect(saved.data).toMatchObject({ title: "Kinh Dược Sư", status: "draft", version: 2, slug: "giang-giai-kinh-duoc-su" });
		expect(row(w, "SELECT media_id FROM media_usage WHERE entity_type = 'series' AND entity_id = ?", id)).toEqual({ media_id: "media-b" });
		const log = row(w, "SELECT data_before, data_after FROM audit_log WHERE action = 'series.update' AND entity_id = ?", id)!;
		expect(JSON.parse(log.data_before as string)).toMatchObject({ title: "Giảng Giải Kinh Dược Sư", status: "published" });
		expect(JSON.parse(log.data_after as string)).toMatchObject({ title: "Kinh Dược Sư", status: "draft" });
		const stale = await client.call("PUT", `series/${id}`, { version: 1, title: "Muộn" });
		expect(stale.status).toBe(409);
		expect(row(w, "SELECT title FROM series WHERE id = ?", id)).toEqual({ title: "Kinh Dược Sư" });
		expect((await client.call("PUT", `series/${id}`, { title: "Thiếu phiên bản" })).status).toBe(400);
		expect((await client.call("PUT", "series/khong-co", { version: 1, title: "A" })).status).toBe(404);
	});

	it("lists series with their part counts and filters by the typed words", async () => {
		const w = await world();
		const { client, created } = await make(w);
		await client.call("POST", "series", { title: "Pháp Âm Tịnh Độ" });
		await client.call("PUT", `series/${created.data.id}/parts`, { version: 1, postIds: ["p1", "p2"] });
		const all = await client.call("GET", "series");
		expect(all.data.series.map((item: Raw) => [item.title, item.partCount])).toEqual([["Giảng Giải Kinh Dược Sư", 2], ["Pháp Âm Tịnh Độ", 0]]);
		expect((await client.call("GET", `series?q=${encodeURIComponent("Tịnh")}`)).data.series.map((item: Raw) => item.title)).toEqual(["Pháp Âm Tịnh Độ"]);
		const options = await client.call("GET", `series/options?q=${encodeURIComponent("Dược")}`);
		expect(options.data.items).toEqual([{ id: created.data.id, title: "Giảng Giải Kinh Dược Sư", slug: "giang-giai-kinh-duoc-su", status: "published", partCount: 2 }]);
	});
});

describe("the parts of a series", () => {
	it("sets them in order, shows kind and date, and takes out the ones left off the list (not deleting them)", async () => {
		const w = await world();
		const { client, created } = await make(w);
		const id = created.data.id as string;
		const set = await client.call("PUT", `series/${id}/parts`, { version: 1, postIds: ["p3", "p1", "p2"] });
		expect(set.status, JSON.stringify(set.json)).toBe(200);
		expect(set.data.version).toBe(2);
		expect(set.data.posts.map((part: Raw) => [part.id, part.position, part.kind, part.date])).toEqual([["p3", 1, "audio", "2026-05-03"], ["p1", 2, "audio", "2026-05-01"], ["p2", 3, "audio", "2026-05-02"]]);
		const again = await client.call("PUT", `series/${id}/parts`, { version: 2, postIds: ["p1", "p2"] });
		expect(again.data.posts.map((part: Raw) => part.id)).toEqual(["p1", "p2"]);
		expect(row(w, "SELECT series_id, series_position, status FROM post WHERE id = 'p3'")).toEqual({ series_id: null, series_position: 0, status: "published" });
		expect(row(w, "SELECT version FROM series WHERE id = ?", id)).toEqual({ version: 3 });
		const log = row(w, "SELECT data_before, data_after FROM audit_log WHERE action = 'series.parts' AND data_before LIKE '%p3%' AND entity_id = ?", id)!;
		expect(JSON.parse(log.data_before as string).postIds).toEqual(["p3", "p1", "p2"]);
		expect(JSON.parse(log.data_after as string).postIds).toEqual(["p1", "p2"]);
		const empty = await client.call("PUT", `series/${id}/parts`, { version: 3, postIds: [] });
		expect(empty.data.posts).toEqual([]);
		expect(rows(w, "SELECT id FROM post WHERE series_id IS NOT NULL")).toEqual([]);
	});

	it("refuses a post twice, a post that is gone or of another section, too many, and a stale version, changing nothing", async () => {
		const w = await world();
		const { client, created } = await make(w);
		const id = created.data.id as string;
		await client.call("PUT", `series/${id}/parts`, { version: 1, postIds: ["p1"] });
		const bad = async (postIds: string[], version = 2) => client.call("PUT", `series/${id}/parts`, { version, postIds });
		expect((await bad(["p2", "p2"])).status).toBe(400);
		expect((await bad(["khong-co"])).status).toBe(400);
		expect((await bad(["other"])).status).toBe(400);
		expect((await bad(Array.from({ length: 201 }, (_, i) => `x${i}`))).status).toBe(400);
		w.raw.prepare("UPDATE post SET deleted_at = '2026-06-01' WHERE id = 'p2'").run();
		expect((await bad(["p2"])).status).toBe(400);
		expect((await bad(["p3"], 1)).status).toBe(409);
		expect(rows(w, "SELECT id FROM post WHERE series_id = ?", id)).toEqual([{ id: "p1" }]);
		expect(row(w, "SELECT version FROM series WHERE id = ?", id)).toEqual({ version: 2 });
	});

	it("moves a post from another series into this one", async () => {
		const w = await world();
		const { client, created: first } = await make(w);
		const second = await client.call("POST", "series", { title: "Bộ thứ hai" });
		await client.call("PUT", `series/${first.data.id}/parts`, { version: 1, postIds: ["p1", "p2"] });
		const moved = await client.call("PUT", `series/${second.data.id}/parts`, { version: 1, postIds: ["p2"] });
		expect(moved.data.posts.map((part: Raw) => part.id)).toEqual(["p2"]);
		expect((await client.call("GET", `series/${first.data.id}`)).data.posts.map((part: Raw) => part.id)).toEqual(["p1"]);
	});
});

describe("deleting a series", () => {
	it("moves it to the trash, sets its posts free, logs it, and lets it be restored", async () => {
		const w = await world();
		const { client, created } = await make(w, "editor@example.test", { coverMediaId: "media-a" });
		const id = created.data.id as string;
		await client.call("PUT", `series/${id}/parts`, { version: 1, postIds: ["p1", "p2"] });
		const deleted = await client.call("DELETE", `series/${id}`);
		expect(deleted.status).toBe(204);
		expect(row(w, "SELECT deleted_at IS NOT NULL AS gone, deleted_by FROM series WHERE id = ?", id)).toEqual({ gone: 1, deleted_by: "editor" });
		expect(rows(w, "SELECT id, series_id, series_position FROM post WHERE id IN ('p1', 'p2') ORDER BY id")).toEqual([
			{ id: "p1", series_id: null, series_position: 0 },
			{ id: "p2", series_id: null, series_position: 0 },
		]);
		expect(JSON.parse(row(w, "SELECT data_before FROM audit_log WHERE action = 'series.trash' AND entity_id = ?", id)!.data_before as string).postIds).toEqual(["p1", "p2"]);
		expect((await client.call("GET", `series/${id}`)).status).toBe(404);
		expect((await client.call("GET", "series")).data.series).toEqual([]);
		const types = await client.call("GET", "trash/types");
		expect(types.data.types.map((type: Raw) => type.type)).toContain("series");
		const restored = await client.call("POST", `trash/series/${id}/restore`);
		expect(restored.status, JSON.stringify(restored.json)).toBe(200);
		expect((await client.call("GET", `series/${id}`)).data).toMatchObject({ title: "Giảng Giải Kinh Dược Sư", partCount: 0 });
		expect(trashableOf("series")).toMatchObject({ module: "series", table: "series" });
	});

	it("a trashed series cannot take parts, and removing it for good leaves no stray rows", async () => {
		const w = await world();
		const { client, created } = await make(w, "editor@example.test", { coverMediaId: "media-a" });
		const id = created.data.id as string;
		await client.call("DELETE", `series/${id}`);
		expect((await client.call("PUT", `series/${id}/parts`, { version: 1, postIds: ["p1"] })).status).toBe(404);
		const root = await w.as("root@example.test");
		const gone = await root.call("DELETE", `trash/series/${id}`);
		expect(gone.status, JSON.stringify(gone.json)).toBe(204);
		expect(row(w, "SELECT id FROM series WHERE id = ?", id)).toBeUndefined();
		expect(rows(w, "SELECT 1 FROM revision WHERE entity_type = 'series' AND entity_id = ?", id)).toEqual([]);
		expect(rows(w, "SELECT 1 FROM media_usage WHERE entity_type = 'series' AND entity_id = ?", id)).toEqual([]);
	});
});

describe("addresses hidden by fixed pages of Trí Tuệ Phật Pháp", () => {
	const RESERVED = ["bo", "xem-thu", "hoc-tieng-tang", "di-qua-kho-vui-cuoc-doi"];
	const input = (over: Raw = {}) => ({ title: "Bài mới", section: "tri-tue-phat-phap", categoryId: "post:tri-tue-phat-phap:bai-viet", ...over });

	it("refuses such a category slug when it is made or changed, in that section only", async () => {
		const w = await world();
		const client = await w.as("editor@example.test");
		for (const slug of RESERVED) {
			const made = await client.call("POST", "categories", { kind: "post", section: "tri-tue-phat-phap", name: "Chuyên mục", slug });
			expect(made.status, slug).toBe(400);
			expect(made.error.fields.slug).toContain("trang cố định");
		}
		const ok = await client.call("POST", "categories", { kind: "post", section: "tri-tue-phat-phap", name: "Chuyên mục", slug: "chuyen-muc" });
		expect(ok.status, JSON.stringify(ok.json)).toBe(200);
		const renamed = await client.call("PATCH", `categories/${encodeURIComponent(ok.data.id)}`, { slug: "bo" });
		expect(renamed.status).toBe(400);
		const elsewhere = await client.call("POST", "categories", { kind: "post", section: "dong-chay-hoang-phap", name: "Bộ", slug: "bo" });
		expect(elsewhere.status, JSON.stringify(elsewhere.json)).toBe(200);
	});

	it("refuses such a post slug that somebody typed, and gives a free one to a slug made from the title", async () => {
		const w = await world();
		const client = await w.as("editor@example.test");
		for (const slug of RESERVED) {
			const typed = await client.call("POST", "posts", input({ slug }));
			expect(typed.status, slug).toBe(400);
			expect(typed.error.fields.slug).toContain("trang cố định");
		}
		const fromTitle = await client.call("POST", "posts", input({ title: "Bộ" }));
		expect(fromTitle.status, JSON.stringify(fromTitle.json)).toBe(200);
		expect(fromTitle.data.slug).not.toBe("bo");
		const fine = await client.call("POST", "posts", input({ title: "Kinh khác", slug: "kinh-khac" }));
		const changed = await client.call("PATCH", `posts/${fine.data.id}`, { version: fine.data.version, slug: "xem-thu" });
		expect(changed.status).toBe(400);
		const other = await client.call("POST", "posts", input({ section: "dong-chay-hoang-phap", categoryId: "post:dong-chay-hoang-phap:cong-tu", slug: "bo" }));
		expect(other.status, JSON.stringify(other.json)).toBe(200);
		const check = await client.call("GET", "posts/slug-check?slug=bo&section=tri-tue-phat-phap");
		expect(check.data?.available).toBe(false);
	});
});

describe("a long series", () => {
	it("sets and shortens 150 parts in order without a list of ids in the SQL (D1 allows 100 bound values a statement)", async () => {
		const w = await world();
		const { client, created } = await make(w);
		const id = created.data.id as string;
		const ids = Array.from({ length: 150 }, (_, index) => `long-${String(index).padStart(3, "0")}`);
		for (const postId of ids) post(w, postId, `Phần ${postId}`);
		// D1 refuses a statement with more than 100 bound values: no statement of the write may carry the list of ids.
		const sent: string[] = [];
		const prepare = w.raw.prepare.bind(w.raw);
		w.raw.prepare = ((sql: string) => (sent.push(sql), prepare(sql))) as typeof w.raw.prepare;
		const set = await client.call("PUT", `series/${id}/parts`, { version: 1, postIds: [...ids].reverse() });
		expect(set.status, JSON.stringify(set.json)).toBe(200);
		expect(set.data.posts).toHaveLength(150);
		expect(set.data.posts[0]).toMatchObject({ id: "long-149", position: 1 });
		const shorter = ids.slice(0, 120);
		const again = await client.call("PUT", `series/${id}/parts`, { version: set.data.version, postIds: shorter });
		expect(again.status, JSON.stringify(again.json)).toBe(200);
		expect(again.data.posts.map((part: Raw) => part.id)).toEqual(shorter);
		expect(row(w, "SELECT COUNT(*) AS n FROM post WHERE series_id = ?", id)).toEqual({ n: 120 });
		expect(row(w, "SELECT series_id, series_position FROM post WHERE id = 'long-140'")).toEqual({ series_id: null, series_position: 0 });
		expect(sent.filter((sql) => (sql.match(/\?/g) ?? []).length > 100)).toEqual([]);
	});
});

describe("giving a post a series from the post form", () => {
	const input = (over: Raw = {}) => ({ title: "Bài mới", section: "tri-tue-phat-phap", categoryId: "post:tri-tue-phat-phap:bai-viet", ...over });

	it("saves seriesId and seriesPosition on create and update, and leaves them alone when the fields are missing", async () => {
		const w = await world();
		const { client, created: series } = await make(w);
		const sid = series.data.id as string;
		const made = await client.call("POST", "posts", input({ seriesId: sid, seriesPosition: 2 }));
		expect(made.status, JSON.stringify(made.json)).toBe(200);
		expect(made.data).toMatchObject({ seriesId: sid, seriesPosition: 2 });
		const id = made.data.id as string;
		const titled = await client.call("PATCH", `posts/${id}`, { version: made.data.version, title: "Bài đổi tên" });
		expect(titled.data).toMatchObject({ seriesId: sid, seriesPosition: 2, title: "Bài đổi tên" });
		const moved = await client.call("PATCH", `posts/${id}`, { version: titled.data.version, seriesPosition: 5 });
		expect(moved.data).toMatchObject({ seriesId: sid, seriesPosition: 5 });
		expect((await client.call("GET", `series/${sid}`)).data.posts.map((part: Raw) => [part.id, part.position])).toEqual([[id, 5]]);
		const freed = await client.call("PATCH", `posts/${id}`, { version: moved.data.version, seriesId: null });
		expect(freed.data).toMatchObject({ seriesId: null, seriesPosition: 0 });
		const plain = await client.call("POST", "posts", input());
		expect(plain.data).toMatchObject({ seriesId: null, seriesPosition: 0 });
	});

	it("refuses a series that does not exist, is in the trash, or belongs to another section, and the post keeps what it had", async () => {
		const w = await world();
		const { client, created: series } = await make(w);
		const sid = series.data.id as string;
		const made = await client.call("POST", "posts", input({ seriesId: sid }));
		const id = made.data.id as string;
		const unknown = await client.call("PATCH", `posts/${id}`, { version: made.data.version, seriesId: "series-khong-co" });
		expect(unknown.status).toBe(400);
		expect(unknown.error.fields.seriesId).toBeTruthy();
		const elsewhere = await client.call("POST", "posts", input({ section: "dong-chay-hoang-phap", categoryId: "post:dong-chay-hoang-phap:cong-tu", seriesId: sid }));
		expect(elsewhere.status).toBe(400);
		expect(elsewhere.error.fields.seriesId).toBeTruthy();
		const section = await client.call("PATCH", `posts/${id}`, { version: made.data.version, section: "dong-chay-hoang-phap", categoryId: "post:dong-chay-hoang-phap:cong-tu" });
		expect(section.status).toBe(400);
		expect(row(w, "SELECT series_id, section FROM post WHERE id = ?", id)).toEqual({ series_id: sid, section: "tri-tue-phat-phap" });
		await client.call("DELETE", `series/${sid}`);
		expect(row(w, "SELECT series_id FROM post WHERE id = ?", id)).toEqual({ series_id: null });
		const trashed = await client.call("POST", "posts", input({ seriesId: sid }));
		expect(trashed.status).toBe(400);
	});

	it("lets only someone who may update series put a post in one, take it out or renumber it (an author with series.view cannot)", async () => {
		const w = await world();
		const { client, created: series } = await make(w);
		const sid = series.data.id as string;
		const author = await w.as("author@example.test");
		const refused = await author.call("POST", "posts", input({ seriesId: sid }));
		expect(refused.status, JSON.stringify(refused.json)).toBe(403);
		expect(refused.error.code).toBe("needs_publisher");
		expect((await author.call("POST", "posts", input({ seriesPosition: 3 }))).status).toBe(403);
		const mine = await author.call("POST", "posts", input({ title: "Bài của tác giả" }));
		expect(mine.status, JSON.stringify(mine.json)).toBe(200);
		const id = mine.data.id as string;
		const join = await author.call("PATCH", `posts/${id}`, { version: mine.data.version, seriesId: sid });
		expect(join.status).toBe(403);
		expect(row(w, "SELECT series_id FROM post WHERE id = ?", id)).toEqual({ series_id: null });
		// An author's post that does not touch the series is saved as before, and saying the same series again is not a change.
		const titled = await author.call("PATCH", `posts/${id}`, { version: mine.data.version, title: "Đổi tên", seriesId: null, seriesPosition: 0 });
		expect(titled.status, JSON.stringify(titled.json)).toBe(200);
		// The editor puts it in; the author can then edit the title but not take it out or renumber.
		const put = await client.call("PATCH", `posts/${id}`, { version: titled.data.version, seriesId: sid, seriesPosition: 1 });
		expect(put.status, JSON.stringify(put.json)).toBe(200);
		const draftEdit = await author.call("PATCH", `posts/${id}`, { version: put.data.version, title: "Lại đổi tên", seriesId: sid, seriesPosition: 1 });
		expect(draftEdit.status, JSON.stringify(draftEdit.json)).toBe(200);
		expect((await author.call("PATCH", `posts/${id}`, { version: draftEdit.data.version, seriesId: null })).status).toBe(403);
		expect((await author.call("PATCH", `posts/${id}`, { version: draftEdit.data.version, seriesPosition: 4 })).status).toBe(403);
		expect(row(w, "SELECT series_id, series_position FROM post WHERE id = ?", id)).toEqual({ series_id: sid, series_position: 1 });
	});

	it("names the series in the post's detail, and finds a series beyond the first 20 of the options box by what is typed", async () => {
		const w = await world();
		const { client } = await make(w, "editor@example.test", { title: "Bộ số 00" });
		let last = "";
		for (let n = 1; n <= 24; n++) last = ((await client.call("POST", "series", { title: `Bộ số ${String(n).padStart(2, "0")}` })).data.id as string);
		const all = await client.call("GET", "series/options");
		expect(all.data.items).toHaveLength(20);
		expect(all.data.items.some((item: Raw) => item.id === last)).toBe(false);
		const found = await client.call("GET", `series/options?q=${encodeURIComponent("số 24")}`);
		expect(found.data.items).toEqual([expect.objectContaining({ id: last, title: "Bộ số 24" })]);
		const made = await client.call("POST", "posts", input({ seriesId: last }));
		expect(made.data.seriesTitle).toBe("Bộ số 24");
		expect((await client.call("GET", `posts/${made.data.id}`)).data.seriesTitle).toBe("Bộ số 24");
		const plain = await client.call("POST", "posts", input());
		expect(plain.data).not.toHaveProperty("seriesTitle");
	});

	it("tells in the post list which series a post is in (the series screen warns before it takes the post from there)", async () => {
		const w = await world();
		const { client, created } = await make(w);
		const sid = created.data.id as string;
		await client.call("PUT", `series/${sid}/parts`, { version: 1, postIds: ["p1"] });
		const list = await client.call("GET", `posts?section=tri-tue-phat-phap&pageSize=50`);
		const rowOf = (id: string) => (list.data.rows ?? list.data.items ?? list.data).find((item: Raw) => item.id === id);
		expect(rowOf("p1")).toMatchObject({ seriesId: sid, seriesTitle: "Giảng Giải Kinh Dược Sư" });
		expect(rowOf("p2")).toMatchObject({ seriesId: null, seriesTitle: null });
		await client.call("DELETE", `series/${sid}`);
		const after = await client.call("GET", `posts?section=tri-tue-phat-phap&pageSize=50`);
		expect((after.data.rows ?? after.data.items ?? after.data).find((item: Raw) => item.id === "p1")).toMatchObject({ seriesId: null });
	});

	it("a copy of a post is not another part of the series", async () => {
		const w = await world();
		const { client, created: series } = await make(w);
		const made = await client.call("POST", "posts", input({ seriesId: series.data.id, seriesPosition: 1 }));
		const copy = await client.call("POST", `posts/${made.data.id}/duplicate`);
		expect(copy.status, JSON.stringify(copy.json)).toBe(200);
		expect(copy.data).toMatchObject({ seriesId: null, seriesPosition: 0 });
	});
});

describe("migration 0006 for roles that already exist in the database", () => {
	it("gives page rights at the level a role has on home and series rights at the level it has on posts (not 'own')", async () => {
		const w = await world();
		const sql = readFileSync("migrations/0006_trang-tri-tue-bo-bai.sql", "utf8").split("--> statement-breakpoint").slice(-2).join("\n");
		w.raw.prepare("INSERT INTO role (id, name, description, is_system, created_at, updated_at) VALUES ('role-old', 'Vai cũ', '', 0, '2026', '2026')").run();
		const grant = w.raw.prepare("INSERT INTO role_permission (role_id, module, action, scope) VALUES ('role-old', ?, ?, ?)");
		for (const action of ["view", "update"]) grant.run("home", action, "all");
		for (const action of ["view", "create", "delete"]) grant.run("posts", action, "all");
		grant.run("posts", "update", "own");
		w.raw.prepare("DELETE FROM role_permission WHERE module IN ('pageTriTue', 'series')").run();
		w.raw.exec(sql);
		const rights = (module: string) => rows(w, "SELECT role_id, action, scope FROM role_permission WHERE role_id = 'role-old' AND module = ? ORDER BY action", module);
		expect(rights("pageTriTue")).toEqual([{ role_id: "role-old", action: "update", scope: "all" }, { role_id: "role-old", action: "view", scope: "all" }]);
		expect(rights("series").map((r) => r.action)).toEqual(["create", "delete", "view"]);
		// Running it twice adds nothing.
		w.raw.exec(sql);
		expect(rights("series")).toHaveLength(3);
		// The sample role Author may create posts but only looks at series.
		const author = rows(w, "SELECT module, action FROM role_permission WHERE role_id = 'role-author' AND module IN ('pageTriTue', 'series') ORDER BY module");
		expect(author).toEqual([{ module: "pageTriTue", action: "view" }, { module: "series", action: "view" }]);
	});
});
