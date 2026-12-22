// Cơ sở dữ liệu thử của dòng sự kiện và kỳ (RV-33) trên SQLite thật. Có migration 0009 của cây admin (TLHP_WWW_SRC trỏ tới thư mục `src`
// của nó) thì áp ĐỦ các migration thật; chưa có thì dùng bảng rút gọn của tests/helpers/d1.ts cộng ba bảng viết theo đặc tả mục 4.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { emptyDoc, emptyTalk, type EventDoc } from "@/lib/event-series/document";
import type { D1Like } from "@/lib/tlhp-content/sources/d1";
import { createFakeD1, d1Over } from "./d1";

const MIGRATIONS = process.env.TLHP_WWW_SRC ? path.resolve(process.env.TLHP_WWW_SRC, "../migrations") : "";
const FILES = MIGRATIONS && existsSync(MIGRATIONS) ? readdirSync(MIGRATIONS).filter((name) => /^\d{4}_.*\.sql$/.test(name)).sort() : [];
/** Đang chạy với migration 0009 thật của admin. */
export const REAL_0009 = FILES.some((name) => name.startsWith("0009"));

export const SPEC_DDL = `
create table event_series (id text primary key not null, slug text not null, title text not null, description text default '' not null, cover_media_id text references media(id), position integer default 0 not null,
  status text default 'published' not null, created_at text, updated_at text, created_by text, updated_by text, deleted_at text, deleted_by text, version integer default 1 not null);
create unique index event_series_slug on event_series (slug) where deleted_at is null;
create table event_instance (id text primary key not null, series_id text not null references event_series(id), slug text not null, title text not null, start_date text not null, end_date text not null,
  status text default 'draft' not null, draft_json text not null, published_json text, published_at text, first_published_at text, preview_nonce text not null, publishing_at text,
  created_at text, updated_at text, created_by text, updated_by text, deleted_at text, deleted_by text, version integer default 1 not null);
create unique index event_instance_slug on event_instance (series_id, slug) where deleted_at is null;
create index event_instance_series on event_instance (series_id, start_date);
create table event_instance_link (instance_id text not null references event_instance(id), entity_type text not null, entity_id text not null, role text not null, talk_key text default '' not null,
  managed integer default 0 not null, synced text, position integer default 0 not null, primary key (entity_type, entity_id));
create index event_instance_link_instance on event_instance_link (instance_id);
`;

export type EventDb = {
	db: D1Like;
	insert(table: string, row: Record<string, unknown>): void;
	exec(sql: string): void;
};

export function openEventDb({ tables = true }: { tables?: boolean } = {}): EventDb {
	if (REAL_0009) {
		const sqlite = new DatabaseSync(":memory:");
		for (const file of FILES) if (tables || !file.startsWith("0009")) sqlite.exec(readFileSync(path.join(MIGRATIONS, file), "utf8"));
		return {
			db: d1Over(sqlite),
			exec: (sql) => sqlite.exec(sql),
			insert(table, row) {
				const columns = Object.keys(row);
				sqlite.prepare(`insert into ${table} (${columns.join(",")}) values (${columns.map(() => "?").join(",")})`).run(...(Object.values(row) as never[]));
			},
		};
	}
	const fake = createFakeD1();
	// Bảng rút gọn chỉ có cột mà các test cũ cần; `media` thật có thêm kích thước và chữ thay ảnh.
	fake.exec("alter table media add column width integer; alter table media add column height integer; alter table media add column alt text;");
	if (tables) fake.exec(SPEC_DDL);
	return { db: fake, exec: fake.exec, insert: fake.insert };
}

export const media = (t: EventDb, id: string, key = `tunglamhoaphuc2/x/${id}.webp`) => t.insert("media", { id, r2_key: key });
export const series = (t: EventDb, id: string, over: Record<string, unknown> = {}) => t.insert("event_series", { id, slug: id, title: `Dòng ${id}`, description: `Giới thiệu ${id}`, ...over });

type InstanceInput = { id: string; series: string; slug?: string; status?: string; published?: EventDoc | string | null; draft?: EventDoc | string; over?: Record<string, unknown> };
const json = (doc: EventDoc | string) => (typeof doc === "string" ? doc : JSON.stringify(doc));

/** Một kỳ. Cột tiêu đề và ngày theo bản NHÁP, như admin ghi. */
export function instance(t: EventDb, { id, series: seriesId, slug = id, status = "published", published = null, draft, over = {} }: InstanceInput) {
	const draftDoc = draft ?? published ?? emptyDoc(id, "2026-01-01");
	const head = typeof draftDoc === "string" ? { title: id, startDate: "2026-01-01", endDate: "2026-01-01" } : draftDoc;
	t.insert("event_instance", {
		id, series_id: seriesId, slug, title: head.title, start_date: head.startDate, end_date: head.endDate, status, draft_json: json(draftDoc), published_json: published === null ? null : json(published),
		published_at: published === null ? null : "2026-09-01T03:00:00.000Z", preview_nonce: `nonce-${id}`, ...over,
	});
}

export const doc = (title: string, start: string, over: Partial<EventDoc> = {}): EventDoc => ({ ...emptyDoc(title, start, over.endDate ?? start), ...over });
export const talk = (key: string, over: Partial<EventDoc["talks"][number]> = {}) => ({ ...emptyTalk(key), title: `Pháp thoại ${key}`, ...over });

export const post = (t: EventDb, id: string, over: Record<string, unknown> = {}) => t.insert("post", { id, slug: `bai-${id}`, title: `Bài ${id}`, section: "dong-chay-hoang-phap", published_date: "2026-08-20", ...over });
export const calendarEvent = (t: EventDb, id: string, over: Record<string, unknown> = {}) => t.insert("calendar_event", { id, slug: `lich-${id}`, title: `Sự kiện ${id}`, start_date: "2026-08-27", end_date: "2026-08-27", ...over });
export const link = (t: EventDb, instanceId: string, type: "calendar_event" | "post", entityId: string, over: Record<string, unknown> = {}) => t.insert("event_instance_link", { instance_id: instanceId, entity_type: type, entity_id: entityId, role: "linked", managed: 0, ...over });

/** Ký mã xem thử đúng công thức của đặc tả mục 5 (admin ký, V3 chỉ kiểm). */
export async function signToken(parts: unknown[], secret: string): Promise<string> {
	const enc = new TextEncoder();
	const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
	const payload = b64url(enc.encode(JSON.stringify(parts)));
	const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
	return `${payload}.${b64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`preview:${payload}`))))}`;
}
