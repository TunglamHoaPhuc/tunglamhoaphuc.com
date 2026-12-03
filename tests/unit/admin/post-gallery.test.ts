import { describe, expect, it } from "vitest";
import { contentWorld, type ContentWorld } from "../helpers/contentWorld";

type Raw = Record<string, unknown>;
const row = (w: ContentWorld, sql: string, ...args: (string | number | null)[]) => w.raw.prepare(sql).get(...args) as Raw | undefined;
const rows = (w: ContentWorld, sql: string, ...args: (string | number | null)[]) => w.raw.prepare(sql).all(...args) as Raw[];

/** The seeded roles have no postGallery rights yet (another task adds them): give the roles used here the view and update rights. */
function grant(w: ContentWorld, roleId: string) {
	for (const action of ["view", "update"]) w.raw.prepare("INSERT OR IGNORE INTO role_permission (role_id, module, action, scope) VALUES (?, 'postGallery', ?, 'all')").run(roleId, action);
}

const entry = (mediaId: string, title = "", caption = "") => ({ mediaId, title, caption });

async function newPost(w: ContentWorld, email: string) {
	const client = await w.as(email);
	const created = await client.call("POST", "posts", { title: "Khóa tu mùa hè", section: "dong-chay-hoang-phap", categoryId: "post:dong-chay-hoang-phap:cong-tu" });
	expect(created.status, JSON.stringify(created.json)).toBe(200);
	return { client, post: created.data };
}

