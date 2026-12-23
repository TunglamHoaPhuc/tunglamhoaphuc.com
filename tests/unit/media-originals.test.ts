import { describe, expect, it } from "vitest";
import { applyMigrations, openDatabase } from "../../src/db/nodeSqlite";
import {
	buildBatches,
	buildPlan,
	findResized,
	foldersOf,
	keysOf,
	listFolders,
	objectKey,
	parseArgs,
	parseResized,
	parseRows,
	readManifests,
	refusal,
	verdict,
	type Listing,
	type MediaRow,
	type Planned,
} from "../../scripts/media-originals";

const DIR = "tunglamhoaphuc-com/wp-content/uploads/2025/12";
const media = (id: string, key: string | null, more: Partial<MediaRow> = {}): MediaRow => ({
	id, r2_key: key, url: null, filename: (key ?? more.url ?? "").split("/").pop()!, width: null, height: null, size_bytes: null, checksum: null, ...more,
});
const listing = (...keys: string[]): Listing => new Map(keys.map((key) => [key, { size: 1000, etag: `etag:${key}` }]));
const manifest = (key: string, W: number, H: number, { status = "written", etag = `etag:${key}`, bytes = 218061 } = {}) =>
	[{ type: "image", key, W, H, bytes, etag }, { type: "variant", key, step: "640", format: "avif", status }].map((line) => JSON.stringify(line)).join("\n");

describe("parseResized", () => {
	it("takes the size and the possible originals from a WordPress copy's name", () => {
		expect(parseResized(`${DIR}/1-3-668x444.jpg`)).toEqual({ w: 668, h: 444, originals: [`${DIR}/1-3.jpg`, `${DIR}/1-3-scaled.jpg`] });
		expect(parseResized("a/X-300X200.JPG")).toBeNull(); // WordPress writes a small x
		expect(parseResized("a/b-300x200.JPG")?.originals[0]).toBe("a/b.JPG");
	});

	it("leaves names alone that only look alike", () => {
		for (const name of ["a/1-3.jpg", "a/21-2-512x341-1.jpg", "a/668x444.jpg", "a/-668x444.jpg", "a/b-1x1.jpg", "a/b-668x444.pdf", "a/b-668x444.jpg?x=1"]) expect(parseResized(name), name).toBeNull();
	});
});

describe("objectKey", () => {
	it("gives the key in the bucket, decoded the way the /anh-goc/ route reads it", () => {
		expect(objectKey("r2_key", `${DIR}/1.jpg`)).toBe(`s2-cnv03/${DIR}/1.jpg`);
		expect(objectKey("r2_key", "a/K%E1%BB%B7-ni%E1%BB%87m.jpg")).toBe("s2-cnv03/a/Kỷ-niệm.jpg");
		expect(objectKey("r2_key", "a/100%.jpg")).toBe("s2-cnv03/a/100%.jpg");
		expect(objectKey("url", "https://admin.tunglamhoaphuc.com/wp-content/uploads/2026/07/a.jpg")).toBe("wordpress/2026/07/a.jpg");
		expect(objectKey("url", "https://scontent.fhan3-1.fna.fbcdn.net/v/a.jpg")).toBeNull();
	});
});

describe("findResized", () => {
	it("says why a row with a size in its name is left alone", () => {
		const { resized, skipped } = findResized([
			media("ok", `${DIR}/1-668x444.jpg`),
			media("plain", `${DIR}/1.jpg`),
			media("cms", "cms/m/v1/poster-1200x800.webp"),
			media("fb", null, { url: "https://example.com/a-600x600.jpg" }),
			media("gif", `${DIR}/x-300x200.gif`),
			media("old-wp", null, { url: "https://admin.tunglamhoaphuc.com/wp-content/uploads/2019/07/a-668x444.jpg" }),
			media("new-wp", null, { url: "https://admin.tunglamhoaphuc.com/wp-content/uploads/2026/07/a-668x444.jpg" }),
		]);
		expect(resized.map((item) => item.row.id)).toEqual(["ok", "new-wp"]);
		expect(skipped.map((item) => item.id)).toEqual(["cms", "fb", "gif", "old-wp"]);
		expect(skipped[3].reason).toContain("VARIANT_PREFIXES");
		expect(foldersOf(resized)).toEqual([`s2-cnv03/${DIR}/`, "wordpress/2026/07/"]);
	});
});

