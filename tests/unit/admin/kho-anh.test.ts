// Trang Kho Ảnh Tư Liệu: the shared schema and tolerant readers, the service and routes, the rights, migration 0017
// and the form's pure pieces.
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { MODULES, SYSTEM_ROLES } from "../../../src/admin/rbac/catalog";
import { newRow, sortRows, toRows, toValue, wordCount } from "../../../src/components/admin/kho-anh/logic";
import { KHO_ANH_DEFAULTS, khoAnhHeaderSchema, khoAnhMocSchema, readKhoAnh, readKhoAnhHeader, readKhoAnhMoc, readKhoAnhMocTheoNam } from "../../../src/libs/khoAnhSettings";
import { contentWorld, type ContentWorld } from "../helpers/contentWorld";

type Raw = Record<string, unknown>;
const rows = (w: ContentWorld, sql: string) => w.raw.prepare(sql).all() as Raw[];
const stored = (w: ContentWorld, key: string) => {
	const found = w.raw.prepare("SELECT value FROM setting WHERE key = ?").get(key) as { value: string } | undefined;
	return found ? JSON.parse(found.value) : undefined;
};
const usage = (w: ContentWorld, key: string) => rows(w, `SELECT media_id, field FROM media_usage WHERE entity_type = 'setting' AND entity_id = '${key}' ORDER BY field`);

const HEADER = { title: "Kho ảnh", text: "Lời dẫn", imageMediaId: null as string | null, imagePosition: "center 50%" };
const MOC = { year: 2021, label: "Khai sơn", text: "Mô tả", imageMediaId: null as string | null, enabled: true };

describe("schema", () => {
	it("needs a title, takes an empty lead and turns an empty picture id into null", () => {
		expect(khoAnhHeaderSchema.safeParse({ ...HEADER, title: "  " }).success).toBe(false);
		expect(khoAnhHeaderSchema.parse({ ...HEADER, text: "", imageMediaId: "" }).imageMediaId).toBeNull();
	});

	it("stores the mốc oldest first and refuses a repeated or impossible year", () => {
		expect(khoAnhMocSchema.parse([{ ...MOC, year: 2024 }, MOC]).map((item) => item.year)).toEqual([2021, 2024]);
		const twice = khoAnhMocSchema.safeParse([MOC, MOC]);
		expect(twice.success).toBe(false);
		expect(twice.error!.issues[0].path).toEqual([1, "year"]);
		for (const year of [0, 1899, 2101, 2020.5, "2021"]) expect(khoAnhMocSchema.safeParse([{ ...MOC, year }]).success, String(year)).toBe(false);
	});
});

describe("tolerant readers", () => {
	it("give the defaults for nothing, and keep every valid field of a half-bad header", () => {
		for (const raw of [null, undefined, "x", 5, [], {}]) expect(readKhoAnhHeader(raw)).toEqual(KHO_ANH_DEFAULTS.header);
		expect(readKhoAnhHeader({ title: "", text: "Dẫn", imageMediaId: 7, imagePosition: "" })).toEqual({ ...KHO_ANH_DEFAULTS.header, text: "Dẫn" });
	});

	it("drop a mốc with no usable year, blank its bad fields and keep the first of a repeated year", () => {
		const raw = [null, { label: "không năm" }, { ...MOC, year: 2024, label: 5, text: "x".repeat(601), imageMediaId: "" }, MOC, { ...MOC, label: "sau" }];
		expect(readKhoAnhMoc(raw)).toEqual([MOC, { year: 2024, label: "", text: "", imageMediaId: null, enabled: true }]);
		for (const nothing of [null, "x", {}, 3]) expect(readKhoAnhMoc(nothing)).toEqual([]);
	});

	it("give the page the enabled mốc by year", () => {
		const raw = [MOC, { ...MOC, year: 2018, enabled: false }, { year: 2015 }];
		expect(Object.keys(readKhoAnhMocTheoNam(raw))).toEqual(["2015", "2021"]);
		expect(readKhoAnh(null, raw)).toEqual({ header: KHO_ANH_DEFAULTS.header, mocTheoNam: { 2015: { year: 2015, label: "", text: "", imageMediaId: null, enabled: true }, 2021: MOC } });
	});
});

