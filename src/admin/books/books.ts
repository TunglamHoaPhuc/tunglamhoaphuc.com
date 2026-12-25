// Sách (RV-24.3): the book itself, from draft to the public copy. Every write is one batch: the change, a revision, the pictures in use and
// the audit entry. The public reads `published_json` and `book_chapter.published_html` only, and those are written here alone.
import type { AuthContext, Authed } from "../auth/service";
import { num, text, type Row } from "../db";
import { ApiError, notFound } from "../http/errors";
import { newId } from "../ids";
import { mediaPath, replaceUsageStatements, thumbAt } from "../media/service";
import { revisionStatement } from "../revision";
import { registerTrashable } from "../trash";
import { audit, checkMedia, diffOf, mayChangeLive, staleVersion, stamp } from "../special/common";
import { emptyMeta, readMeta, readPublished, type BookMeta, type PublishedBook } from "../../libs/books/document";
import { addressFor, emptySlug, nextVersion, slugLocked, write } from "./common";
import type { BookDetail, BookItem, BookStatus, VolumeRow } from "./types";

const SECTION = "tri-tue-phat-phap";
export const publicPathOf = (slug: string) => `/${SECTION}/${slug}`;
const TAKEN = "Địa chỉ này đã có sách khác dùng.";
/** Pages of the public site that would hide a book with the same address. */
const RESERVED = ["bo", "xem-thu", "hoc-tieng-tang"];

/** The newest change to the book, its volumes or its chapters (a deletion included). */
const TOUCHED = `MAX(COALESCE(b.updated_at, ''), COALESCE((SELECT MAX(v.updated_at) FROM book_volume v WHERE v.book_id = b.id), ''), COALESCE((SELECT MAX(c.updated_at) FROM book_chapter c WHERE c.book_id = b.id), ''))`;
const SELECT = `SELECT b.*, m.r2_key AS cover_key, m.url AS cover_url, m.mime AS cover_mime,
	(SELECT COUNT(*) FROM book_chapter c WHERE c.book_id = b.id AND c.deleted_at IS NULL) AS chapter_count,
	(b.published_at IS NULL OR ${TOUCHED} > b.published_at OR EXISTS (SELECT 1 FROM book_chapter c WHERE c.book_id = b.id AND c.deleted_at IS NULL AND c.published_html IS NULL)) AS has_changes
	FROM book b LEFT JOIN media m ON m.id = json_extract(b.draft_json, '$.coverMediaId')`;

const metaOf = (row: Row): BookMeta => readMeta(row.draft_json) ?? emptyMeta(text(row.title));

function itemOf(row: Row): BookItem {
	const meta = metaOf(row);
	const cover = row.cover_key || row.cover_url ? mediaPath(text(row.cover_key) || null, text(row.cover_url) || null) : null;
	return {
		id: text(row.id),
		slug: text(row.slug),
		title: meta.title,
		author: meta.author,
		coverUrl: cover && thumbAt(cover, text(row.cover_mime)),
		status: text(row.status) as BookStatus,
		chapterCount: num(row.chapter_count),
		hasChanges: num(row.has_changes) === 1,
		publicPath: publicPathOf(text(row.slug)),
		version: num(row.version) || 1,
	};
}

export async function findBook(ctx: AuthContext, id: string): Promise<Row> {
	const row = await ctx.db.prepare(`${SELECT} WHERE b.id = ? AND b.deleted_at IS NULL`).bind(id).first();
	if (!row) throw notFound("Sách");
	return row;
}

export async function listBooks(ctx: AuthContext): Promise<BookItem[]> {
	const { results } = await ctx.db.prepare(`${SELECT} WHERE b.deleted_at IS NULL ORDER BY b.position, b.title, b.id`).all();
	return results.map(itemOf);
}

