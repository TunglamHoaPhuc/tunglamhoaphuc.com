// The volumes and chapters of a book (RV-24.3). Everything here is the draft: the site shows it after the next publish (books.ts).
import type { AuthContext, Authed } from "../auth/service";
import { num, text, type AdminStmt, type Row } from "../db";
import { ApiError, notFound } from "../http/errors";
import { newId } from "../ids";
import { cleanHtml, mediaIdsOf, mediaRows } from "../eventSeries/common";
import { revisionStatement } from "../revision";
import { registerTrashable } from "../trash";
import { audit, diffOf, staleVersion, stamp } from "../special/common";
import { emptyDoc } from "../../libs/eventSeries/document";
import { addressFor, emptySlug, nextVersion, slugLocked, write } from "./common";
import { findBook, getBook, outlineOf } from "./books";
import type { BookDetail, ChapterDetail } from "./types";

const TAKEN = "Địa chỉ này đã có chương khác của sách dùng.";
const conflict = () => new ApiError(409, "conflict", "Mục lục vừa được người khác sửa. Hãy tải lại trang rồi sắp xếp lại.");

// ------------------------------------------------------------------ volumes

async function findVolume(ctx: AuthContext, id: string): Promise<Row> {
	const row = await ctx.db.prepare("SELECT v.* FROM book_volume v JOIN book b ON b.id = v.book_id WHERE v.id = ? AND v.deleted_at IS NULL AND b.deleted_at IS NULL").bind(id).first();
	if (!row) throw notFound("Quyển");
	return row;
}

export async function addVolume(ctx: AuthContext, by: Authed, bookId: string, title: string): Promise<BookDetail> {
	await findBook(ctx, bookId);
	const id = newId("quyen", ctx.now().getTime());
	const now = stamp(ctx);
	await write(ctx, TAKEN, [
		ctx.db
			.prepare("INSERT INTO book_volume (id, book_id, title, position, version, created_at, updated_at, created_by, updated_by) VALUES (?1, ?2, ?3, (SELECT COALESCE(MAX(position), 0) + 1 FROM book_volume WHERE book_id = ?2 AND deleted_at IS NULL), 1, ?4, ?4, ?5, ?5)")
			.bind(id, bookId, title, now, by.user.id),
		audit(ctx, by, { action: "book_volume.create", entityType: "book_volume", entityId: id, after: { bookId, title } }),
	]);
	return getBook(ctx, bookId);
}

export async function renameVolume(ctx: AuthContext, by: Authed, id: string, version: number, title: string): Promise<BookDetail> {
	const row = await findVolume(ctx, id);
	staleVersion(row, version);
	await write(ctx, TAKEN, [
		ctx.db.prepare(`UPDATE book_volume SET ${nextVersion()}, title = ?, updated_by = ?, updated_at = ? WHERE id = ?`).bind(version, title, by.user.id, stamp(ctx), id),
		audit(ctx, by, { action: "book_volume.update", entityType: "book_volume", entityId: id, before: { title: row.title }, after: { title } }),
	]);
	return getBook(ctx, text(row.book_id));
}

/** To the trash, only when it holds no chapter. */
export async function deleteVolume(ctx: AuthContext, by: Authed, id: string): Promise<BookDetail> {
	const row = await findVolume(ctx, id);
	const held = num((await ctx.db.prepare("SELECT COUNT(*) AS n FROM book_chapter WHERE volume_id = ? AND deleted_at IS NULL").bind(id).first())?.n);
	if (held) throw new ApiError(409, "not_empty", `Quyển này còn ${held} chương. Hãy chuyển hoặc xóa các chương trước.`);
	const now = stamp(ctx);
	await write(ctx, TAKEN, [
		ctx.db
			.prepare(`UPDATE book_volume SET ${nextVersion("NOT EXISTS (SELECT 1 FROM book_chapter c WHERE c.volume_id = book_volume.id AND c.deleted_at IS NULL)")}, deleted_at = ?, deleted_by = ?, updated_at = ? WHERE id = ?`)
			.bind(num(row.version) || 1, now, by.user.id, now, id),
		audit(ctx, by, { action: "book_volume.trash", entityType: "book_volume", entityId: id, before: { title: row.title } }),
	]);
	return getBook(ctx, text(row.book_id));
}