describe("buildPlan", () => {
	it("keeps originals R2 lacks apart, with the address to copy them from, and prefers the plain name to -scaled", () => {
		const plan = buildPlan(
			[media("a", `${DIR}/a-668x444.jpg`), media("b", `${DIR}/b-668x444.jpg`), media("c", `${DIR}/c-668x444.jpg`)],
			listing(`s2-cnv03/${DIR}/a.jpg`, `s2-cnv03/${DIR}/a-scaled.jpg`, `s2-cnv03/${DIR}/b-scaled.jpg`),
			[],
			"test",
		);
		expect(plan.rows.map((row) => row.to)).toEqual([`${DIR}/a.jpg`, `${DIR}/b-scaled.jpg`]);
		expect(plan.missing).toEqual([{ id: "c", from: `${DIR}/c-668x444.jpg`, object: `s2-cnv03/${DIR}/c.jpg`, source: `https://s2-cnv03.s3.us-east-005.backblazeb2.com/${DIR}/c.jpg` }]);
		expect(keysOf(plan)).toEqual([`s2-cnv03/${DIR}/a.jpg`, `s2-cnv03/${DIR}/b-scaled.jpg`]);
	});

	it("reports rows that end on one original, and the albums that would show it twice", () => {
		const plan = buildPlan(
			[media("small", `${DIR}/a-300x200.jpg`), media("big", `${DIR}/a-668x444.jpg`), media("full", `${DIR}/a.jpg`), media("other", `${DIR}/b-668x444.jpg`)],
			listing(`s2-cnv03/${DIR}/a.jpg`, `s2-cnv03/${DIR}/b.jpg`),
			[
				{ album_id: "one", position: 0, media_id: "small" },
				{ album_id: "one", position: 4, media_id: "full" },
				{ album_id: "two", position: 0, media_id: "big" },
				{ album_id: "three", position: 0, media_id: "other" },
				{ album_id: "three", position: 1, media_id: "other" },
				{ album_id: "four", position: 0, media_id: "big" },
				{ album_id: "four", position: 1, media_id: "big" },
			],
			"test",
		);
		expect(plan.shared).toEqual([{ to: `s2-cnv03/${DIR}/a.jpg`, ids: ["small", "big", "full"] }]);
		expect(plan.albumTwins).toEqual([{ albumId: "one", to: `s2-cnv03/${DIR}/a.jpg`, positions: [0, 4], ids: ["small", "full"] }]);
		expect(keysOf(plan)).toHaveLength(2);
	});
});

describe("listFolders", () => {
	it("goes on after a short page and leaves the variants out", async () => {
		const pages: Record<string, { key: string; size: number; etag: string }[]> = {
			"": [{ key: "f/a.jpg", size: 1, etag: "1" }, { key: "f/a.jpg@160.avif", size: 1, etag: "2" }],
			"f/a.jpg@160.avif": [{ key: "f/b.jpg", size: 2, etag: "3" }],
		};
		expect([...(await listFolders(["f/"], async (_folder, after) => pages[after] ?? [])).keys()]).toEqual(["f/a.jpg", "f/b.jpg"]);
	});
});

describe("refusal", () => {
	const key = `s2-cnv03/${DIR}/a.jpg`;
	const item: Planned = { row: media("a", `${DIR}/a-668x444.jpg`), column: "r2_key", from: `${DIR}/a-668x444.jpg`, to: `${DIR}/a.jpg`, object: key, etag: `etag:${key}`, bytes: 1, w: 668, h: 444 };
	const judge = (text: string) => refusal(item, readManifests([text]).get(key));

	it("accepts a larger original of the same shape with a variant in the bucket", () => {
		expect(judge(manifest(key, 1500, 998))).toBeNull();
		expect(judge(manifest(key, 1500, 998, { status: "exists" }))).toBeNull();
	});

	it("refuses everything that is not certain", () => {
		expect(refusal(item, undefined)).toContain("no manifest line");
		expect(judge(manifest(key, 0, 0))).toContain("unknown");
		expect(judge(manifest(key, 668, 444))).toContain("not larger");
		expect(judge(manifest(key, 1500, 1500))).toContain("shape differs");
		expect(judge(manifest(key, 998, 1500))).toContain("shape differs");
		expect(judge(manifest(key, 1500, 998, { etag: "local" }))).toContain("another file");
		for (const status of ["would-write", "gate", "bigger", "error"]) expect(judge(manifest(key, 1500, 998, { status })), status).toContain("no variant");
	});

	it("judges the last run of a picture: a failed one refuses, a good one after it accepts, half a line is ignored", () => {
		const good = manifest(key, 1500, 998);
		const failed = `${good}\n${JSON.stringify({ type: "error", key, message: "put" })}`;
		expect(judge(failed)).toContain("part-way");
		expect(judge(`${failed}\n${good}\n{"type":"vari`)).toBeNull();
	});
});

