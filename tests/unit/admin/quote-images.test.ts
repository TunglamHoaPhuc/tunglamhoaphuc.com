import { describe, expect, it } from "vitest";
import { count, specialWorld } from "../helpers/specialWorld";

type Raw = Record<string, unknown>;

async function world() {
	const w = await specialWorld();
	return { w, editor: await w.as("editor@example.test"), author: await w.as("author@example.test"), root: await w.as("root@example.test") };
}
const rows = (w: Awaited<ReturnType<typeof specialWorld>>) => w.raw.prepare("SELECT id, title, media_id, position FROM quote_image ORDER BY position, id").all() as Raw[];

describe("quote images: who may do what", () => {
	it("lets an author look but not change anything", async () => {
		const { w, editor, author } = await world();
		const made = await editor.call("POST", "quote-images", { mediaId: "media-1", title: "A" });
		expect(made.status, JSON.stringify(made.json)).toBe(200);
		expect((await author.call("GET", "quote-images")).status).toBe(200);
		expect((await author.call("POST", "quote-images", { mediaId: "media-2" })).status).toBe(403);
		expect((await author.call("PUT", "quote-images", { ids: [made.data.id] })).status).toBe(403);
		expect((await author.call("PATCH", `quote-images/${made.data.id}`, { title: "B" })).status).toBe(403);
		expect((await author.call("DELETE", `quote-images/${made.data.id}`)).status).toBe(403);
		expect(rows(w)).toHaveLength(1);
		expect(rows(w)[0].title).toBe("A");
	});
});

