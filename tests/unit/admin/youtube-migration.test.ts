// Migration 0014 (RV-20): two new tables and rights rows only.
import { readdirSync, readFileSync } from "node:fs";
import type { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { SYSTEM_ROLES } from "../../../src/admin/rbac/catalog";
import { openDatabase } from "../../../src/db/nodeSqlite";

const sql = readFileSync("migrations/0014_dong-bo-youtube.sql", "utf8");
function before(): DatabaseSync {
	const db = openDatabase();
	for (const name of readdirSync("migrations").filter((file) => file.endsWith(".sql") && file < "0014").sort()) db.exec(readFileSync(`migrations/${name}`, "utf8"));
	return db;
}
const grants = (db: DatabaseSync, role: string) => (db.prepare("SELECT action FROM role_permission WHERE module = 'youtubeSync' AND role_id = ? AND scope = 'all' ORDER BY action").all(role) as { action: string }[]).map((row) => row.action);

describe("migration 0014", () => {
	it("only adds", () => {
		expect(sql.replace(/^--.*$/gm, "")).not.toMatch(/\b(ALTER|DROP|DELETE\s+FROM|UPDATE\s+`?\w+`?\s+SET)\b/i);
	});

	it("gives the sample roles what the catalogue gives them, a role somebody made nothing, and may run twice for the rights", () => {
		const db = before();
		for (const id of [...SYSTEM_ROLES.map((role) => role.id), "role-custom"]) db.prepare("INSERT INTO role (id, name) VALUES (?, ?)").run(id, id);
		db.exec(sql);
		db.exec(sql.slice(sql.indexOf("INSERT OR IGNORE INTO `role_permission`")));
		expect(grants(db, "role-super-admin")).toEqual(["create", "delete", "publish", "update", "view"]);
		for (const id of ["role-admin", "role-editor"]) expect(grants(db, id)).toEqual(["create", "update", "view"]);
		expect(grants(db, "role-author")).toEqual(["view"]);
		expect(grants(db, "role-custom")).toEqual([]);
		expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
	});

	it("lets one run be running, and any number be finished", () => {
		const db = before();
		db.exec(sql);
		const add = (id: string, status: string) => db.prepare("INSERT INTO youtube_run (id, mode, status, started_at, expires_at) VALUES (?, 'manual', ?, '', '')").run(id, status);
		add("a", "ok");
		add("b", "ok");
		add("c", "running");
		expect(() => add("d", "running")).toThrow(/UNIQUE/);
	});
});
