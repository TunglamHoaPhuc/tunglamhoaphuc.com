// A save of the picture gallery is a version of its own that keeps only the gallery ({ gallery: { albumId, items } }). Restoring one used to
// change nothing and still answer "restored"; it must put the pictures back and leave the text alone.
import { describe, expect, it } from "vitest";
import { contentWorld, type ContentWorld } from "../helpers/contentWorld";

const entry = (mediaId: string, title = "", caption = "") => ({ mediaId, title, caption });
const POST = "posts/post-1060";
const get = (w: ContentWorld, sql: string) => w.raw.prepare(sql).get() as Record<string, unknown>;
const pictures = (w: ContentWorld) => w.raw.prepare("SELECT i.media_id AS id, i.title, i.caption FROM album_item i JOIN post p ON p.album_id = i.album_id WHERE p.id = 'post-1060' ORDER BY i.position").all();
const uses = (w: ContentWorld, mediaId: string) => w.raw.prepare("SELECT 1 AS yes FROM media_usage WHERE media_id = ? AND entity_type = 'post_gallery' AND entity_id = 'post-1060'").all(mediaId).length;

/** Version 2: b then a; version 3: a alone; version 4: a new title. */
async function world() {
	const w = await contentWorld();
	const root = await w.as("root@example.test");
	expect((await root.call("PUT", `${POST}/gallery`, { version: 1, items: [entry("media-b", "Chùa", "Chú thích"), entry("media-a")] })).status).toBe(200);
	expect((await root.call("PUT", `${POST}/gallery`, { version: 2, items: [entry("media-a")] })).status).toBe(200);
	expect((await root.call("PATCH", POST, { version: 3, title: "Tiêu đề mới" })).status).toBe(200);
	return { w, root };
}

describe("restoring a version of the picture gallery", () => {
	it("puts the pictures back in order with their words, as a new version, and leaves the text alone", async () => {
		const { w, root } = await world();
		const back = await root.call("POST", `${POST}/revisions/2/restore`, { version: 4 });
		expect(back.status, JSON.stringify(back.json)).toBe(200);
		expect(back.data).toMatchObject({ version: 5, title: "Tiêu đề mới", restoredGallery: { count: 2, missing: 0 } });
		expect(pictures(w)).toEqual([{ id: "media-b", title: "Chùa", caption: "Chú thích" }, { id: "media-a", title: "", caption: "" }]);
		expect(get(w, "SELECT title, gallery_count, version FROM post WHERE id = 'post-1060'")).toEqual({ title: "Tiêu đề mới", gallery_count: 2, version: 5 });
		expect(uses(w, "media-b")).toBe(1);
		expect(get(w, "SELECT summary FROM revision WHERE entity_id = 'post-1060' AND version = 5")).toEqual({ summary: "Khôi phục thư viện ảnh của phiên bản 2 (2 ảnh)" });
		// and what it made can itself be restored
		expect((await root.call("POST", `${POST}/revisions/3/restore`, { version: 5 })).status).toBe(200);
		expect(pictures(w)).toHaveLength(1);
		expect((await root.call("POST", `${POST}/revisions/5/restore`, { version: 6 })).status).toBe(200);
		expect(pictures(w)).toHaveLength(2);
	});

	it("puts back an emptied gallery", async () => {
		const { w, root } = await world();
		expect((await root.call("PUT", `${POST}/gallery`, { version: 4, items: [] })).status).toBe(200);
		expect((await root.call("POST", `${POST}/revisions/6/restore`, { version: 5 })).status).toBe(404);
		expect((await root.call("POST", `${POST}/revisions/2/restore`, { version: 5 })).status).toBe(200);
		expect(pictures(w)).toHaveLength(2);
		expect((await root.call("POST", `${POST}/revisions/5/restore`, { version: 6 })).status).toBe(200);
		expect(pictures(w)).toEqual([]);
	});

	it("leaves out a picture deleted since and says how many; refuses when none is left", async () => {
		const { w, root } = await world();
		w.raw.exec("UPDATE media SET deleted_at = '2026-01-01T00:00:00Z' WHERE id = 'media-b'");
		const back = await root.call("POST", `${POST}/revisions/2/restore`, { version: 4 });
		expect(back.data).toMatchObject({ restoredGallery: { count: 1, missing: 1 } });
		expect(pictures(w)).toEqual([{ id: "media-a", title: "", caption: "" }]);
		w.raw.exec("UPDATE media SET deleted_at = '2026-01-01T00:00:00Z' WHERE id = 'media-a'");
		const none = await root.call("POST", `${POST}/revisions/2/restore`, { version: 5 });
		expect(none.status).toBe(409);
		expect(get(w, "SELECT version FROM post WHERE id = 'post-1060'")).toEqual({ version: 5 });
	});

	it("needs the gallery right and the current version", async () => {
		const { w, root } = await world();
		expect((await root.call("POST", `${POST}/revisions/2/restore`, { version: 3 })).status).toBe(409);
		w.raw.exec("DELETE FROM role_permission WHERE module = 'postGallery' AND action = 'update'");
		const editor = await w.as("editor@example.test");
		expect((await editor.call("POST", `${POST}/revisions/2/restore`, { version: 4 })).status).toBe(403);
		expect(pictures(w)).toHaveLength(1);
	});

	it("the history tells the versions of the gallery from those of the text", async () => {
		const { root } = await world();
		const list = await root.call("GET", `${POST}/revisions`);
		expect(list.data.map((item: { version: number; gallery?: boolean }) => [item.version, !!item.gallery])).toEqual([[4, false], [3, true], [2, true]]);
	});
});
