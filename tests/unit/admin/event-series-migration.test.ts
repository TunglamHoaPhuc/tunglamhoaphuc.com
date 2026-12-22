// Migration 0009 (RV-33): three new tables and rights rows only, on an empty database and on the old site's real data.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { buildStatements, loadContent } from "../../../src/db/import";
import { applyMigrations, applyStatements, openDatabase } from "../../../src/db/nodeSqlite";
import { SYSTEM_ROLES } from "../../../src/admin/rbac/catalog";

const FILE = "migrations/0009_dong-su-kien-khoa-tu.sql";
const sql = readFileSync(FILE, "utf8");

/** Every migration before 0009. */
function before(): DatabaseSync {
	const db = openDatabase();
	for (const name of readdirSync("migrations").filter((file) => file.endsWith(".sql") && file < "0009").sort()) db.exec(readFileSync(`migrations/${name}`, "utf8"));
	return db;
}
const counts = (db: DatabaseSync): Record<string, number> =>
	Object.fromEntries(
		(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[]).map(({ name }) => [name, (db.prepare(`SELECT COUNT(*) AS n FROM "${name}"`).get() as { n: number }).n]),
	);
const grants = (db: DatabaseSync, role: string) =>
	(db.prepare("SELECT action, scope FROM role_permission WHERE module = 'eventSeries' AND role_id = ? ORDER BY action").all(role) as { action: string; scope: string }[]).map((row) => `${row.action}:${row.scope}`);

function roles(db: DatabaseSync) {
	const role = db.prepare("INSERT INTO role (id, name) VALUES (?, ?)");
	const permission = db.prepare("INSERT INTO role_permission (role_id, module, action, scope) VALUES (?, 'events', ?, ?)");
	const give = (id: string, entries: string[]) => {
		role.run(id, id);
		for (const entry of entries) permission.run(id, ...(entry.split(":") as [string, string]));
	};
	const every = ["view:all", "create:all", "update:all", "delete:all", "publish:all"];
	give("role-super-admin", every);
	give("role-admin", every);
	give("role-custom", every);
	give("role-editor", ["view:all", "create:all", "update:all", "delete:all", "publish:all"]);
	give("role-author", ["view:all", "create:all"]);
	give("role-own", ["view:all", "update:own", "delete:own"]);
	give("role-none", []);
}

describe("migration 0009", () => {
	it("only adds: no ALTER, DROP, DELETE or UPDATE", () => {
		const code = sql.replace(/^--.*$/gm, "");
		expect(code).not.toMatch(/\b(ALTER|DROP|DELETE\s+FROM|UPDATE\s+`?\w+`?\s+SET)\b/i);
	});

	it("gives the sample roles their level, and a role somebody made nothing: the owner decides that on the screen Vai trò", () => {
		const db = before();
		roles(db);
		db.exec(sql);
		for (const id of ["role-super-admin", "role-admin", "role-editor"]) expect([id, grants(db, id)]).toEqual([id, ["create:all", "delete:all", "publish:all", "update:all", "view:all"]]);
		expect(grants(db, "role-author")).toEqual(["view:all"]);
		for (const id of ["role-own", "role-custom", "role-none"]) expect([id, grants(db, id)]).toEqual([id, []]);
		expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
	});

	it("adds no right for a sample role the database does not have", () => {
		const db = before();
		db.exec(sql);
		expect(db.prepare("SELECT COUNT(*) AS n FROM role_permission WHERE module = 'eventSeries'").get()).toEqual({ n: 0 });
	});

	it("gives the sample roles of the seed the same rights", () => {
		const of = (id: string) => [...SYSTEM_ROLES.find((role) => role.id === id)!.grants].filter(([key]) => key.startsWith("eventSeries.")).map(([key, scope]) => `${key.split(".")[1]}:${scope}`).sort();
		for (const id of ["role-super-admin", "role-admin", "role-editor"]) expect(of(id)).toEqual(["create:all", "delete:all", "publish:all", "update:all", "view:all"]);
		expect(of("role-author")).toEqual(["view:all"]);
	});

	it("keeps one live address per series and per holding of a series, and frees the address of a trashed one", () => {
		const db = openDatabase();
		applyMigrations(db);
		db.exec("INSERT INTO event_series (id, slug, title) VALUES ('s1', 'vu-lan', 'Vu Lan')");
		expect(() => db.exec("INSERT INTO event_series (id, slug, title) VALUES ('s2', 'vu-lan', 'X')")).toThrow(/UNIQUE/);
		const holding = (id: string) => db.exec(`INSERT INTO event_instance (id, series_id, slug, title, start_date, end_date, draft_json, preview_nonce) VALUES ('${id}', 's1', '2026', 'A', '2026-08-14', '2026-08-14', '{}', 'n')`);
		holding("k1");
		expect(() => holding("k2")).toThrow(/UNIQUE/);
		db.exec("UPDATE event_instance SET deleted_at = '2026' WHERE id = 'k1'");
		holding("k2");
	});

	it.skipIf(!existsSync("data/snapshot/posts.json"))("applies on the imported snapshot without changing the number of rows of any old table", async () => {
		const db = before();
		const read = async (name: string) => (existsSync(`data/snapshot/${name}.json`) ? { version: "snapshot", data: JSON.parse(readFileSync(`data/snapshot/${name}.json`, "utf8")) } : null);
		applyStatements(db, buildStatements(await loadContent(read, { error: () => undefined })).statements);
		roles(db);
		const old = counts(db);
		expect(old.post).toBeGreaterThan(600);
		db.exec(sql);
		const now = counts(db);
		for (const [table, n] of Object.entries(old)) if (table !== "role_permission") expect([table, now[table]]).toEqual([table, n]);
		expect(Object.keys(now).filter((table) => !(table in old)).sort()).toEqual(["event_instance", "event_instance_link", "event_series"]);
		expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
	});
});
