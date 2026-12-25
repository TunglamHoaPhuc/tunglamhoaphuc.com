// Cơ sở dữ liệu thử của sách (RV-24) trên SQLite thật. Có migration 0012 của cây admin (TLHP_WWW_SRC) thì áp đủ migration thật; chưa có thì dùng
// bảng rút gọn của tests/helpers/d1.ts cộng ba bảng sách.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { emptyMeta, type BookMeta } from "@/lib/books/document";
import type { D1Like } from "@/lib/tlhp-content/sources/d1";
import { createFakeD1, d1Over } from "./d1";

const MIGRATIONS = process.env.TLHP_WWW_SRC ? path.resolve(process.env.TLHP_WWW_SRC, "../migrations") : "";
const FILES = MIGRATIONS && existsSync(MIGRATIONS) ? readdirSync(MIGRATIONS).filter((name) => /^\d{4}_.*\.sql$/.test(name)).sort() : [];
export const REAL_0012 = FILES.some((name) => name.startsWith("0012"));

const DDL = `
create table book (id text primary key, slug text, title text, position integer default 0, status text default 'draft', draft_json text, published_json text, published_at text, first_published_at text, deleted_at text);
create table book_volume (id text primary key, book_id text, title text, position integer default 0, deleted_at text);
create table book_chapter (id text primary key, book_id text, volume_id text, slug text, title text, position integer default 0, body_html text default '', published_html text, deleted_at text);
`;

export type BooksDb = { db: D1Like; insert(table: string, row: Record<string, unknown>): void; exec(sql: string): void };

export function openBooksDb({ tables = true }: { tables?: boolean } = {}): BooksDb {
	if (!REAL_0012) {
		const fake = createFakeD1();
		if (tables) fake.exec(DDL);
		return { db: fake, insert: fake.insert, exec: fake.exec };
	}
	const sqlite = new DatabaseSync(":memory:");
	for (const file of FILES) if (tables || !file.startsWith("0012")) sqlite.exec(readFileSync(path.join(MIGRATIONS, file), "utf8"));
	return {
		db: d1Over(sqlite),
		exec: (sql) => sqlite.exec(sql),
		insert(table, row) {
			const columns = Object.keys(row);
			sqlite.prepare(`insert into ${table} (${columns.join(",")}) values (${columns.map(() => "?").join(",")})`).run(...(Object.values(row) as never[]));
		},
	};
}

type Volume = { title: string; chapters: { slug: string; title: string; html: string; draft?: string }[] };

/** Một sách với các chương; lời văn nháp khác lời văn đã xuất bản để test bắt được việc lộ bản nháp. */
export function addBook(t: BooksDb, slug: string, { meta = {}, volumes, over = {} }: { meta?: Partial<BookMeta>; volumes: Volume[]; over?: Record<string, unknown> }) {
	const id = `id-${slug}`;
	const doc = { ...emptyMeta(`Sách ${slug}`), ...meta };
	const toc = volumes.map((volume, v) => ({ id: `${id}-q${v}`, title: volume.title, chapters: volume.chapters.map((chapter, c) => ({ id: `${id}-q${v}-c${c}`, slug: chapter.slug, title: chapter.title })) }));
	t.insert("book", { id, slug, title: "Tên bản nháp", status: "published", draft_json: JSON.stringify({ ...doc, title: "Tên bản nháp" }), published_json: JSON.stringify({ ...doc, volumes: toc }), published_at: "2026-12-20T03:00:00.000Z", first_published_at: "2026-12-10T03:00:00.000Z", ...over });
	volumes.forEach((volume, v) => {
		t.insert("book_volume", { id: `${id}-q${v}`, book_id: id, title: volume.title, position: v });
		volume.chapters.forEach((chapter, c) => t.insert("book_chapter", { id: `${id}-q${v}-c${c}`, book_id: id, volume_id: `${id}-q${v}`, slug: chapter.slug, title: chapter.title, position: c, body_html: chapter.draft ?? "<p>BẢN NHÁP</p>", published_html: chapter.html }));
	});
	return id;
}