/** The whole order at once: every volume of the book with its chapters. A list that no longer matches what is there is refused. */
export async function reorder(ctx: AuthContext, by: Authed, bookId: string, version: number, volumes: { id: string; chapters: string[] }[]): Promise<BookDetail> {
	staleVersion(await findBook(ctx, bookId), version);
	const outline = await outlineOf(ctx, bookId);
	const same = (a: string[], b: string[]) => a.length === b.length && new Set(a).size === a.length && a.every((id) => b.includes(id));
	const volumeIds = volumes.map((volume) => volume.id);
	if (!same(volumeIds, outline.map((volume) => volume.id)) || !same(volumes.flatMap((volume) => volume.chapters), outline.flatMap((volume) => volume.chapters.map((chapter) => chapter.id)))) throw conflict();
	const now = stamp(ctx);
	await write(ctx, TAKEN, [
		ctx.db
			.prepare(`UPDATE book SET ${nextVersion("(SELECT COUNT(*) FROM json_each(?) j JOIN book_volume v ON v.id = j.value WHERE v.deleted_at IS NULL) = ?")}, updated_by = ?, updated_at = ? WHERE id = ?`)
			.bind(version, JSON.stringify(volumeIds), volumeIds.length, by.user.id, now, bookId),
		ctx.db.prepare("UPDATE book_volume SET position = j.key + 1 FROM json_each(?) j WHERE book_volume.id = j.value AND book_volume.book_id = ?").bind(JSON.stringify(volumeIds), bookId),
		ctx.db
			.prepare("UPDATE book_chapter SET volume_id = json_extract(j.value, '$[1]'), position = json_extract(j.value, '$[2]') FROM json_each(?) j WHERE book_chapter.id = json_extract(j.value, '$[0]') AND book_chapter.book_id = ?")
			.bind(JSON.stringify(volumes.flatMap((volume) => volume.chapters.map((id, at) => [id, volume.id, at + 1]))), bookId),
		revisionStatement(ctx, by, "book", bookId, version + 1, { id: bookId, volumes }, "Sắp xếp mục lục"),
		audit(ctx, by, { action: "book.reorder", entityType: "book", entityId: bookId, after: { volumes: volumes.map((volume) => `${volume.id} (${volume.chapters.length} chương)`) } }),
	]);
	return getBook(ctx, bookId);
}

// ------------------------------------------------------------------ chapters

async function findChapter(ctx: AuthContext, id: string): Promise<Row> {
	const row = await ctx.db
		.prepare("SELECT c.*, json_extract(b.draft_json, '$.title') AS book_title, v.title AS volume_title FROM book_chapter c JOIN book b ON b.id = c.book_id JOIN book_volume v ON v.id = c.volume_id WHERE c.id = ? AND c.deleted_at IS NULL AND b.deleted_at IS NULL")
		.bind(id)
		.first();
	if (!row) throw notFound("Chương");
	return row;
}

export async function getChapter(ctx: AuthContext, id: string): Promise<ChapterDetail> {
	const row = await findChapter(ctx, id);
	const order = (await outlineOf(ctx, text(row.book_id))).flatMap((volume) => volume.chapters.map((chapter) => chapter.id));
	const at = order.indexOf(id);
	return {
		id,
		bookId: text(row.book_id),
		bookTitle: text(row.book_title),
		volumeTitle: text(row.volume_title),
		slug: text(row.slug),
		slugLocked: row.published_html !== null,
		title: text(row.title),
		bodyHtml: text(row.body_html),
		version: num(row.version) || 1,
		onSite: row.published_html !== null,
		prevId: order[at - 1] ?? null,
		nextId: order[at + 1] ?? null,
	};
}

const refusal = async (ctx: AuthContext, bookId: string, slug: string, exceptId = "") =>
	(await ctx.db.prepare("SELECT 1 AS yes FROM book_chapter WHERE book_id = ? AND slug = ? AND deleted_at IS NULL AND id != ?").bind(bookId, slug, exceptId).first()) ? TAKEN : null;

