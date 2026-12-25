// Cơ sở dữ liệu thử của chủ đề (RV-30) và chùa của bài (RV-28): bảng rút gọn của tests/helpers/d1.ts cộng các bảng của migration 0011
// (và bảng `book` của 0012), cùng tên cột. `topics: false`, `temple: false`, `books: false`: D1 chưa áp migration tương ứng.
import { createFakeD1, type FakeD1 } from "./d1";

export const TOPIC_DDL = `
create table topic (id text primary key, slug text not null, title text not null, group_name text not null default '', description text not null default '', keywords text not null default '[]',
  position integer not null default 0, status text not null default 'draft', merged_into text, created_at text, updated_at text, created_by text, updated_by text, deleted_at text, deleted_by text, version integer not null default 1);
create table topic_item (topic_id text not null, entity_type text not null, entity_id text not null, position integer not null default 0, primary key (topic_id, entity_type, entity_id));
`;
const BOOK_DDL = "create table book (id text primary key, slug text not null, title text not null, status text not null default 'draft', published_json text, deleted_at text);";

export function openTopicsDb({ topics = true, temple = true, books = true }: { topics?: boolean; temple?: boolean; books?: boolean } = {}): FakeD1 {
	const db = createFakeD1();
	if (topics) db.exec(TOPIC_DDL);
	if (temple) db.exec("alter table post add column temple text not null default ''");
	if (books) db.exec(BOOK_DDL);
	db.insert("category", { id: "c-video", slug: "video", name: "Video Phật Pháp", kind: "post" });
	db.insert("category", { id: "c-am", slug: "phap-am", name: "Pháp Âm", kind: "post" });
	db.insert("category", { id: "c-bai", slug: "bai-viet", name: "Bài Viết", kind: "post" });
	return db;
}

export const topic = (db: FakeD1, id: string, over: Record<string, unknown> = {}) => db.insert("topic", { id, slug: id, title: `Chủ đề ${id}`, group_name: "Tu tập – chuyển hóa", status: "published", ...over });
export const post = (db: FakeD1, id: string, over: Record<string, unknown> = {}) => db.insert("post", { id, slug: `bai-${id}`, title: `Bài ${id}`, section: "dong-chay-hoang-phap", category_id: "c-bai", published_date: "2026-08-20", ...over });
export const talk = (db: FakeD1, id: string, over: Record<string, unknown> = {}) => post(db, id, { section: "tri-tue-phat-phap", category_id: "c-am", ...over });
export const statue = (db: FakeD1, id: string, over: Record<string, unknown> = {}) => db.insert("statue", { id, slug: `tuong-${id}`, name: `Tượng ${id}`, ...over });
export const book = (db: FakeD1, id: string, over: Record<string, unknown> = {}) => db.insert("book", { id, slug: `sach-${id}`, title: `Sách ${id}`, status: "published", ...over });
export const tag = (db: FakeD1, topicId: string, type: "post" | "statue" | "book", id: string, position = 0) => db.insert("topic_item", { topic_id: topicId, entity_type: type, entity_id: id, position });