describe("the SQL, on the real schema", () => {
	const rows = [
		media("plain", `${DIR}/a-668x444.jpg`),
		media("quoted", `${DIR}/o'b-668x444.jpg`, { filename: "Tên riêng", width: 668, height: 444, size_bytes: 9, checksum: "old" }),
		media("crop", `${DIR}/c-300x300.jpg`),
		media("wp", null, { url: "https://admin.tunglamhoaphuc.com/wp-content/uploads/2026/07/w-668x444.jpg" }),
		media("gone", `${DIR}/gone-668x444.jpg`),
	];
	const objects = [`s2-cnv03/${DIR}/a.jpg`, `s2-cnv03/${DIR}/o'b.jpg`, `s2-cnv03/${DIR}/c.jpg`, "wordpress/2026/07/w.jpg"];
	const plan = buildPlan(rows, listing(...objects), [], "test");
	const batches = buildBatches(plan, readManifests([objects.map((key) => manifest(key, 1500, 998)).join("\n")]), 2);

	function world() {
		const db = openDatabase();
		applyMigrations(db);
		for (const row of rows) {
			db.prepare("INSERT INTO media (id, r2_key, url, filename, width, height, size_bytes, checksum) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(row.id, row.r2_key, row.url, row.filename, row.width, row.height, row.size_bytes, row.checksum);
		}
		const all = () => db.prepare("SELECT * FROM media ORDER BY id").all();
		const send = (files: { sql: string }[][]) => files.forEach((file) => file.forEach(({ sql }) => db.exec(sql)));
		const logged = () => Number(db.prepare("SELECT COUNT(*) AS n FROM audit_log").get()!.n);
		return { db, all, send, logged };
	}

	it("switches only the sure rows and lists the others with a reason", () => {
		const { db, send } = world();
		expect(batches.apply.map((batch) => batch.length)).toEqual([3, 2]); // two rows, one row, each with its log line
		expect(batches.skipped.map((item) => item.id).sort()).toEqual(["crop", "gone"]);
		send(batches.apply);
		const get = (id: string) => ({ ...db.prepare("SELECT r2_key, url, filename, width, height, size_bytes, checksum, version, updated_at FROM media WHERE id = ?").get(id) });
		expect(get("plain")).toEqual({ r2_key: `${DIR}/a.jpg`, url: null, filename: "a.jpg", width: 1500, height: 998, size_bytes: 218061, checksum: null, version: 1, updated_at: null });
		expect(get("quoted")).toMatchObject({ r2_key: `${DIR}/o'b.jpg`, filename: "Tên riêng", checksum: null });
		expect(get("wp")).toMatchObject({ r2_key: null, url: "https://admin.tunglamhoaphuc.com/wp-content/uploads/2026/07/w.jpg", width: 1500 });
		expect(get("crop")).toMatchObject({ r2_key: `${DIR}/c-300x300.jpg`, width: null });
	});

	it("can be sent twice, and the rollback puts every column back", () => {
		const { all, send, logged } = world();
		const before = all();
		send(batches.apply);
		const after = all();
		send(batches.apply);
		expect(all()).toEqual(after);
		expect(logged()).toBe(2);
		send(batches.rollback);
		expect(all()).toEqual(before);
		send(batches.rollback);
		expect(all()).toEqual(before);
		expect(logged()).toBe(4);
	});

	it("does not touch a picture an editor replaced before or after the switch", () => {
		const { db, send } = world();
		const replace = (id: string) => db.exec(`UPDATE media SET r2_key = 'cms/${id}/v2/new.jpg', version = 2 WHERE id = '${id}'`);
		const key = (id: string) => db.prepare("SELECT r2_key FROM media WHERE id = ?").get(id)!.r2_key;
		replace("plain");
		send(batches.apply);
		expect(key("plain")).toBe("cms/plain/v2/new.jpg");
		replace("quoted");
		send(batches.rollback);
		expect(key("quoted")).toBe("cms/quoted/v2/new.jpg");
	});
});

describe("the command line", () => {
	it("refuses a misspelt flag instead of running over everything", () => {
		expect(parseArgs(["plan", "--post=post-1", "--out=x"]).args.get("post")).toBe("post-1");
		for (const argv of [[], ["apply"], ["plan", "--pots=post-1"], ["plan", "--post="], ["check", "--out=x"], ["sql", "plan.json"]]) expect(() => parseArgs(argv), argv.join(" ")).toThrow();
	});

	it("reads a plain array and what `cf d1 raw` and `cf d1 query` print", () => {
		const want = [{ id: "a", n: 1 }];
		expect(parseRows(JSON.stringify(want))).toEqual(want);
		expect(parseRows(`note\n${JSON.stringify([{ results: { columns: ["id", "n"], rows: [["a", 1]] }, success: true }])}`)).toEqual(want);
		expect(parseRows(JSON.stringify([{ results: want, success: true }]))).toEqual(want);
		expect(() => parseRows(JSON.stringify([{ results: [], success: false }]))).toThrow();
	});

	it("check fails above the thresholds only", () => {
		const plan = buildPlan([media("a", `${DIR}/a-668x444.jpg`), media("b", `${DIR}/b-668x444.jpg`)], listing(`s2-cnv03/${DIR}/a.jpg`), [], "test");
		expect([verdict(plan, 0, undefined), verdict(plan, 1, undefined), verdict(plan, 1, 0), verdict(plan, 1, 1)]).toEqual([1, 0, 1, 0]);
	});
});