export async function addChapter(ctx: AuthContext, by: Authed, volumeId: string, title: string): Promise<ChapterDetail> {
	const volume = await findVolume(ctx, volumeId);
	const bookId = text(volume.book_id);
	const slug = await addressFor(undefined, title, "chuong", (value) => refusal(ctx, bookId, value));
	const id = newId("chuong", ctx.now().getTime());
	const now = stamp(ctx);
	await write(ctx, TAKEN, [
		ctx.db
			.prepare("INSERT INTO book_chapter (id, book_id, volume_id, slug, title, position, version, created_at, updated_at, created_by, updated_by) VALUES (?1, ?2, ?3, ?4, ?5, (SELECT COALESCE(MAX(position), 0) + 1 FROM book_chapter WHERE volume_id = ?3 AND deleted_at IS NULL), 1, ?6, ?6, ?7, ?7)")
			.bind(id, bookId, volumeId, slug, title, now, by.user.id),
		revisionStatement(ctx, by, "book_chapter", id, 1, { id, bookId, volumeId, slug, title, bodyHtml: "" }, "Tạo chương"),
		audit(ctx, by, { action: "book_chapter.create", entityType: "book_chapter", entityId: id, after: { bookId, slug, title } }),
	]);
	return getChapter(ctx, id);
}

/** `media_usage` of the draft text; the rows of the published text are written by a publish. */
async function draftUsage(ctx: AuthContext, id: string, html: string): Promise<AdminStmt[]> {
	const known = await mediaRows(ctx.db, await mediaIdsOf({ ...emptyDoc("", "", ""), introHtml: html }));
	return [
		ctx.db.prepare("DELETE FROM media_usage WHERE entity_type = 'book_chapter' AND entity_id = ? AND field = 'draft'").bind(id),
		ctx.db.prepare("INSERT OR IGNORE INTO media_usage (media_id, entity_type, entity_id, field) SELECT value, 'book_chapter', ?, 'draft' FROM json_each(?)").bind(id, JSON.stringify([...known.keys()])),
	];
}

export async function saveChapter(ctx: AuthContext, by: Authed, id: string, version: number, input: { title: string; slug?: string; bodyHtml: string }): Promise<ChapterDetail> {
	const row = await findChapter(ctx, id);
	staleVersion(row, version);
	const bookId = text(row.book_id);
	const oldSlug = text(row.slug);
	if (input.slug !== undefined && !input.slug.trim()) throw emptySlug();
	const moves = input.slug !== undefined && input.slug !== oldSlug;
	if (moves && row.published_html !== null) throw slugLocked();
	const slug = moves ? await addressFor(input.slug, input.title, "chuong", (value) => refusal(ctx, bookId, value, id)) : oldSlug;
	const bodyHtml = await cleanHtml(ctx.db, input.bodyHtml);
	const before = { title: text(row.title), slug: oldSlug, size: text(row.body_html).length };
	const after = { title: input.title, slug, size: bodyHtml.length };
	await write(ctx, TAKEN, [
		ctx.db
			.prepare(`UPDATE book_chapter SET ${nextVersion("(slug = ? OR published_html IS NULL)")}, title = ?, slug = ?, body_html = ?, updated_by = ?, updated_at = ? WHERE id = ?`)
			.bind(version, slug, input.title, slug, bodyHtml, by.user.id, stamp(ctx), id),
		...(await draftUsage(ctx, id, bodyHtml)),
		revisionStatement(ctx, by, "book_chapter", id, version + 1, { id, bookId, slug, title: input.title, bodyHtml }, "Lưu bản nháp"),
		audit(ctx, by, { action: "book_chapter.update", entityType: "book_chapter", entityId: id, before: diffOf(before, after, "before"), after: diffOf(before, after, "after") }),
	]);
	return getChapter(ctx, id);
}

