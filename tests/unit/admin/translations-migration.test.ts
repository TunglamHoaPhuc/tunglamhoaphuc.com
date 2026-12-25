// Migration 0015 (RV-13): two new tables and rights rows only.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SYSTEM_ROLES } from "../../../src/admin/rbac/catalog";
import { openDatabase } from "../../../src/db/nodeSqlite";

const NAME = "0015_ban-dich.sql";
const sql = readFileSync(`migrations/${NAME}`, "utf8");
const before = () => {
	const db = openDatabase();
	for (const name of readdirSync("migrations").filter((file) => file.endsWith(".sql") && file < "0015").sort()) db.exec(readFileSync(`migrations/${name}`, "utf8"));
	return db;
};

describe("migration 0015", () => {
	it("only adds: no ALTER, DROP, DELETE or UPDATE", () => {
		expect(sql.replace(/^--.*$/gm, "")).not.toMatch(/\b(ALTER|DROP|DELETE\s+FROM|UPDATE\s+`?\w+`?\s+SET)\b/i);
	});

	it("gives the sample roles what the catalogue gives them, and a role somebody made nothing", () => {
		const db = before();
		for (const id of [...SYSTEM_ROLES.map((role) => role.id), "role-custom"]) db.prepare("INSERT OR IGNORE INTO role (id, name) VALUES (?, ?)").run(id, id);
		db.exec(sql);
		const rows = (role: string) => (db.prepare("SELECT action, scope FROM role_permission WHERE module = 'translations' AND role_id = ? ORDER BY action").all(role) as { action: string; scope: string }[]).map((row) => `${row.action}:${row.scope}`);
		for (const role of SYSTEM_ROLES) expect([role.id, rows(role.id)]).toEqual([role.id, [...role.grants].filter(([key]) => key.startsWith("translations.")).map(([key, scope]) => `${key.split(".")[1]}:${scope}`).sort()]);
		expect(rows("role-custom")).toEqual([]);
		expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
	});

	it("keeps one row for each item and language", () => {
		const db = before();
		db.exec(sql);
		const add = (id: string, lang: string) => db.prepare("INSERT INTO translation (id, kind, ref_id, lang, draft) VALUES (?, 'page', 'p', ?, '{}')").run(id, lang);
		add("1", "en");
		add("2", "ja");
		expect(() => add("3", "en")).toThrow(/UNIQUE/);
	});
});
