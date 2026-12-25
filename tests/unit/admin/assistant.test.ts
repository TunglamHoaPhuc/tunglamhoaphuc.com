// RV-03.5: màn Trợ lý hỏi đáp (bật, tắt, trần mỗi ngày) và migration 0016.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { ASSISTANT_KEY, DEFAULT_DAILY_CAP, MAX_DAILY_CAP } from "../../../src/admin/assistant/settings";
import { affectsPublicSite } from "../../../src/admin/http/publicEffect";
import { SYSTEM_ROLES } from "../../../src/admin/rbac/catalog";
import { openDatabase } from "../../../src/db/nodeSqlite";
import { world } from "../helpers/adminWorld";

let w: Awaited<ReturnType<typeof world>>;
let admin: Awaited<ReturnType<typeof w.as>>;
beforeEach(async () => {
	w = await world([
		{ id: "u-admin", email: "admin@example.test", roleId: "role-admin" },
		{ id: "u-editor", email: "editor@example.test", roleId: "role-editor" },
	]);
	admin = await w.as("admin@example.test");
});
const stored = () => {
	const row = w.raw.prepare("SELECT value FROM setting WHERE key = ?").get(ASSISTANT_KEY) as { value: string } | undefined;
	return row ? JSON.parse(row.value) : null;
};

