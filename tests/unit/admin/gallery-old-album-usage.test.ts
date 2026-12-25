// PT-07: migration 0003 filed the pictures of the albums imported from the old site under ('album', <album id>, 'item'), while the gallery of a
// post files its own under ('post_gallery', <post id>, 'album'). A picture taken out of an old album kept the first row and could not be deleted.
import { describe, expect, it } from "vitest";
import { contentWorld, type ContentWorld } from "../helpers/contentWorld";

const entry = (mediaId: string) => ({ mediaId, title: "", caption: "" });
const uses = (w: ContentWorld, mediaId: string) =>
	(w.raw.prepare("SELECT entity_type || '/' || entity_id || '/' || field AS place FROM media_usage WHERE media_id = ? ORDER BY 1").all(mediaId) as { place: string }[]).map((row) => row.place);

/** post-1060 with the album-1 of the import, holding media-a and media-b, with the usage rows the migration wrote. */
async function oldAlbum() {
	const w = await contentWorld();
	w.raw.exec("INSERT INTO album_item (album_id, position, media_id) VALUES ('album-1', 1, 'media-a'), ('album-1', 2, 'media-b')");
	w.raw.exec("INSERT INTO media_usage (media_id, entity_type, entity_id, field) SELECT media_id, 'album', album_id, 'item' FROM album_item");
	return { w, root: await w.as("root@example.test") };
}

describe("a picture taken out of an album imported from the old site", () => {
	it("is no longer in use and can be deleted; those that stay are still in use", async () => {
		const { w, root } = await oldAlbum();
		expect((await root.call("DELETE", "media/media-b")).error.code).toBe("in_use");
		const saved = await root.call("PUT", "posts/post-1060/gallery", { version: 1, items: [entry("media-a")] });
		expect(saved.status, JSON.stringify(saved.json)).toBe(200);
		expect(uses(w, "media-b")).toEqual([]);
		expect(uses(w, "media-a")).toContain("post_gallery/post-1060/album");
		expect((await root.call("DELETE", "media/media-a")).error.code).toBe("in_use");
		expect((await root.call("DELETE", "media/media-b")).status).toBe(204);
	});

	it("stays in use when the text, the cover or another album holds it", async () => {
		const { w, root } = await oldAlbum();
		w.raw.exec("INSERT INTO album (id, title) VALUES ('album-2', '')");
		w.raw.exec("INSERT INTO album_item (album_id, position, media_id) VALUES ('album-2', 1, 'media-b')");
		w.raw.exec("INSERT INTO media_usage (media_id, entity_type, entity_id, field) VALUES ('media-b', 'album', 'album-2', 'item'), ('media-b', 'post', 'post-1060', 'content'), ('media-b', 'post', 'post-1060', 'thumbnail')");
		const saved = await root.call("PUT", "posts/post-1060/gallery", { version: 1, items: [entry("media-a")] });
		expect(saved.status, JSON.stringify(saved.json)).toBe(200);
		expect(uses(w, "media-b")).toEqual(["album/album-2/item", "post/post-1060/content", "post/post-1060/thumbnail"]);
		expect((await root.call("DELETE", "media/media-b")).error.code).toBe("in_use");
	});

	it("is let go of by the next save when it was taken out before this was put right", async () => {
		const { w, root } = await oldAlbum();
		w.raw.exec("DELETE FROM album_item WHERE media_id = 'media-b'");
		await root.call("PUT", "posts/post-1060/gallery", { version: 1, items: [entry("media-a")] });
		expect(uses(w, "media-b")).toEqual([]);
	});

	it("an emptied album lets go of all of them, and a refused save of none", async () => {
		const { w, root } = await oldAlbum();
		expect((await root.call("PUT", "posts/post-1060/gallery", { version: 9, items: [] })).status).toBe(409);
		expect(uses(w, "media-b")).toEqual(["album/album-1/item"]);
		expect((await root.call("PUT", "posts/post-1060/gallery", { version: 1, items: [] })).status).toBe(200);
		expect([...uses(w, "media-a"), ...uses(w, "media-b")]).toEqual([]);
	});
});