describe("post gallery", () => {
	it("makes an album for a post without one and sets gallery_count", async () => {
		const w = await contentWorld();
		const root = await w.as("root@example.test");
		const { post } = await newPost(w, "root@example.test");
		const before = await root.call("GET", `posts/${post.id}/gallery`);
		expect(before.data).toMatchObject({ postId: post.id, albumId: null, version: 1, items: [], canUpdate: true });
		const saved = await root.call("PUT", `posts/${post.id}/gallery`, { version: 1, items: [entry("media-a", "Hoa sen", "Chú thích")] });
		expect(saved.status, JSON.stringify(saved.json)).toBe(200);
		expect(saved.data.version).toBe(2);
		expect(saved.data.albumId).toBeTruthy();
		expect(saved.data.items[0]).toMatchObject({ mediaId: "media-a", title: "Hoa sen", caption: "Chú thích" });
		expect(saved.data.items[0].url).toContain("cms/media-a/v2/sen.webp");
		expect(typeof saved.data.items[0].thumbUrl).toBe("string");
		expect(row(w, "SELECT album_id, gallery_count, version FROM post WHERE id = ?", post.id)).toEqual({ album_id: saved.data.albumId, gallery_count: 1, version: 2 });
		expect(row(w, "SELECT COUNT(*) AS n FROM album WHERE id = ?", saved.data.albumId)).toEqual({ n: 1 });
	});

	it("keeps the order and replaces the whole list, on an existing album too", async () => {
		const w = await contentWorld();
		const root = await w.as("root@example.test");
		const first = await root.call("PUT", "posts/post-1060/gallery", { version: 1, items: [entry("media-b", "B"), entry("media-a", "A")] });
		expect(first.status, JSON.stringify(first.json)).toBe(200);
		expect(first.data.albumId).toBe("album-1");
		expect(rows(w, "SELECT position, media_id, title FROM album_item WHERE album_id = 'album-1' ORDER BY position").map((r) => r.media_id)).toEqual(["media-b", "media-a"]);
		const second = await root.call("PUT", "posts/post-1060/gallery", { version: first.data.version, items: [entry("media-a", "Mới")] });
		expect(second.data.items.map((i: Raw) => i.mediaId)).toEqual(["media-a"]);
		expect(row(w, "SELECT COUNT(*) AS n FROM album_item WHERE album_id = 'album-1'")).toEqual({ n: 1 });
		expect(row(w, "SELECT gallery_count FROM post WHERE id = 'post-1060'")).toEqual({ gallery_count: 1 });
	});

	it("answers 409 conflict for an old version", async () => {
		const w = await contentWorld();
		const root = await w.as("root@example.test");
		const stale = await root.call("PUT", "posts/post-1060/gallery", { version: 5, items: [entry("media-a")] });
		expect(stale.status).toBe(409);
		expect(stale.error.code).toBe("conflict");
	});

	it("answers 400 for a missing or deleted picture, a repeat, or more than 300", async () => {
		const w = await contentWorld();
		const root = await w.as("root@example.test");
		for (const items of [[entry("khong-co")], [entry("media-gone")], [entry("media-a"), entry("media-a")], Array.from({ length: 301 }, (_, i) => entry(`m-${i}`))]) {
			const res = await root.call("PUT", "posts/post-1060/gallery", { version: 1, items });
			expect(res.status, JSON.stringify(res.json)).toBe(400);
			expect(res.error.code).toBe("invalid");
			expect(res.error.fields.items).toBeTruthy();
		}
		expect(row(w, "SELECT version FROM post WHERE id = 'post-1060'")).toEqual({ version: 1 });
	});

	it("records post_gallery usage that survives a PATCH of the post", async () => {
		const w = await contentWorld();
		const root = await w.as("root@example.test");
		const saved = await root.call("PUT", "posts/post-1060/gallery", { version: 1, items: [entry("media-a"), entry("media-b")] });
		expect(rows(w, "SELECT media_id FROM media_usage WHERE entity_type = 'post_gallery' AND entity_id = 'post-1060' AND field = 'album' ORDER BY media_id").map((r) => r.media_id)).toEqual(["media-a", "media-b"]);
		const patched = await root.call("PATCH", "posts/post-1060", { version: saved.data.version, title: "Lễ Vu Lan 2" });
		expect(patched.status, JSON.stringify(patched.json)).toBe(200);
		expect(rows(w, "SELECT media_id FROM media_usage WHERE entity_type = 'post_gallery' AND entity_id = 'post-1060'")).toHaveLength(2);
	});

	it("lets a person with update:own change only their own post's gallery", async () => {
		const w = await contentWorld();
		grant(w, "role-author");
		const { client: author, post } = await newPost(w, "author@example.test");
		const mine = await author.call("PUT", `posts/${post.id}/gallery`, { version: 1, items: [entry("media-a")] });
		expect(mine.status, JSON.stringify(mine.json)).toBe(200);
		const other = await w.as("author2@example.test");
		const denied = await other.call("PUT", `posts/${post.id}/gallery`, { version: 2, items: [entry("media-b")] });
		expect(denied.status).toBe(403);
		const readOnly = await other.call("GET", `posts/${post.id}/gallery`);
		expect(readOnly.data.canUpdate).toBe(false);
		const imported = await author.call("PUT", "posts/post-1060/gallery", { version: 1, items: [entry("media-b")] });
		expect(imported.status).toBe(403);
	});

	it("lets only a publisher change the gallery of a live post", async () => {
		const w = await contentWorld();
		grant(w, "role-author");
		grant(w, "role-editor");
		const { client: author, post } = await newPost(w, "author@example.test");
		const editor = await w.as("editor@example.test");
		const published = await editor.call("POST", `posts/${post.id}/publish`, { version: 1 });
		expect(published.status, JSON.stringify(published.json)).toBe(200);
		const denied = await author.call("PUT", `posts/${post.id}/gallery`, { version: published.data.version, items: [entry("media-a")] });
		expect(denied.status).toBe(403);
		const ok = await editor.call("PUT", `posts/${post.id}/gallery`, { version: published.data.version, items: [entry("media-a")] });
		expect(ok.status, JSON.stringify(ok.json)).toBe(200);
	});

	it("sets gallery_count 0 for an empty list and clears the usage", async () => {
		const w = await contentWorld();
		const root = await w.as("root@example.test");
		const one = await root.call("PUT", "posts/post-1060/gallery", { version: 1, items: [entry("media-a")] });
		const empty = await root.call("PUT", "posts/post-1060/gallery", { version: one.data.version, items: [] });
		expect(empty.status, JSON.stringify(empty.json)).toBe(200);
		expect(empty.data.items).toEqual([]);
		expect(row(w, "SELECT gallery_count FROM post WHERE id = 'post-1060'")).toEqual({ gallery_count: 0 });
		expect(row(w, "SELECT COUNT(*) AS n FROM media_usage WHERE entity_type = 'post_gallery'")).toEqual({ n: 0 });
	});

	it("writes an audit entry post.gallery.update and one revision", async () => {
		const w = await contentWorld();
		const root = await w.as("root@example.test");
		const saved = await root.call("PUT", "posts/post-1060/gallery", { version: 1, items: [entry("media-a")] });
		expect(row(w, "SELECT user_email FROM audit_log WHERE action = 'post.gallery.update' AND entity_id = 'post-1060'")).toEqual({ user_email: "root@example.test" });
		expect(row(w, "SELECT COUNT(*) AS n FROM revision WHERE entity_type = 'post' AND entity_id = 'post-1060' AND version = ?", saved.data.version)).toEqual({ n: 1 });
	});

	it("handles a long list (more than one insert chunk) in order", async () => {
		const w = await contentWorld();
		const insert = w.raw.prepare("INSERT INTO media (id, r2_key, filename, mime, alt, created_at, version) VALUES (?, ?, 'x.webp', 'image/webp', '', '2026', 1)");
		for (let i = 0; i < 60; i++) insert.run(`bulk-${i}`, `cms/bulk-${i}/v1/x.webp`);
		const root = await w.as("root@example.test");
		const ids = Array.from({ length: 60 }, (_, i) => `bulk-${i}`);
		const res = await root.call("PUT", "posts/post-1060/gallery", { version: 1, items: ids.map((id) => entry(id)) });
		expect(res.status, JSON.stringify(res.json)).toBe(200);
		expect(res.data.items.map((i: Raw) => i.mediaId)).toEqual(ids);
	});
});
