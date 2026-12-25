// Migration 0013 (CK-01): new columns with defaults, three new tables, rights rows only.
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { SYSTEM_ROLES } from "../../../src/admin/rbac/catalog";
import { openDatabase } from "../../../src/db/nodeSqlite";

const sql = readFileSync("migrations/0013_dang-ky-khoa-tu.sql", "utf8");

function before(): DatabaseSync {
	const db = openDatabase();
	for (const name of readdirSync("migrations").filter((file) => file.endsWith(".sql") && file < "0013").sort()) db.exec(readFileSync(`migrations/${name}`, "utf8"));
	db.exec("INSERT INTO calendar_event (id, slug, title, start_date, end_date) VALUES ('e1', 'e1', 'Khóa một', '2027-01-10', '2027-01-12'), ('e2', 'e2', 'Khóa hai', '2027-02-10', '2027-02-12')");
	return db;
}
const add = (db: DatabaseSync, code: string, event: string, phone: string, status = "new") =>
	db.prepare("INSERT INTO registration (code, event_id, full_name, phone, phone_key, status, created_at) VALUES (?, ?, 'Người Thử', ?, ?, ?, '2026')").run(code, event, phone, phone, status);

describe("migration 0013", () => {
	it("only adds: every ALTER is an ADD, nothing is dropped, deleted or rewritten", () => {
		const code = sql.replace(/^--.*$/gm, "");
		expect(code).not.toMatch(/\b(DROP|DELETE\s+FROM|UPDATE\s+`?\w+`?\s+SET|RENAME)\b/i);
		for (const statement of code.match(/ALTER TABLE[^;]*/g) ?? []) expect(statement).toMatch(/^ALTER TABLE `registration` ADD /);
	});

	it("keeps a registration made before it", () => {
		const db = before();
		db.prepare("INSERT INTO registration (code, event_id, full_name, phone, created_at) VALUES ('CU-1', 'e1', 'Người Thử', '0900000000', '2026'), ('CU-2', 'e1', 'Người Thử', '0900000000', '2026')").run();
		db.exec(sql);
		expect(db.prepare("SELECT code, phone_key, version, consent_at FROM registration ORDER BY id").all()).toEqual([
			{ code: "CU-1", phone_key: "", version: 1, consent_at: null },
			{ code: "CU-2", phone_key: "", version: 1, consent_at: null },
		]);
		expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
	});

	it("lets one phone have one live registration in a course: the database itself refuses the second", () => {
		const db = before();
		db.exec(sql);
		add(db, "A", "e1", "0900000001");
		expect(() => add(db, "B", "e1", "0900000001")).toThrow(/UNIQUE/);
		add(db, "C", "e2", "0900000001");
		db.exec("UPDATE registration SET status = 'cancelled' WHERE code = 'A'");
		add(db, "D", "e1", "0900000001");
		expect(() => db.exec("UPDATE registration SET status = 'new' WHERE code = 'A'")).toThrow(/UNIQUE/);
	});

	it("allows one reminder row a registration, and drops it with the registration", () => {
		const db = before();
		db.exec(sql);
		db.exec("PRAGMA foreign_keys = ON");
		const id = Number(add(db, "A", "e1", "0900000001").lastInsertRowid);
		const claim = () => db.prepare("INSERT INTO registration_reminder (registration_id, event_date, claimed_at) VALUES (?, '2027-01-10', '2027')").run(id);
		claim();
		expect(claim).toThrow(/UNIQUE|PRIMARY/);
		db.prepare("DELETE FROM registration WHERE id = ?").run(id);
		expect(db.prepare("SELECT COUNT(*) AS n FROM registration_reminder").get()).toEqual({ n: 0 });
	});

	it("gives Super Admin and Admin the module and nobody else, as the seed does; a second run changes nothing", () => {
		const db = before();
		for (const id of ["role-super-admin", "role-admin", "role-editor", "role-author", "role-custom"]) db.prepare("INSERT INTO role (id, name) VALUES (?, ?)").run(id, id);
		db.exec(sql);
		const insert = sql.slice(sql.indexOf("INSERT OR IGNORE"));
		db.exec(insert);
		for (const id of ["role-super-admin", "role-admin", "role-editor", "role-author", "role-custom"]) {
			const inDb = (db.prepare("SELECT action, scope FROM role_permission WHERE module = 'registrations' AND role_id = ? ORDER BY action").all(id) as { action: string; scope: string }[]).map((row) => `${row.action}:${row.scope}`);
			const inCode = [...(SYSTEM_ROLES.find((role) => role.id === id)?.grants ?? new Map<string, string>())].filter(([key]) => key.startsWith("registrations.")).map(([key, scope]) => `${key.split(".")[1]}:${scope}`).sort();
			expect([id, inDb]).toEqual([id, inCode]);
			expect(inDb.length).toBe(["role-super-admin", "role-admin"].includes(id) ? 5 : 0);
		}
	});
});