/** The volumes of a book and their chapters, in order, without the texts. */
export async function outlineOf(ctx: AuthContext, bookId: string): Promise<VolumeRow[]> {
	const [volumes, chapters] = await Promise.all([
		ctx.db.prepare("SELECT id, title, version FROM book_volume WHERE book_id = ? AND deleted_at IS NULL ORDER BY position, id").bind(bookId).all(),
		ctx.db.prepare("SELECT id, volume_id, slug, title, version, length(body_html) AS size, published_html IS NOT NULL AS on_site FROM book_chapter WHERE book_id = ? AND deleted_at IS NULL ORDER BY position, id").bind(bookId).all(),
	]);
	return volumes.results.map((volume) => ({
		id: text(volume.id),
		title: text(volume.title),
		version: num(volume.version),
		chapters: chapters.results
			.filter((chapter) => chapter.volume_id === volume.id)
			.map((chapter) => ({ id: text(chapter.id), slug: text(chapter.slug), title: text(chapter.title), version: num(chapter.version), length: num(chapter.size), onSite: num(chapter.on_site) === 1 })),
	}));
}

export async function getBook(ctx: AuthContext, id: string): Promise<BookDetail> {
	const row = await findBook(ctx, id);
	return { ...itemOf(row), slugLocked: !!text(row.first_published_at), meta: metaOf(row), volumes: await outlineOf(ctx, id), publishedAt: text(row.published_at) || null };
}

/** Why a book cannot have this address, or null. The five old books' addresses are free on purpose: a book published here takes their place. */
async function refusal(ctx: AuthContext, slug: string, exceptId = ""): Promise<string | null> {
	if (RESERVED.includes(slug)) return `Địa chỉ "${slug}" đã dành cho trang khác của Trí Tuệ Phật Pháp. Hãy chọn địa chỉ khác.`;
	const row = await ctx.db
		.prepare(
			`SELECT EXISTS (SELECT 1 FROM book WHERE slug = ?1 AND deleted_at IS NULL AND id != ?2) AS book,
				EXISTS (SELECT 1 FROM category WHERE kind = 'post' AND section = '${SECTION}' AND slug = ?1) OR EXISTS (SELECT 1 FROM post WHERE section = '${SECTION}' AND slug = ?1 AND deleted_at IS NULL) AS page`,
		)
		.bind(slug, exceptId)
		.first();
	if (num(row?.book)) return TAKEN;
	return num(row?.page) ? "Địa chỉ này đã có bài viết hoặc chuyên mục của Trí Tuệ Phật Pháp dùng." : null;
}

const coverUses = (draft: BookMeta, published: BookMeta | null) => [
	...(draft.coverMediaId ? [{ mediaId: draft.coverMediaId, field: "draft" }] : []),
	...(published?.coverMediaId ? [{ mediaId: published.coverMediaId, field: "published" }] : []),
];

/** A new book has one volume, so chapters can be written at once; a book in several volumes gets the others on the screen. */
export async function createBook(ctx: AuthContext, by: Authed, input: { title: string }): Promise<BookDetail> {
	const slug = await addressFor(undefined, input.title, "sach", (value) => refusal(ctx, value));
	const last = await ctx.db.prepare("SELECT COALESCE(MAX(position), 0) AS n FROM book WHERE deleted_at IS NULL").first();
	const time = ctx.now().getTime();
	const [id, volumeId] = [newId("sach", time), newId("quyen", time)];
	const now = stamp(ctx);
	const meta = emptyMeta(input.title);
	await write(ctx, TAKEN, [
		ctx.db.prepare("INSERT INTO book (id, slug, title, position, status, draft_json, version, created_at, updated_at, created_by, updated_by) VALUES (?, ?, ?, ?, 'draft', ?, 1, ?, ?, ?, ?)").bind(id, slug, meta.title, num(last?.n) + 1, JSON.stringify(meta), now, now, by.user.id, by.user.id),
		ctx.db.prepare("INSERT INTO book_volume (id, book_id, title, position, version, created_at, updated_at, created_by, updated_by) VALUES (?, ?, 'Quyển 1', 1, 1, ?, ?, ?, ?)").bind(volumeId, id, now, now, by.user.id, by.user.id),
		revisionStatement(ctx, by, "book", id, 1, { id, slug, ...meta }, "Tạo sách"),
		audit(ctx, by, { action: "book.create", entityType: "book", entityId: id, after: { slug, title: meta.title } }),
	]);
	return getBook(ctx, id);
}

