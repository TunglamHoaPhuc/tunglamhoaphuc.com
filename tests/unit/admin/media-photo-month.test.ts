// The month of a picture (RV-22.1): how it is written, migration 0010, and the script that gives the old pictures theirs.
import { readdirSync, readFileSync } from "node:fs";
import type { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { buildSql, monthOf, type MonthRow } from "../../../scripts/media-photo-month";
import { isPhotoMonth, monthInPath, monthLabel, photoMonthLabel, vietnamMonth } from "../../../src/admin/media/photoMonth";
import { buildStatements } from "../../../src/db/import";
import { applyMigrations, applyStatements, openDatabase } from "../../../src/db/nodeSqlite";
import { B2, content, post } from "../helpers/importContent";

const FILE = "0010_kho-media-thang-va-sao.sql";
const sql = readFileSync(`migrations/${FILE}`, "utf8");

describe("a month", () => {
	it("is YYYY-MM, with N for a leap month, and sorts in the order of time", () => {
		for (const good of ["2025-08", "2025-06N", "1999-12"]) expect(isPhotoMonth(good), good).toBe(true);
		for (const bad of ["", "2025", "2025-13", "2025-00", "2025-6", "2025-06n", "2025-06NN", "1825-06", "2025-06N\n", "2025/06"]) expect(isPhotoMonth(bad), bad).toBe(false);
		expect(["2025-07", "2025-06N", "2025-06"].sort()).toEqual(["2025-06", "2025-06N", "2025-07"]);
		expect([monthLabel("08"), monthLabel("06N"), photoMonthLabel("2025-06N")]).toEqual(["Tháng 8", "Tháng 6 nhuận", "Tháng 6 nhuận năm 2025"]);
	});

	it("of an upload is the one in Vietnam, seven hours ahead", () => {
		expect(vietnamMonth(new Date("2026-08-31T16:59:59Z"))).toBe("2026-08");
		expect(vietnamMonth(new Date("2026-08-31T17:00:00Z"))).toBe("2026-09");
		expect(vietnamMonth(new Date("2026-12-31T17:00:00Z"))).toBe("2027-01");
	});

	it("is read from the /YEAR/MONTH/ of a path and from nothing else", () => {
		expect(monthInPath("https://admin.tunglamhoaphuc.com/wp-content/uploads/2026/10/65.jfif")).toBe("2026-10");
		expect(monthInPath("tunglamhoaphuc-com/wp-content/uploads/2025/05")).toBe("2025-05");
		for (const none of [null, "", "cms/media_x/v1/2025.webp", "uploaded/dait/2019-08-19", "w800/Uploaded/2019/huoobun/2019_08_19", "a/2025/13/x.jpg", "a/12025/05/x.jpg", "a/2025/051/x.jpg"]) expect(monthInPath(none), String(none)).toBeNull();
	});
});

describe("migration 0010", () => {
	it("only adds: two columns and an index of media, no DROP, DELETE, UPDATE or INSERT", () => {
		const statements = sql.replace(/^--(?!>).*$/gm, "").split("--> statement-breakpoint").map((part) => part.trim()).filter(Boolean);
		expect(statements).toHaveLength(3);
		for (const statement of statements) expect(statement).toMatch(/^(ALTER TABLE `media` ADD `(photo_month|starred)` |CREATE INDEX `media_photo_month` ON `media` )/);
	});

	it("leaves every old column of a filled library as it was; new ones are empty and 0", () => {
		const db = openDatabase();
		for (const name of readdirSync("migrations").filter((file) => file.endsWith(".sql") && file < "0010").sort()) db.exec(readFileSync(`migrations/${name}`, "utf8"));
		db.exec("INSERT INTO media (id, r2_key, filename) VALUES ('a', 'uploads/2024/05/a.jpg', 'a.jpg'), ('b', 'x/b.jpg', 'b.jpg')");
		const before = db.prepare("SELECT * FROM media ORDER BY id").all() as Record<string, unknown>[];
		db.exec(sql);
		expect(db.prepare("SELECT * FROM media ORDER BY id").all()).toEqual(before.map((row) => ({ ...row, photo_month: null, starred: 0 })));
	});
});

describe("the script for the pictures that were there before", () => {
	const row = (id: string, more: Partial<MonthRow>): MonthRow => ({ id, r2_key: null, url: null, folder: "", created_at: null, photo_month: null, ...more });
	const all = (db: DatabaseSync) => db.prepare("SELECT * FROM media ORDER BY id").all() as Record<string, unknown>[];

	it("reads r2_key, then url, then folder, then the upload date of a picture of the new admin", () => {
		expect(monthOf(row("1", { r2_key: "uploads/2024/05/a.jpg", url: "https://x/2023/01/a-668x444.jpg" }))).toBe("2024-05");
		expect(monthOf(row("2", { url: "https://admin.tunglamhoaphuc.com/wp-content/uploads/2026/07/a.jpg" }))).toBe("2026-07");
		expect(monthOf(row("3", { r2_key: "a.jpg", folder: "x/uploads/2025/05" }))).toBe("2025-05");
		expect(monthOf(row("4", { r2_key: "cms/m/v1/a.webp", created_at: "2026-11-30T18:00:00.000Z" }))).toBe("2026-12");
		expect(monthOf(row("5", { r2_key: "tunglamhoaphuc2/cong-tu/a.jpg" }))).toBeNull();
	});

	it("fills only what is empty, touches no other column, changes nothing the second time, and can be undone", () => {
		const db = openDatabase();
		applyMigrations(db);
		const add = db.prepare("INSERT INTO media (id, r2_key, photo_month, version, updated_at) VALUES (?, ?, ?, 3, '2026')");
		for (let i = 0; i < 1203; i++) add.run(`m${i}`, `uploads/2024/05/${i}.jpg`, null);
		add.run("o'hara", "uploads/2019/08/x.jpg", null);
		add.run("chosen", "uploads/2025/06/x.jpg", "2025-06N");
		add.run("none", "x/y.jpg", null);
		const before = all(db);
		const built = buildSql(before as unknown as MonthRow[]);
		expect([built.found, built.kept, built.unknown, built.apply.length]).toEqual([1204, 1, 1, 4]);
		// a month chosen between making the file and applying it is kept too
		db.exec("UPDATE media SET photo_month = '2024-04N' WHERE id = 'm7'");
		const run = (lines: string[]) => lines.reduce((sum, line) => sum + Number(db.prepare(line).run().changes), 0);
		expect(run(built.apply)).toBe(1203);
		const month = (id: string) => (db.prepare("SELECT photo_month AS m FROM media WHERE id = ?").get(id) as { m: string | null }).m;
		expect([month("m0"), month("m1202"), month("o'hara"), month("chosen"), month("none"), month("m7")]).toEqual(["2024-05", "2024-05", "2019-08", "2025-06N", null, "2024-04N"]);
		expect(all(db).map((item) => ({ ...item, photo_month: null }))).toEqual(before.map((item) => ({ ...item, photo_month: null })));
		expect(run(built.apply)).toBe(0);
		expect(buildSql(all(db) as unknown as MonthRow[]).apply).toEqual([]);
		run(built.rollback);
		expect([month("m0"), month("chosen"), month("m7")]).toEqual([null, "2025-06N", "2024-04N"]);
	});

	it("survives a new import of the old site: month and ★ are the admin's", () => {
		const db = openDatabase();
		applyMigrations(db);
		const data = content({ posts: [post("1", { gallery: [{ src: `${B2}/uploads/2024/05/a.jpg`, title: "", caption: "" }] })] });
		applyStatements(db, buildStatements(data).statements);
		db.exec("UPDATE media SET photo_month = '2024-05', starred = 1");
		applyStatements(db, buildStatements(data).statements);
		expect(db.prepare("SELECT DISTINCT photo_month, starred FROM media").all()).toEqual([{ photo_month: "2024-05", starred: 1 }]);
	});
});
