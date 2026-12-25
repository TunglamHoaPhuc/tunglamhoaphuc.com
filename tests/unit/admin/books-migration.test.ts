// Migration 0012 (book, book_volume, book_chapter): only adds, gives the sample roles their level, and applies on real data.
// TLHP_REAL_DB: a private copy of the real database (with 0010); without it that one test is skipped.
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { openDatabase } from "../../../src/db/nodeSqlite";
import { SYSTEM_ROLES } from "../../../src/admin/rbac/catalog";

const sql = readFileSync("migrations/0012_sach-quyen-chuong.sql", "utf8");
const REAL = process.env.TLHP_REAL_DB ?? "";
const EVERY = ["create:all", "delete:all", "publish:all", "update:all", "view:all"];

function before(): DatabaseSync {
	const db = openDatabase();
	for (const name of readdirSync("migrations").filter((file) => file.endsWith(".sql") && file < "0012").sort()) db.exec(readFileSync(`migrations/${name}`, "utf8"));
	return db;
}
const grants = (db: DatabaseSync, role: string) => (db.prepare("SELECT action, scope FROM role_permission WHERE module = 'books' AND role_id = ? ORDER BY action").all(role) as { action: string; scope: string }[]).map((row) => `${row.action}:${row.scope}`);
const counts = (db: DatabaseSync): Record<string, number> =>
	Object.fromEntries(
		(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[]).map(({ name }) => [name, (db.prepare(`SELECT COUNT(*) AS n FROM "${name}"`).get() as { n: number }).n]),
	);

describe("migration 0012", () => {
	it("only adds: no ALTER, DROP, DELETE or UPDATE", () => {
		expect(sql.replace(/^--.*$/gm, "")).not.toMatch(/\b(ALTER|DROP|DELETE\s+FROM|UPDATE\s+`?\w+`?\s+SET)\b/i);
	});

	it("gives the sample roles their level, the same as the seed, and a role somebody made nothing", () => {
		const db = before();
		for (const id of ["role-super-admin", "role-admin", "role-editor", "role-author", "role-custom"]) db.prepare("INSERT INTO role (id, name) VALUES (?, ?)").run(id, id);
		db.exec(sql);
		for (const id of ["role-super-admin", "role-admin", "role-editor"]) expect([id, grants(db, id)]).toEqual([id, EVERY]);
		expect(grants(db, "role-author")).toEqual(["view:all"]);
		expect(grants(db, "role-custom")).toEqual([]);
		for (const role of SYSTEM_ROLES) expect([role.id, [...role.grants].filter(([key]) => key.startsWith("books.")).map(([key, scope]) => `${key.split(".")[1]}:${scope}`).sort()]).toEqual([role.id, grants(db, role.id)]);
	});

	it("keeps one live address per book and per chapter of a book, and frees the address of a trashed one", () => {
		const db = before();
		db.exec(sql);
		db.exec("INSERT INTO book (id, slug, title, draft_json) VALUES ('b1', 'a', 'A', '{}'), ('b2', 'b', 'B', '{}')");
		expect(() => db.exec("INSERT INTO book (id, slug, title, draft_json) VALUES ('b3', 'a', 'A', '{}')")).toThrow(/UNIQUE/);
		db.exec("INSERT INTO book_volume (id, book_id, title) VALUES ('v1', 'b1', 'Q'), ('v2', 'b2', 'Q')");
		const chapter = (id: string, book: string, volume: string) => db.exec(`INSERT INTO book_chapter (id, book_id, volume_id, slug, title) VALUES ('${id}', '${book}', '${volume}', 'chuong-1', 'C')`);
		chapter("c1", "b1", "v1");
		chapter("c2", "b2", "v2");
		expect(() => chapter("c3", "b1", "v1")).toThrow(/UNIQUE/);
		db.exec("UPDATE book_chapter SET deleted_at = '2026' WHERE id = 'c1'");
		chapter("c3", "b1", "v1");
		expect(db.prepare("SELECT audio_url, audio_duration, body_html, published_html FROM book_chapter WHERE id = 'c3'").get()).toEqual({ audio_url: "", audio_duration: "", body_html: "", published_html: null });
	});

	it.skipIf(!existsSync(REAL))("applies on a copy of the real database without changing the number of rows of any old table", () => {
		const dir = mkdtempSync(path.join(tmpdir(), "tlhp-0012-"));
		copyFileSync(REAL, path.join(dir, "real.sqlite"));
		const db = new DatabaseSync(path.join(dir, "real.sqlite"));
		try {
			const old = counts(db);
			db.exec(sql);
			const now = counts(db);
			for (const [table, n] of Object.entries(old)) if (table !== "role_permission") expect([table, now[table]]).toEqual([table, n]);
			expect(Object.keys(now).filter((table) => !(table in old)).sort()).toEqual(["book", "book_chapter", "book_volume"]);
			expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
		} finally {
			db.close();
			rmSync(dir, { recursive: true, force: true });
		}
	});
});