/** Saves the draft: nothing changes on the site before the next publish. */
export async function saveBook(ctx: AuthContext, by: Authed, id: string, version: number, meta: BookMeta, typedSlug?: string): Promise<BookDetail> {
	const row = await findBook(ctx, id);
	staleVersion(row, version);
	const before = metaOf(row);
	if (meta.coverMediaId !== before.coverMediaId) await checkMedia(ctx, "coverMediaId", meta.coverMediaId);
	const oldSlug = text(row.slug);
	if (typedSlug !== undefined && !typedSlug.trim()) throw emptySlug();
	const moves = typedSlug !== undefined && typedSlug !== oldSlug;
	if (moves && text(row.first_published_at)) throw slugLocked();
	const slug = moves ? await addressFor(typedSlug, meta.title, "sach", (value) => refusal(ctx, value, id)) : oldSlug;
	const published = readPublished(row.published_json);
	const now = stamp(ctx);
	const [oldAll, newAll] = [{ slug: oldSlug, ...before }, { slug, ...meta }];
	await write(ctx, TAKEN, [
		ctx.db
			// `title` is the name the site shows, so it follows the draft only until the first publish. The guard asks again about the address.
			.prepare(`UPDATE book SET ${nextVersion("(slug = ? OR first_published_at IS NULL)")}, slug = ?, title = CASE WHEN published_json IS NULL THEN ? ELSE title END, draft_json = ?, updated_by = ?, updated_at = ? WHERE id = ?`)
			.bind(version, slug, slug, meta.title, JSON.stringify(meta), by.user.id, now, id),
		...replaceUsageStatements(ctx, "book", id, coverUses(meta, published)),
		revisionStatement(ctx, by, "book", id, version + 1, { id, ...newAll }, "Lưu bản nháp"),
		audit(ctx, by, { action: "book.update", entityType: "book", entityId: id, before: diffOf(oldAll, newAll, "before"), after: diffOf(oldAll, newAll, "after") }),
	]);
	return getBook(ctx, id);
}

/** Copies the draft (the book, its order and every text) to what the public reads. */
export async function publishBook(ctx: AuthContext, by: Authed, id: string, version: number): Promise<BookDetail> {
	const row = await findBook(ctx, id);
	staleVersion(row, version);
	const meta = metaOf(row);
	const outline = (await outlineOf(ctx, id)).filter((volume) => volume.chapters.length > 0);
	const chapters = outline.flatMap((volume) => volume.chapters);
	if (!chapters.length) throw new ApiError(400, "not_ready", "Sách chưa có chương nào nên chưa xuất bản được.");
	const empty = chapters.filter((chapter) => chapter.length === 0);
	if (empty.length) throw new ApiError(400, "not_ready", `Còn ${empty.length} chương chưa có chữ: ${empty.slice(0, 5).map((chapter) => chapter.title).join("; ")}${empty.length > 5 ? "…" : ""}. Hãy viết nội dung hoặc xóa chương đó.`);
	await checkMedia(ctx, "coverMediaId", meta.coverMediaId);
	const copy: PublishedBook = { ...meta, volumes: outline.map((volume) => ({ id: volume.id, title: volume.title, chapters: volume.chapters.map(({ id: chapterId, slug, title }) => ({ id: chapterId, slug, title })) })) };
	const now = stamp(ctx);
	await write(ctx, TAKEN, [
		ctx.db
			// The guard asks again whether every chapter of the copy is still there: one deleted in between would leave a dead link.
			.prepare(
				`UPDATE book SET ${nextVersion("(SELECT COUNT(*) FROM json_each(?) j JOIN book_chapter c ON c.id = j.value WHERE c.book_id = book.id AND c.deleted_at IS NULL) = ?")}, title = ?, status = 'published', published_json = ?, published_at = ?, first_published_at = COALESCE(first_published_at, ?), updated_by = ?, updated_at = ? WHERE id = ?`,
			)
			.bind(version, JSON.stringify(chapters.map((chapter) => chapter.id)), chapters.length, meta.title, JSON.stringify(copy), now, now, by.user.id, now, id),
		ctx.db.prepare("UPDATE book_chapter SET published_html = CASE WHEN deleted_at IS NULL THEN body_html END WHERE book_id = ?").bind(id),
		...replaceUsageStatements(ctx, "book", id, coverUses(meta, meta)),
		// What the texts use now is what the published texts use.
		ctx.db.prepare("DELETE FROM media_usage WHERE entity_type = 'book_chapter' AND field = 'published' AND entity_id IN (SELECT id FROM book_chapter WHERE book_id = ?)").bind(id),
		ctx.db.prepare("INSERT OR IGNORE INTO media_usage (media_id, entity_type, entity_id, field) SELECT u.media_id, u.entity_type, u.entity_id, 'published' FROM media_usage u JOIN book_chapter c ON c.id = u.entity_id WHERE u.entity_type = 'book_chapter' AND u.field = 'draft' AND c.book_id = ? AND c.deleted_at IS NULL").bind(id),
		revisionStatement(ctx, by, "book", id, version + 1, { id, slug: text(row.slug), ...copy }, "Xuất bản"),
		audit(ctx, by, { action: "book.publish", entityType: "book", entityId: id, before: { status: row.status }, after: { status: "published", title: meta.title, chapters: chapters.length, pdf: meta.pdfAllowed ? (meta.pdf?.key ?? null) : null } }),
	]);
	return getBook(ctx, id);
}

