// Two media rows can share one file: once a resized copy is pointed at its original, another row may hold that original already.
// Replacing or deleting one of the two must leave the file, and its variants, for the other.
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { world, type Seed } from "../helpers/adminWorld";

const SEEDS: Seed[] = [{ id: "root", email: "root@example.test", roleId: "role-super-admin" }];
const KEY = "uploads/2024/05/le-hoi.jpg";

const picture = async (width: number, height: number) => new Uint8Array(await sharp({ create: { width, height, channels: 3, background: "#884422" } }).png().toBuffer());

/** Rows "a" and "b" on the file `key`, which is in the store with one variant. */
async function shared(key: string) {
	const w = await world(SEEDS);
	for (const id of ["a", "b"]) w.raw.prepare("INSERT INTO media (id, r2_key, filename, mime) VALUES (?, ?, 'le-hoi.jpg', 'image/jpeg')").run(id, key);
	const file = { bytes: await picture(20, 10), type: "image/jpeg" };
	w.files.set(key, file as never);
	w.files.set(`${key}@640.webp`, file as never);
	return { w, root: await w.as("root@example.test"), held: () => [w.files.has(key), w.files.has(`${key}@640.webp`)] };
}
const replacement = async () => ({ bytes: await picture(300, 200), name: "moi.png" });

describe("a file two media rows share", () => {
	it("stays when one of them gets another file, and goes when the last one does", async () => {
		const { root, held } = await shared(KEY);
		expect((await root.form("PUT", "media/a/file", await replacement())).status).toBe(200);
		expect(held()).toEqual([true, true]);
		expect((await root.form("PUT", "media/b/file", await replacement())).status).toBe(200);
		expect(held()).toEqual([false, false]);
	});

	it("stays for a row in the trash, which can still be restored", async () => {
		const { w, root, held } = await shared(KEY);
		w.raw.exec("UPDATE media SET deleted_at = '2026-12-01T00:00:00Z' WHERE id = 'b'");
		expect((await root.form("PUT", "media/a/file", await replacement())).status).toBe(200);
		expect(held()).toEqual([true, true]);
	});

	it("stays when one of them is removed from the trash for good, and goes with the last one", async () => {
		const { w, root, held } = await shared("cms/a/v1/le-hoi.jpg");
		w.raw.exec("UPDATE media SET deleted_at = '2026-12-01T00:00:00Z'");
		expect((await root.call("DELETE", "trash/media/a")).status).toBe(204);
		expect(held()).toEqual([true, true]);
		expect((await root.call("DELETE", "trash/media/b")).status).toBe(204);
		expect(held()).toEqual([false, false]);
	});

	it("an imported file (not under cms/) is never removed by the trash, shared or not", async () => {
		const { w, root, held } = await shared(KEY);
		w.raw.exec("UPDATE media SET deleted_at = '2026-12-01T00:00:00Z'");
		for (const id of ["a", "b"]) expect((await root.call("DELETE", `trash/media/${id}`)).status).toBe(204);
		expect(held()).toEqual([true, true]);
	});
});