describe("saving", () => {
	it("keeps a draft apart from the live value, publishes it, and logs each write", async () => {
		const w = await contentWorld();
		const ed = await w.as("editor@example.test");
		const saved = await ed.call("PUT", "kho-anh/header", { value: { ...HEADER, imageMediaId: "media-a" } });
		expect(saved.status, JSON.stringify(saved.json)).toBe(200);
		expect(saved.data).toMatchObject({ block: "header", key: "page.kho-anh.header", live: null, hasDraft: true });
		expect(stored(w, "page.kho-anh.header")).toBeUndefined();
		expect(usage(w, "page.kho-anh.header.draft")).toEqual([{ media_id: "media-a", field: "header-image" }]);

		const published = await ed.call("POST", "kho-anh/header/publish", {});
		expect(published.status, JSON.stringify(published.json)).toBe(200);
		expect(stored(w, "page.kho-anh.header")).toMatchObject({ title: "Kho ảnh", imageMediaId: "media-a" });
		expect(stored(w, "page.kho-anh.header.draft")).toBeUndefined();
		expect(usage(w, "page.kho-anh.header.draft")).toEqual([]);
		expect(usage(w, "page.kho-anh.header")).toHaveLength(1);
		expect(rows(w, "SELECT action, entity_id FROM audit_log WHERE action LIKE 'kho_anh.%' ORDER BY action DESC")).toEqual([
			{ action: "kho_anh.save_draft", entity_id: "page.kho-anh.header.draft" },
			{ action: "kho_anh.publish", entity_id: "page.kho-anh.header" },
		]);
	});

	it("drops a draft without touching what is live, and answers 409 when there is none", async () => {
		const w = await contentWorld();
		const ed = await w.as("editor@example.test");
		await ed.call("PUT", "kho-anh/moc", { value: [MOC], publish: true });
		await ed.call("PUT", "kho-anh/moc", { value: [{ ...MOC, label: "nháp" }] });
		expect((await ed.call("DELETE", "kho-anh/moc/draft", {})).status).toBe(200);
		expect(stored(w, "page.kho-anh.moc")).toEqual([MOC]);
		expect(stored(w, "page.kho-anh.moc.draft")).toBeUndefined();
		expect((await ed.call("DELETE", "kho-anh/moc/draft", {})).status).toBe(409);
		expect((await ed.call("POST", "kho-anh/moc/publish", {})).status).toBe(409);
	});

	it("writes nothing for a bad value or a picture that is not in the library, naming the field", async () => {
		const w = await contentWorld();
		const ed = await w.as("editor@example.test");
		const badYear = await ed.call("PUT", "kho-anh/moc", { value: [MOC, { ...MOC, year: 0 }] });
		expect(badYear.status).toBe(400);
		expect(Object.keys(badYear.error!.fields ?? {})).toContain("1.year");
		const gone = await ed.call("PUT", "kho-anh/moc", { value: [{ ...MOC, imageMediaId: "khong-co" }] });
		expect(gone.status).toBe(400);
		expect(Object.keys(gone.error!.fields ?? {})).toEqual(["0.imageMediaId"]);
		expect((await ed.call("PUT", "kho-anh/khac", { value: [] })).status).toBe(404);
		expect(rows(w, "SELECT key FROM setting WHERE key LIKE 'page.kho-anh.%'")).toEqual([]);
		expect(rows(w, "SELECT 1 FROM audit_log WHERE action LIKE 'kho_anh.%'")).toEqual([]);
	});

	it("reads both blocks with picture addresses, and warns about a picture gone since", async () => {
		const w = await contentWorld();
		const ed = await w.as("editor@example.test");
		await ed.call("PUT", "kho-anh/moc", { value: [{ ...MOC, imageMediaId: "media-a" }], publish: true });
		const got = await ed.call("GET", "kho-anh");
		expect(got.status).toBe(200);
		expect(got.data.blocks.map((block: Raw) => block.block)).toEqual(["header", "moc"]);
		expect(got.data.defaults).toEqual(KHO_ANH_DEFAULTS);
		expect(got.data.media["media-a"]).toContain("media-a");
		expect(got.data.warnings).toEqual([]);
		w.raw.prepare("UPDATE media SET deleted_at = '2026-06-01' WHERE id = 'media-a'").run();
		const after = await ed.call("GET", "kho-anh");
		expect(after.data.warnings).toEqual([{ block: "moc", message: expect.stringContaining("Ảnh mốc 2021") }]);
	});

	it("leaves every other setting as it was", async () => {
		const w = await contentWorld();
		const others = () => rows(w, "SELECT key, value FROM setting WHERE key NOT LIKE 'page.kho-anh.%' ORDER BY key");
		const before = others();
		const ed = await w.as("editor@example.test");
		await ed.call("PUT", "kho-anh/header", { value: HEADER });
		await ed.call("PUT", "kho-anh/header", { value: HEADER, publish: true });
		await ed.call("PUT", "kho-anh/moc", { value: [MOC], publish: true });
		expect(others()).toEqual(before);
	});
});