/** To the trash. A chapter that is on the site stays there until the book is published again. */
export async function deleteChapter(ctx: AuthContext, by: Authed, id: string): Promise<BookDetail> {
	const row = await findChapter(ctx, id);
	const now = stamp(ctx);
	await write(ctx, TAKEN, [
		ctx.db.prepare(`UPDATE book_chapter SET ${nextVersion()}, deleted_at = ?, deleted_by = ?, updated_at = ? WHERE id = ?`).bind(num(row.version) || 1, now, by.user.id, now, id),
		audit(ctx, by, { action: "book_chapter.trash", entityType: "book_chapter", entityId: id, before: { bookId: row.book_id, title: row.title, slug: row.slug } }),
	]);
	return getBook(ctx, text(row.book_id));
}

// ------------------------------------------------------------------ the trash

/** Restoring needs the book (and volume) back first; removing for good waits until the site no longer reads the text. */
async function guard(ctx: AuthContext, column: "id" | "volume_id", table: "book_chapter" | "book_volume", id: string, action: "update" | "delete"): Promise<void> {
	if (action === "update") {
		const parent = await ctx.db.prepare(`SELECT b.deleted_at AS book, ${table === "book_chapter" ? "(SELECT v.deleted_at FROM book_volume v WHERE v.id = x.volume_id)" : "NULL"} AS volume FROM ${table} x JOIN book b ON b.id = x.book_id WHERE x.id = ?`).bind(id).first();
		if (text(parent?.book)) throw new ApiError(409, "book_deleted", "Không khôi phục được: sách của mục này cũng đang ở thùng rác. Hãy khôi phục sách trước.");
		if (text(parent?.volume)) throw new ApiError(409, "volume_deleted", "Không khôi phục được: quyển của chương này cũng đang ở thùng rác. Hãy khôi phục quyển trước.");
		return;
	}
	const live = await ctx.db.prepare(`SELECT 1 AS yes FROM book_chapter c JOIN book b ON b.id = c.book_id WHERE c.${column} = ? AND c.published_html IS NOT NULL AND b.status = 'published' AND b.deleted_at IS NULL`).bind(id).first();
	if (live) throw new ApiError(409, "still_live", "Trang công khai còn đang đọc chương này. Hãy xuất bản lại sách trước, rồi xóa vĩnh viễn.");
}

registerTrashable({
	type: "book_volume",
	label: "Quyển sách",
	table: "book_volume",
	titleSql: "title || COALESCE(' (' || (SELECT b.title FROM book b WHERE b.id = book_volume.book_id) || ')', '')",
	module: "books",
	// It shows on the site after a publish only.
	isLive: () => false,
	hasCreatedBy: true,
	guard: (ctx, _by, id, action) => guard(ctx, "volume_id", "book_volume", id, action),
	purge: (ctx, _by, id) => [
		ctx.db.prepare("DELETE FROM revision WHERE entity_type = 'book_chapter' AND entity_id IN (SELECT id FROM book_chapter WHERE volume_id = ? AND deleted_at IS NOT NULL)").bind(id),
		ctx.db.prepare("DELETE FROM media_usage WHERE entity_type = 'book_chapter' AND entity_id IN (SELECT id FROM book_chapter WHERE volume_id = ? AND deleted_at IS NOT NULL)").bind(id),
		ctx.db.prepare("DELETE FROM book_chapter WHERE volume_id = ? AND deleted_at IS NOT NULL").bind(id),
	],
});
registerTrashable({
	type: "book_chapter",
	label: "Chương sách",
	table: "book_chapter",
	titleSql: "title || COALESCE(' (' || (SELECT b.title FROM book b WHERE b.id = book_chapter.book_id) || ')', '')",
	module: "books",
	isLive: () => false,
	hasCreatedBy: true,
	guard: (ctx, _by, id, action) => guard(ctx, "id", "book_chapter", id, action),
	purge: (ctx, _by, id) => [
		ctx.db.prepare("DELETE FROM revision WHERE entity_type = 'book_chapter' AND entity_id = ?").bind(id),
		ctx.db.prepare("DELETE FROM media_usage WHERE entity_type = 'book_chapter' AND entity_id = ?").bind(id),
	],
});