describe("quote images: add, edit, order, delete", () => {
	it("adds pictures at the end with audit entry and picture usage, and lists them in order with their address", async () => {
		const { w, editor } = await world();
		const first = await editor.call("POST", "quote-images", { mediaId: "media-1", title: "  Đừng bỏ cuộc " });
		const second = await editor.call("POST", "quote-images", { mediaId: "media-2" });
		expect(first.data).toMatchObject({ title: "Đừng bỏ cuộc", mediaId: "media-1", position: 0, missing: false });
		expect(first.data.url).toContain("media-1");
		expect(second.data).toMatchObject({ title: "", mediaId: "media-2", position: 1 });
		const list = await editor.call("GET", "quote-images");
		expect(list.data.images.map((item: { mediaId: string }) => item.mediaId)).toEqual(["media-1", "media-2"]);
		expect(list.data.max).toBe(60);
		expect(w.raw.prepare("SELECT media_id, field FROM media_usage WHERE entity_type = 'quote_image' AND entity_id = ?").get(first.data.id)).toEqual({ media_id: "media-1", field: "image" });
		const log = w.raw.prepare("SELECT user_email, data_after FROM audit_log WHERE action = 'quote_image.create' AND entity_id = ?").get(first.data.id) as { user_email: string; data_after: string };
		expect(log.user_email).toBe("editor@example.test");
		expect(JSON.parse(log.data_after)).toMatchObject({ mediaId: "media-1", title: "Đừng bỏ cuộc" });
	});

	it("refuses the same picture twice, a picture not in the library, a trashed one and a long title", async () => {
		const { w, editor } = await world();
		await editor.call("POST", "quote-images", { mediaId: "media-1" });
		const twice = await editor.call("POST", "quote-images", { mediaId: "media-1" });
		expect(twice.status).toBe(409);
		expect(twice.error.fields.mediaId).toBeTruthy();
		const unknown = await editor.call("POST", "quote-images", { mediaId: "khong-co" });
		expect(unknown.status).toBe(400);
		expect(unknown.error.fields.mediaId).toBeTruthy();
		w.raw.prepare("UPDATE media SET deleted_at = '2026-02-01' WHERE id = 'media-3'").run();
		expect((await editor.call("POST", "quote-images", { mediaId: "media-3" })).status).toBe(400);
		const long = await editor.call("POST", "quote-images", { mediaId: "media-2", title: "x".repeat(201) });
		expect(long.status).toBe(400);
		expect((await editor.call("POST", "quote-images", { mediaId: "media-2", title: "x".repeat(200) })).status).toBe(200);
		expect((await editor.call("POST", "quote-images", {})).status).toBe(400);
		expect(rows(w)).toHaveLength(2);
	});

	it("stops at 60 pictures", async () => {
		const { w, editor } = await world();
		const media = w.raw.prepare("INSERT INTO media (id, r2_key, filename, mime, created_at) VALUES (?, ?, ?, 'image/png', '2026-01-01')");
		const slide = w.raw.prepare("INSERT INTO quote_image (id, title, media_id, position) VALUES (?, '', ?, ?)");
		for (let n = 10; n < 70; n++) {
			media.run(`m-${n}`, `cms/m-${n}/v1/a.png`, `a${n}.png`);
			slide.run(`q-${n}`, `m-${n}`, n);
		}
		expect(count(w.raw, "quote_image")).toBe(60);
		const over = await editor.call("POST", "quote-images", { mediaId: "media-1" });
		expect(over.status).toBe(400);
		expect(over.error.fields.mediaId).toContain("60");
	});

	it("changes only the title of one picture, and logs before and after", async () => {
		const { w, editor } = await world();
		const made = await editor.call("POST", "quote-images", { mediaId: "media-1", title: "Cũ" });
		await editor.call("POST", "quote-images", { mediaId: "media-2", title: "Khác" });
		const before = rows(w);
		const saved = await editor.call("PATCH", `quote-images/${made.data.id}`, { title: "Mới" });
		expect(saved.status).toBe(200);
		expect(saved.data.title).toBe("Mới");
		const after = rows(w);
		expect(after.map((row) => ({ ...row, title: "" }))).toEqual(before.map((row) => ({ ...row, title: "" })));
		expect(after[0].title).toBe("Mới");
		expect(after[1].title).toBe("Khác");
		const log = w.raw.prepare("SELECT data_before, data_after FROM audit_log WHERE action = 'quote_image.update'").get() as { data_before: string; data_after: string };
		expect(JSON.parse(log.data_before)).toEqual({ title: "Cũ" });
		expect(JSON.parse(log.data_after)).toEqual({ title: "Mới" });
		expect((await editor.call("PATCH", `quote-images/${made.data.id}`, { title: "y".repeat(201) })).status).toBe(400);
		expect((await editor.call("PATCH", "quote-images/khong-co", { title: "A" })).status).toBe(404);
	});

	it("replaces the picture in the same place: id, position and title stay; usage and audit follow; a picture already there, a missing or a trashed one are refused", async () => {
		const { w, editor } = await world();
		const a = await editor.call("POST", "quote-images", { mediaId: "media-1", title: "Một" });
		const b = await editor.call("POST", "quote-images", { mediaId: "media-2", title: "Hai" });
		const swapped = await editor.call("PATCH", `quote-images/${a.data.id}`, { mediaId: "media-3" });
		expect(swapped.status, JSON.stringify(swapped.json)).toBe(200);
		expect(swapped.data).toMatchObject({ id: a.data.id, title: "Một", mediaId: "media-3", position: 0 });
		expect(rows(w).map((row) => [row.id, row.media_id, row.position])).toEqual([[a.data.id, "media-3", 0], [b.data.id, "media-2", 1]]);
		expect(w.raw.prepare("SELECT media_id FROM media_usage WHERE entity_type = 'quote_image' AND entity_id = ?").all(a.data.id)).toEqual([{ media_id: "media-3" }]);
		const log = w.raw.prepare("SELECT data_before, data_after FROM audit_log WHERE action = 'quote_image.update' AND entity_id = ?").get(a.data.id) as { data_before: string; data_after: string };
		expect(JSON.parse(log.data_before)).toMatchObject({ mediaId: "media-1" });
		expect(JSON.parse(log.data_after)).toMatchObject({ mediaId: "media-3", title: "Một" });
		const twice = await editor.call("PATCH", `quote-images/${a.data.id}`, { mediaId: "media-2" });
		expect(twice.status).toBe(409);
		expect((await editor.call("PATCH", `quote-images/${a.data.id}`, { mediaId: "khong-co" })).status).toBe(400);
		w.raw.prepare("UPDATE media SET deleted_at = '2026-02-01' WHERE id = 'media-1'").run();
		expect((await editor.call("PATCH", `quote-images/${a.data.id}`, { mediaId: "media-1" })).status).toBe(400);
		expect((await editor.call("PATCH", `quote-images/${a.data.id}`, {})).status).toBe(400);
		expect(rows(w)[0].media_id).toBe("media-3");
	});

	it("saves a new order as positions 0..n, refuses a list that is not exactly the pictures there are, and logs it", async () => {
		const { w, editor } = await world();
		const a = (await editor.call("POST", "quote-images", { mediaId: "media-1" })).data.id as string;
		const b = (await editor.call("POST", "quote-images", { mediaId: "media-2" })).data.id as string;
		const c = (await editor.call("POST", "quote-images", { mediaId: "media-3" })).data.id as string;
		const done = await editor.call("PUT", "quote-images", { ids: [c, a, b] });
		expect(done.status, JSON.stringify(done.json)).toBe(200);
		expect(done.data.images.map((item: { id: string }) => item.id)).toEqual([c, a, b]);
		expect(rows(w).map((row) => [row.id, row.position])).toEqual([[c, 0], [a, 1], [b, 2]]);
		expect((await editor.call("PUT", "quote-images", { ids: [c, a] })).status).toBe(409); // one missing
		expect((await editor.call("PUT", "quote-images", { ids: [c, a, b, "x"] })).status).toBe(409); // one more
		expect((await editor.call("PUT", "quote-images", { ids: [c, a, a] })).status).toBe(400); // twice
		expect(rows(w).map((row) => row.id)).toEqual([c, a, b]);
		const log = w.raw.prepare("SELECT data_before, data_after FROM audit_log WHERE action = 'quote_image.reorder'").get() as { data_before: string; data_after: string };
		expect(JSON.parse(log.data_before).ids).toEqual([a, b, c]);
		expect(JSON.parse(log.data_after).ids).toEqual([c, a, b]);
	});

	it("deletes for good, drops the picture usage and keeps what it was in the audit log", async () => {
		const { w, editor } = await world();
		const a = (await editor.call("POST", "quote-images", { mediaId: "media-1", title: "Một" })).data.id as string;
		const b = (await editor.call("POST", "quote-images", { mediaId: "media-2" })).data.id as string;
		expect((await editor.call("DELETE", `quote-images/${a}`)).status).toBe(204);
		expect(rows(w).map((row) => row.id)).toEqual([b]);
		expect(count(w.raw, "media_usage", `entity_type = 'quote_image' AND entity_id = '${a}'`)).toBe(0);
		expect(count(w.raw, "media_usage", `entity_type = 'quote_image' AND entity_id = '${b}'`)).toBe(1);
		const log = w.raw.prepare("SELECT data_before FROM audit_log WHERE action = 'quote_image.delete' AND entity_id = ?").get(a) as { data_before: string };
		expect(JSON.parse(log.data_before)).toMatchObject({ title: "Một", mediaId: "media-1" });
		expect((await editor.call("DELETE", `quote-images/${a}`)).status).toBe(404);
		// the picture can be added again once it is gone
		expect((await editor.call("POST", "quote-images", { mediaId: "media-1" })).status).toBe(200);
	});

	it("never touches the quotes, month themes or the media rows", async () => {
		const { w, editor } = await world();
		const snap = () => JSON.stringify([w.raw.prepare("SELECT * FROM quote").all(), w.raw.prepare("SELECT * FROM month_theme").all(), w.raw.prepare("SELECT * FROM media ORDER BY id").all()]);
		const before = snap();
		const a = (await editor.call("POST", "quote-images", { mediaId: "media-1" })).data.id as string;
		await editor.call("PATCH", `quote-images/${a}`, { title: "T" });
		await editor.call("PUT", "quote-images", { ids: [a] });
		await editor.call("DELETE", `quote-images/${a}`);
		expect(snap()).toBe(before);
	});
});