describe("rights", () => {
	it("has its own module; the four sample roles hold what they hold for the home page, or more for the admins", () => {
		expect(MODULES.pageKhoAnh).toBe("Trang Kho Ảnh Tư Liệu");
		const held = (id: string) => [...SYSTEM_ROLES.find((role) => role.id === id)!.grants.keys()].filter((key) => key.startsWith("pageKhoAnh.")).map((key) => key.split(".")[1]);
		expect(held("role-super-admin")).toEqual(["view", "create", "update", "delete", "publish"]);
		expect(held("role-admin")).toEqual(["view", "create", "update", "delete", "publish"]);
		expect(held("role-editor")).toEqual(["view", "update", "publish"]);
		expect(held("role-author")).toEqual(["view"]);
	});

	it("lets an author only look, and someone with update but no publish only keep drafts", async () => {
		const w = await contentWorld();
		const author = await w.as("author@example.test");
		expect((await author.call("GET", "kho-anh")).status).toBe(200);
		expect((await author.call("PUT", "kho-anh/header", { value: HEADER })).status).toBe(403);
		const viewer = await w.as("viewer@example.test");
		expect((await viewer.call("GET", "kho-anh")).status).toBe(403);

		// the author's role is given "update" on this page only: a draft, never the live value
		w.raw.prepare("INSERT INTO role_permission (role_id, module, action, scope) VALUES ('role-author', 'pageKhoAnh', 'update', 'all')").run();
		const drafter = await w.as("author@example.test");
		expect((await drafter.call("PUT", "kho-anh/header", { value: HEADER })).status).toBe(200);
		expect((await drafter.call("PUT", "kho-anh/header", { value: HEADER, publish: true })).status).toBe(403);
		expect((await drafter.call("POST", "kho-anh/header/publish", {})).status).toBe(403);
		expect((await drafter.call("PUT", "tri-tue/header", { value: {} })).status).toBe(403);
		expect(stored(w, "page.kho-anh.header")).toBeUndefined();
	});
});

describe("migration 0017", () => {
	const FILE = "0017_trang-kho-anh-quyen.sql";

	it("gives the roles in the database what they have on the home page, only adding rows, and runs twice", () => {
		const db = new DatabaseSync(":memory:");
		for (const name of readdirSync("migrations").filter((file) => file.endsWith(".sql") && file < "0017").sort()) db.exec(readFileSync(`migrations/${name}`, "utf8"));
		db.exec("INSERT INTO role (id, name, description, is_system, created_at, updated_at) VALUES ('role-cu', 'Cũ', '', 0, '2026', '2026'), ('role-khac', 'Khác', '', 0, '2026', '2026')");
		db.exec("INSERT INTO role_permission (role_id, module, action, scope) VALUES ('role-cu', 'home', 'view', 'all'), ('role-cu', 'home', 'update', 'all'), ('role-cu', 'home', 'delete', 'all'), ('role-khac', 'posts', 'view', 'all')");
		const others = () => db.prepare("SELECT * FROM role_permission WHERE module <> 'pageKhoAnh' ORDER BY role_id, module, action").all();
		const before = others();
		const sql = readFileSync(`migrations/${FILE}`, "utf8");
		db.exec(sql);
		db.exec(sql);
		expect(others()).toEqual(before);
		expect(db.prepare("SELECT role_id, action, scope FROM role_permission WHERE module = 'pageKhoAnh' ORDER BY action").all()).toEqual([
			{ role_id: "role-cu", action: "update", scope: "all" },
			{ role_id: "role-cu", action: "view", scope: "all" },
		]);
		db.close();
	});

	it("is in drizzle's journal", () => {
		const journal = JSON.parse(readFileSync("migrations/meta/_journal.json", "utf8")) as { entries: { idx: number; tag: string }[] };
		expect(journal.entries.find((entry) => entry.tag === FILE.replace(".sql", ""))?.idx).toBe(17);
	});
});

describe("the form's rows", () => {
	it("sorts by year with unfinished rows last, and sends a bad year as 0 for the server to refuse", () => {
		const list = [newRow("new-1"), ...toRows([{ ...MOC, year: 2024 }, MOC])];
		expect(sortRows(list).map((row) => row.year)).toEqual(["2021", "2024", ""]);
		expect(toValue([{ ...list[1], year: " 2024 " }, { ...list[0], year: "20a1" }]).map((row) => row.year)).toEqual([2024, 0]);
		expect(toValue(toRows([MOC]))).toEqual([MOC]);
	});

	it("counts the words of a description", () => {
		expect(wordCount("")).toBe(0);
		expect(wordCount("  Khóa tu\nmùa  hè ")).toBe(4);
	});
});
