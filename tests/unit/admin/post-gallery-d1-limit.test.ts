import { describe, expect, it } from "vitest";
import { contentWorld } from "../helpers/contentWorld";

/** Cloudflare D1 refuses a statement with more than 100 bound values ("too many SQL variables"); node:sqlite takes far more. */
const D1_MAX_VALUES = 100;

describe("post gallery within D1's limit", () => {
	it.each([20, 21, 95, 300])("saves %i pictures without a statement of more than 100 values", async (count) => {
		const w = await contentWorld();
		const root = await w.as("root@example.test");
		const ids = Array.from({ length: count }, (_, i) => `anh-${String(i).padStart(3, "0")}`);
		const add = w.raw.prepare("INSERT INTO media (id, r2_key, mime) VALUES (?, ?, 'image/webp')");
		for (const id of ids) add.run(id, `cms/${id}/v1/a.webp`);

		let most = 0;
		const prepare = w.raw.prepare.bind(w.raw);
		w.raw.prepare = ((sql: string) => {
			most = Math.max(most, sql.split("?").length - 1);
			return prepare(sql);
		}) as typeof w.raw.prepare;
		const saved = await root.call("PUT", "posts/post-1060/gallery", { version: 1, items: ids.map((mediaId, i) => ({ mediaId, title: `Ảnh ${i + 1}`, caption: "" })) });
		w.raw.prepare = prepare;

		expect(saved.status, JSON.stringify(saved.json)).toBe(200);
		expect(most).toBeGreaterThan(0);
		expect(most).toBeLessThanOrEqual(D1_MAX_VALUES);
		const stored = w.raw.prepare("SELECT position, media_id, title FROM album_item WHERE album_id = 'album-1' ORDER BY position").all() as Record<string, unknown>[];
		expect(stored.map((row) => ({ ...row }))).toEqual(ids.map((id, i) => ({ position: i + 1, media_id: id, title: `Ảnh ${i + 1}` })));
		expect(w.raw.prepare("SELECT gallery_count AS n FROM post WHERE id = 'post-1060'").get()).toEqual({ n: count });
	});
});
