// Migration 0018 (RV-20.8): two new tables and rights rows only.
import { readdirSync, readFileSync } from "node:fs";
import type { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { SYSTEM_ROLES } from "../../../src/admin/rbac/catalog";
import { openDatabase } from "../../../src/db/nodeSqlite";

const sql = readFileSync("migrations/0018_dong-bo-fanpage.sql", "utf8");
function before(): DatabaseSync {
	const db = openDatabase();
	for (const name of readdirSync("migrations").filter((file) => file.endsWith(".sql") && file < "0018").sort()) db.exec(readFileSync(`migrations/${name}`, "utf8"));
	return db;
}
const grants = (db: DatabaseSync, role: string, module: string) => (db.prepare("SELECT action FROM role_permission WHERE module = ? AND role_id = ? AND scope = 'all' ORDER BY action").all(module, role) as { action: string }[]).map((row) => row.action);

describe("migration 0018", () => {
	it("only adds", () => {
		expect(sql.replace(/^--.*$/gm, "")).not.toMatch(/\b(ALTER|DROP|DELETE\s+FROM|UPDATE\s+`?\w+`?\s+SET)\b/i);
	});

	it("gives the sample roles what they have for YouTube, a role somebody made nothing, and may run twice for the rights", () => {
		const db = before();
		for (const id of [...SYSTEM_ROLES.map((role) => role.id), "role-custom"]) db.prepare("INSERT INTO role (id, name) VALUES (?, ?)").run(id, id);
		const give = db.prepare("INSERT INTO role_permission (role_id, module, action, scope) VALUES (?, 'youtubeSync', ?, 'all')");
		for (const role of SYSTEM_ROLES) for (const key of role.grants.keys()) if (key.startsWith("youtubeSync.")) give.run(role.id, key.split(".")[1]);
		give.run("role-custom", "view");
		db.exec(sql);
		db.exec(sql.slice(sql.indexOf("INSERT OR IGNORE INTO `role_permission`")));
		for (const role of SYSTEM_ROLES) expect(grants(db, role.id, "facebookSync")).toEqual([...role.grants.keys()].filter((key) => key.startsWith("facebookSync.")).map((key) => key.split(".")[1]).sort());
		expect(grants(db, "role-custom", "facebookSync")).toEqual([]);
		expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
	});

	it("does not give back what the owner took from a sample role", () => {
		const db = before();
		db.exec("INSERT INTO role (id, name) VALUES ('role-editor', 'Editor'); INSERT INTO role_permission (role_id, module, action, scope) VALUES ('role-editor', 'youtubeSync', 'view', 'all')");
		db.exec(sql);
		expect(grants(db, "role-editor", "facebookSync")).toEqual(["view"]);
	});

	it("lets one run be running, and any number be finished", () => {
		const db = before();
		db.exec(sql);
		const add = (id: string, status: string) => db.prepare("INSERT INTO facebook_run (id, mode, status, started_at, expires_at) VALUES (?, 'manual', ?, '', '')").run(id, status);
		add("a", "ok");
		add("b", "ok");
		add("c", "running");
		expect(() => add("d", "running")).toThrow(/UNIQUE/);
	});
});