export async function unpublishBook(ctx: AuthContext, by: Authed, id: string, version: number): Promise<BookDetail> {
	const row = await findBook(ctx, id);
	staleVersion(row, version);
	if (row.status !== "published") throw new ApiError(409, "not_live", "Sách này đang không hiện trên trang.");
	await write(ctx, TAKEN, [
		ctx.db.prepare(`UPDATE book SET ${nextVersion()}, status = 'hidden', updated_by = ? WHERE id = ?`).bind(version, by.user.id, id),
		revisionStatement(ctx, by, "book", id, version + 1, { id, slug: text(row.slug), ...metaOf(row) }, "Gỡ khỏi trang"),
		audit(ctx, by, { action: "book.unpublish", entityType: "book", entityId: id, before: { status: "published" }, after: { status: "hidden" } }),
	]);
	return getBook(ctx, id);
}

/** To the trash, with its volumes and chapters: they come back with it. */
export async function deleteBook(ctx: AuthContext, by: Authed, id: string): Promise<void> {
	const row = await findBook(ctx, id);
	mayChangeLive(by, "books", row.status === "published");
	const version = num(row.version) || 1;
	const now = stamp(ctx);
	await write(ctx, TAKEN, [
		// The guard asks again about the status: a person without the publish right must not take off a book published in between.
		ctx.db.prepare(`UPDATE book SET ${nextVersion("status = ?")}, deleted_at = ?, deleted_by = ?, updated_at = ? WHERE id = ?`).bind(version, text(row.status), now, by.user.id, now, id),
		revisionStatement(ctx, by, "book", id, version + 1, { id, slug: text(row.slug), ...metaOf(row) }, "Đưa vào thùng rác"),
		audit(ctx, by, { action: "book.trash", entityType: "book", entityId: id, before: { title: row.title, slug: row.slug, status: row.status } }),
	]);
}

registerTrashable({
	type: "book",
	label: "Sách",
	table: "book",
	titleSql: "title",
	module: "books",
	isLive: (row) => text(row.status) === "published",
	hasCreatedBy: true,
	purge: (ctx, _by, id) => [
		ctx.db.prepare("DELETE FROM revision WHERE (entity_type = 'book' AND entity_id = ?1) OR (entity_type = 'book_chapter' AND entity_id IN (SELECT id FROM book_chapter WHERE book_id = ?1))").bind(id),
		ctx.db.prepare("DELETE FROM media_usage WHERE (entity_type = 'book' AND entity_id = ?1) OR (entity_type = 'book_chapter' AND entity_id IN (SELECT id FROM book_chapter WHERE book_id = ?1))").bind(id),
		ctx.db.prepare("DELETE FROM book_chapter WHERE book_id = ?").bind(id),
		ctx.db.prepare("DELETE FROM book_volume WHERE book_id = ?").bind(id),
	],
});
