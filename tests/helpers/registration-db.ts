// D1 giả cho phần đăng ký khóa tu (CK-01): các bảng của createFakeD1 cộng những gì migration 0000 và 0013 của www thêm cho nó, chép đúng tên,
// ràng buộc và chỉ mục duy nhất. `wwwDb()` thì dựng từ CHÍNH các migration của www (cần TLHP_WWW_SRC), để bản chép này không lệch.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { D1Like } from "@/lib/tlhp-content/sources/d1";
import { createFakeD1, d1Over } from "./d1";

const REGISTRATION = `
alter table calendar_event add registration_status text not null default 'closed';
create table registration (id integer primary key autoincrement not null, code text not null, event_id text not null, full_name text not null, dharma_name text default '' not null, phone text not null,
  email text default '' not null, participants integer default 1 not null, note text default '' not null, status text default 'new' not null, created_at text not null,
  phone_key text default '' not null, consent_at text, retention_days integer, confirm_hash text, updated_at text, version integer default 1 not null,
  foreign key (event_id) references calendar_event(id));
create unique index registration_code_unique on registration (code);
create unique index registration_event_phone on registration (event_id, phone_key) where phone_key <> '' and status <> 'cancelled';
create unique index registration_confirm on registration (confirm_hash) where confirm_hash is not null;
create table registration_salt (day text primary key not null, salt text not null, created_at text not null);
create table registration_throttle (key text primary key not null, day text not null, count integer default 0 not null);
`;

export type RegistrationDb = { d1: D1Like; exec(sql: string): void; event(row?: Record<string, unknown>): void; rows(sql: string): Promise<Record<string, unknown>[]> };

/** Buổi tu mẫu: 10 và 11/01/2027, đang mở đăng ký. */
const EVENT = { id: "ev-1", slug: "khoa-tu-thu", title: "Khóa tu thử", start_date: "2027-01-10", end_date: "2027-01-11", times: '[{"label":"Sáng","time":"08:00 - 11:00"},{"label":"Chiều","time":"14:00 - 17:00"}]', location: "Chánh điện", status: "published", registration_status: "open" };

export function registrationDb(): RegistrationDb {
	const db = createFakeD1();
	db.exec(REGISTRATION);
	return {
		d1: db,
		exec: db.exec,
		event: (row = {}) => db.insert("calendar_event", { ...EVENT, ...row }),
		rows: async (sql) => (await db.prepare(sql).bind().all<Record<string, unknown>>()).results,
	};
}

export const WWW_MIGRATIONS = process.env.TLHP_WWW_SRC ? path.resolve(process.env.TLHP_WWW_SRC, "..", "migrations") : "";
export const SKIP_WWW: string | false = WWW_MIGRATIONS && existsSync(path.join(WWW_MIGRATIONS, "0013_dang-ky-khoa-tu.sql")) ? false : "TLHP_WWW_SRC chưa đặt, hoặc www chưa có migration 0013: bỏ qua";

export function wwwDb(): RegistrationDb {
	const sqlite = new DatabaseSync(":memory:");
	for (const name of readdirSync(WWW_MIGRATIONS).filter((file) => file.endsWith(".sql")).sort()) sqlite.exec(readFileSync(path.join(WWW_MIGRATIONS, name), "utf8"));
	return {
		d1: d1Over(sqlite),
		exec: (sql) => sqlite.exec(sql),
		event(row = {}) {
			const now = "2026-12-01T00:00:00.000Z";
			const full = { ...EVENT, created_at: now, updated_at: now, ...row };
			const known = new Set((sqlite.prepare("select name from pragma_table_info('calendar_event')").all() as { name: string }[]).map(({ name }) => name));
			const columns = Object.keys(full).filter((name) => known.has(name));
			sqlite.prepare(`insert into calendar_event (${columns.join(",")}) values (${columns.map(() => "?").join(",")})`).run(...(columns.map((name) => (full as Record<string, unknown>)[name]) as never[]));
		},
		rows: async (sql) => sqlite.prepare(sql).all() as Record<string, unknown>[],
	};
}