describe("assistant/settings", () => {
	it("is off with the default cap until somebody saves it", async () => {
		const { status, data } = await admin.call("GET", "assistant/settings");
		expect(status).toBe(200);
		expect(data).toEqual({ on: false, dailyCap: DEFAULT_DAILY_CAP, version: 0, usedToday: 0, maxDailyCap: MAX_DAILY_CAP });
		expect(stored()).toBeNull();
	});

	it("saves, audits and counts the version up", async () => {
		const saved = await admin.call("PUT", "assistant/settings", { on: true, dailyCap: 50, version: 0 });
		expect(saved.status).toBe(200);
		expect(saved.data).toMatchObject({ on: true, dailyCap: 50, version: 1 });
		expect(stored()).toEqual({ on: true, dailyCap: 50, version: 1 });
		expect((await admin.call("PUT", "assistant/settings", { on: false, dailyCap: 60, version: 1 })).data.version).toBe(2);
		const logs = w.raw.prepare("SELECT action, entity_id FROM audit_log WHERE action = 'assistant.update'").all();
		expect(logs).toHaveLength(2);
	});

	it("refuses a form opened before somebody else saved, and writes neither the value nor the log", async () => {
		await admin.call("PUT", "assistant/settings", { on: true, dailyCap: 50, version: 0 });
		const late = await admin.call("PUT", "assistant/settings", { on: false, dailyCap: 10, version: 0 });
		expect(late.status).toBe(409);
		// Two at once with the same version: exactly one wins.
		const both = await Promise.all([admin.call("PUT", "assistant/settings", { on: true, dailyCap: 11, version: 1 }), admin.call("PUT", "assistant/settings", { on: true, dailyCap: 12, version: 1 })]);
		expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
		expect(stored().version).toBe(2);
		expect(w.raw.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'assistant.update'").get()).toEqual({ n: 2 });
	});

	it("undoes the whole batch when the row changed between the read and the write", async () => {
		const { putAssistant } = await import("../../../src/admin/assistant/settings");
		const { memoryAdminDb } = await import("../helpers/adminDb");
		const { db, raw } = memoryAdminDb();
		raw.prepare("INSERT INTO setting (key, value) VALUES (?, ?)").run(ASSISTANT_KEY, JSON.stringify({ on: false, dailyCap: 5, version: 3 }));
		const racing = {
			prepare: db.prepare.bind(db),
			batch: async (statements: Parameters<typeof db.batch>[0]) => {
				raw.prepare("UPDATE setting SET value = ? WHERE key = ?").run(JSON.stringify({ on: true, dailyCap: 7, version: 4 }), ASSISTANT_KEY);
				return db.batch(statements);
			},
		};
		const ctx = { db: racing, now: () => new Date(), ip: "", userAgent: "" } as never;
		const by = { user: { id: null, email: "a@example.test", roleId: "role-admin" } } as never;
		await expect(putAssistant(ctx, by, { on: false, dailyCap: 9, version: 3 })).rejects.toMatchObject({ status: 409 });
		expect(JSON.parse((raw.prepare("SELECT value FROM setting WHERE key = ?").get(ASSISTANT_KEY) as { value: string }).value)).toEqual({ on: true, dailyCap: 7, version: 4 });
		expect(raw.prepare("SELECT COUNT(*) AS n FROM audit_log").get()).toEqual({ n: 0 });
	});

	it("refuses a cap outside 1 to 300 and names the field", async () => {
		for (const dailyCap of [0, -1, 1.5, MAX_DAILY_CAP + 1, "50", null]) {
			const { status, error } = await admin.call("PUT", "assistant/settings", { on: true, dailyCap, version: 0 });
			expect([dailyCap, status, Object.keys(error.fields ?? {})]).toEqual([dailyCap, 400, ["dailyCap"]]);
		}
		expect(stored()).toBeNull();
	});

	it("shows today's count by the UTC day", async () => {
		w.raw.prepare("INSERT INTO assistant_usage (day, asked) VALUES (?, 7), ('2020-01-01', 99)").run(new Date().toISOString().slice(0, 10));
		expect((await admin.call("GET", "assistant/settings")).data.usedToday).toBe(7);
	});

	it("is closed to an Editor", async () => {
		const editor = await w.as("editor@example.test");
		expect((await editor.call("GET", "assistant/settings")).status).toBe(403);
		expect((await editor.call("PUT", "assistant/settings", { on: true, dailyCap: 5, version: 0 })).status).toBe(403);
	});

	it("drops the public pages' cache when saved: the homepage button comes or goes", () => {
		expect(affectsPublicSite("PUT", "assistant/settings")).toBe(true);
		expect(affectsPublicSite("GET", "assistant/settings")).toBe(false);
	});
});

describe("migration 0016", () => {
	const FILE = "0016_luot-hoi-ai.sql";
	const sql = readFileSync(`migrations/${FILE}`, "utf8");
	const before = () => {
		const db = openDatabase();
		for (const name of readdirSync("migrations").filter((file) => file.endsWith(".sql") && file < "0016").sort()) db.exec(readFileSync(`migrations/${name}`, "utf8"));
		return db;
	};
	const grants = (db: DatabaseSync, id: string) => (db.prepare("SELECT action FROM role_permission WHERE module = 'assistant' AND role_id = ? ORDER BY action").all(id) as { action: string }[]).map((row) => row.action);

	it("only adds", () => {
		expect(sql.replace(/^--.*$/gm, "")).not.toMatch(/\b(ALTER|DROP|DELETE\s+FROM|UPDATE\s+`?\w+`?\s+SET)\b/i);
	});

	it("gives the sample roles what the code gives them, a role somebody made nothing, twice the same", () => {
		const db = before();
		for (const id of [...SYSTEM_ROLES.map((role) => role.id), "role-custom"]) db.prepare("INSERT INTO role (id, name) VALUES (?, ?)").run(id, id);
		db.exec(sql);
		db.exec(sql.slice(sql.indexOf("INSERT OR IGNORE")));
		for (const role of SYSTEM_ROLES) expect([role.id, grants(db, role.id)]).toEqual([role.id, [...role.grants.keys()].filter((key) => key.startsWith("assistant.")).map((key) => key.split(".")[1]).sort()]);
		expect(grants(db, "role-custom")).toEqual([]);
		expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
	});

	const real = process.env.TLHP_REAL_DB;
	it.skipIf(!real || !existsSync(real))("runs on a copy of the real database and touches no other row", () => {
		const source = new DatabaseSync(real!, { readOnly: true });
		const db = new DatabaseSync(":memory:");
		db.prepare("ATTACH DATABASE ? AS goc").run(real!);
		for (const { name, sql: create } of source.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name IN ('role', 'role_permission', 'setting')").all() as { name: string; sql: string }[]) {
			db.exec(create);
			db.exec(`INSERT INTO main."${name}" SELECT * FROM goc."${name}"`);
		}
		const count = (table: string) => (db.prepare(`SELECT COUNT(*) AS n FROM main."${table}"`).get() as { n: number }).n;
		const [roles, permissions, settings] = [count("role"), count("role_permission"), count("setting")];
		db.exec(sql);
		expect([count("role"), count("setting"), count("assistant_usage")]).toEqual([roles, settings, 0]);
		expect(count("role_permission") - permissions).toBe(grants(db, "role-super-admin").length + grants(db, "role-admin").length);
	});
});
