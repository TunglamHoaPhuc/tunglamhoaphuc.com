// Bộ bài (series) of Trí Tuệ Phật Pháp: a run of posts shown as one item ("Giảng Giải Kinh Dược Sư", phần I-IV).
// A post belongs to at most one series (post.series_id, post.series_position). Every write is one batch: the change,
// a revision (its unique version is what turns two editors saving at once into a 409), the picture usage and the audit entry.
import type { AuthContext, Authed } from "../auth/service";
import { num, text, type AdminDb, type Row } from "../db";
import { newId } from "../ids";
import { ApiError, notFound } from "../http/errors";
import { mediaPath, replaceUsageStatements } from "../media/service";
import { revisionStatement } from "../revision";
import { registerTrashable, trashStatement } from "../trash";
import { audit, checkMedia, conflictOf, diffOf, invalid, slugFor, staleVersion, stamp, taken } from "../special/common";
import { kindOfRow as kindOfPost } from "../../libs/content/sources/d1";
import type { Kind as PostKind } from "../../libs/triTueSettings";

/** The one section that has series. */
export const SERIES_SECTION = "tri-tue-phat-phap";
export const SERIES_STATUSES = ["published", "draft"] as const;
export type SeriesStatus = (typeof SERIES_STATUSES)[number];
export const MAX_PARTS = 200;

export type SeriesModel = { title: string; description: string; coverMediaId: string | null; status: SeriesStatus };
export type SeriesItem = SeriesModel & { id: string; slug: string; section: string; position: number; partCount: number; coverUrl: string; version: number; updatedAt: string | null };
export type SeriesPart = { id: string; title: string; position: number; kind: PostKind; date: string };
export type SeriesDetail = SeriesItem & { posts: SeriesPart[] };

const SELECT = `SELECT s.*, m.r2_key AS cover_key, m.url AS cover_url,
	(SELECT COUNT(*) FROM post p WHERE p.series_id = s.id AND p.deleted_at IS NULL) AS part_count
	FROM series s LEFT JOIN media m ON m.id = s.cover_media_id`;

const modelOf = (row: Row): SeriesModel => ({
	title: text(row.title),
	description: text(row.description),
	coverMediaId: text(row.cover_media_id) || null,
	status: text(row.status) === "draft" ? "draft" : "published",
});

const itemOf = (row: Row): SeriesItem => ({
	...modelOf(row),
	id: text(row.id),
	slug: text(row.slug),
	section: text(row.section),
	position: num(row.position),
	partCount: num(row.part_count),
	coverUrl: row.cover_key || row.cover_url ? mediaPath(text(row.cover_key) || null, text(row.cover_url) || null) : "",
	version: num(row.version) || 1,
	updatedAt: text(row.updated_at) || null,
});

/** `AND s.title LIKE ?` for each typed word (the title keeps its accents; SQLite's LIKE ignores case for ASCII only). */
function titleFilter(q: string): { sql: string; binds: string[] } {
	const typed = q.trim().split(/\s+/).filter(Boolean).slice(0, 8);
	const escape = (word: string) => word.replace(/[\\%_]/g, (char) => `\\${char}`);
	return { sql: typed.map(() => " AND s.title LIKE ? ESCAPE '\\'").join(""), binds: typed.map((word) => `%${escape(word)}%`) };
}

export async function listSeries(ctx: AuthContext, q = ""): Promise<SeriesItem[]> {
	const filter = titleFilter(q);
	const { results } = await ctx.db
		.prepare(`${SELECT} WHERE s.deleted_at IS NULL AND s.section = ?${filter.sql} ORDER BY s.position, s.title, s.id`)
		.bind(SERIES_SECTION, ...filter.binds)
		.all();
	return results.map(itemOf);
}

async function findRow(ctx: { db: AdminDb }, id: string): Promise<Row> {
	const row = await ctx.db.prepare(`${SELECT} WHERE s.id = ? AND s.deleted_at IS NULL`).bind(id).first();
	if (!row) throw notFound("Bộ bài");
	return row;
}

async function partsOf(db: AdminDb, id: string): Promise<SeriesPart[]> {
	const { results } = await db
		.prepare(
			`SELECT p.id, p.title, p.series_position, p.published_date, p.extra, p.videos, c.slug AS cat_slug
			 FROM post p LEFT JOIN category c ON c.id = p.category_id
			 WHERE p.series_id = ? AND p.deleted_at IS NULL ORDER BY p.series_position, p.published_date, p.id`,
		)
		.bind(id)
		.all();
	return results.map((row) => ({ id: text(row.id), title: text(row.title), position: num(row.series_position), kind: kindOfPost(row), date: text(row.published_date) }));
}

export async function getSeries(ctx: AuthContext, id: string): Promise<SeriesDetail> {
	const row = await findRow(ctx, id);
	return { ...itemOf(row), posts: await partsOf(ctx.db, id) };
}

/** For the "Thuộc bộ" box of the post form: series of the section, any status, matched on the typed words. */
export async function seriesOptions(ctx: AuthContext, q: string): Promise<{ items: { id: string; title: string; slug: string; status: SeriesStatus; partCount: number }[] }> {
	const filter = titleFilter(q);
	const { results } = await ctx.db
		.prepare(`${SELECT} WHERE s.deleted_at IS NULL AND s.section = ?${filter.sql} ORDER BY s.position, s.title, s.id LIMIT 20`)
		.bind(SERIES_SECTION, ...filter.binds)
		.all();
	return { items: results.map((row) => ({ id: text(row.id), title: text(row.title), slug: text(row.slug), status: modelOf(row).status, partCount: num(row.part_count) })) };
}

function checkModel(model: SeriesModel): void {
	model.title = model.title.trim();
	if (!model.title) throw invalid("title", "Nhập tên bộ.");
	if (model.title.length > 200) throw invalid("title", "Tối đa 200 ký tự.");
	if (model.description.length > 2000) throw invalid("description", "Tối đa 2000 ký tự.");
	if (!(SERIES_STATUSES as readonly string[]).includes(model.status)) throw invalid("status", "Trạng thái không hợp lệ.");
}

const coverUses = (model: SeriesModel) => (model.coverMediaId ? [{ mediaId: model.coverMediaId, field: "cover_media_id" }] : []);

export async function createSeries(ctx: AuthContext, by: Authed, input: Partial<SeriesModel> & { title: string; slug?: string }): Promise<SeriesDetail> {
	const model: SeriesModel = { title: input.title, description: input.description ?? "", coverMediaId: input.coverMediaId ?? null, status: input.status ?? "published" };
	checkModel(model);
	await checkMedia(ctx, "coverMediaId", model.coverMediaId);
	const slug = slugFor(input.slug, model.title);
	if (await taken(ctx, "series", "slug", slug)) throw new ApiError(409, "slug_taken", "Địa chỉ này đã có bộ khác dùng.", { slug: "Địa chỉ này đã có bộ khác dùng." });
	const last = await ctx.db.prepare("SELECT COALESCE(MAX(position), 0) AS n FROM series WHERE section = ? AND deleted_at IS NULL").bind(SERIES_SECTION).first();
	const id = newId("series", ctx.now().getTime());
	const now = stamp(ctx);
	try {
		await ctx.db.batch([
			ctx.db
				.prepare(
					`INSERT INTO series (id, slug, section, title, description, cover_media_id, position, status, version, created_at, updated_at, created_by, updated_by)
					 VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
				)
				.bind(id, slug, SERIES_SECTION, model.title, model.description, model.coverMediaId, num(last?.n) + 1, model.status, now, now, by.user.id, by.user.id),
			...replaceUsageStatements(ctx, "series", id, coverUses(model)),
			revisionStatement(ctx, by, "series", id, 1, { id, slug, ...model }, "Tạo bộ"),
			audit(ctx, by, { action: "series.create", entityType: "series", entityId: id, after: { slug, ...model } }),
		]);
	} catch (error) {
		conflictOf(error, "Địa chỉ này đã có bộ khác dùng.");
	}
	return getSeries(ctx, id);
}

export async function updateSeries(ctx: AuthContext, by: Authed, id: string, version: number, patch: Partial<SeriesModel> & { slug?: string }): Promise<SeriesDetail> {
	const row = await findRow(ctx, id);
	staleVersion(row, version);
	const before = modelOf(row);
	const model: SeriesModel = { ...before, ...Object.fromEntries(Object.entries(patch).filter(([key, value]) => value !== undefined && key !== "slug")) };
	checkModel(model);
	if (model.coverMediaId !== before.coverMediaId) await checkMedia(ctx, "coverMediaId", model.coverMediaId);
	const oldSlug = text(row.slug);
	const slug = patch.slug === undefined ? oldSlug : slugFor(patch.slug, model.title);
	if (slug !== oldSlug && (await taken(ctx, "series", "slug", slug, id))) throw new ApiError(409, "slug_taken", "Địa chỉ này đã có bộ khác dùng.", { slug: "Địa chỉ này đã có bộ khác dùng." });
	const now = stamp(ctx);
	const next = version + 1;
	const oldAll = { slug: oldSlug, ...before };
	const newAll = { slug, ...model };
	try {
		await ctx.db.batch([
			ctx.db
				.prepare("UPDATE series SET slug = ?, title = ?, description = ?, cover_media_id = ?, status = ?, version = ?, updated_by = ?, updated_at = ? WHERE id = ? AND version = ?")
				.bind(slug, model.title, model.description, model.coverMediaId, model.status, next, by.user.id, now, id, version),
			...replaceUsageStatements(ctx, "series", id, coverUses(model)),
			revisionStatement(ctx, by, "series", id, next, { id, ...newAll }, "Sửa bộ"),
			audit(ctx, by, { action: "series.update", entityType: "series", entityId: id, before: diffOf(oldAll, newAll, "before"), after: diffOf(oldAll, newAll, "after") }),
		]);
	} catch (error) {
		conflictOf(error, "Địa chỉ này đã có bộ khác dùng.");
	}
	return getSeries(ctx, id);
}

/** Puts the posts, in this order, as the parts of the series; a post that is no longer in the list is taken out (not deleted). */
export async function setParts(ctx: AuthContext, by: Authed, id: string, version: number, postIds: string[]): Promise<SeriesDetail> {
	const row = await findRow(ctx, id);
	staleVersion(row, version);
	if (postIds.length > MAX_PARTS) throw invalid("postIds", `Tối đa ${MAX_PARTS} phần.`);
	if (new Set(postIds).size !== postIds.length) throw invalid("postIds", "Có bài được chọn hai lần.");
	const section = text(row.section);
	const moved: { id: string; from: string }[] = [];
	for (const postId of postIds) {
		const post = await ctx.db.prepare("SELECT id, section, series_id FROM post WHERE id = ? AND deleted_at IS NULL").bind(postId).first();
		if (!post) throw invalid("postIds", "Có bài không tồn tại hoặc đã vào thùng rác.");
		if (text(post.section) !== section) throw invalid("postIds", "Chỉ bài của chuyên trang Trí Tuệ Phật Pháp mới vào được bộ.");
		if (post.series_id && text(post.series_id) !== id) moved.push({ id: postId, from: text(post.series_id) });
	}
	const before = (await partsOf(ctx.db, id)).map((part) => part.id);
	const now = stamp(ctx);
	const next = version + 1;
	await ctx.db
		.batch([
			ctx.db.prepare("UPDATE series SET version = ?, updated_by = ?, updated_at = ? WHERE id = ? AND version = ?").bind(next, by.user.id, now, id, version),
			// Let every old part go first, then give the listed ones their place again: no NOT IN (…), whose bound values D1 limits to 100 a statement.
			ctx.db.prepare("UPDATE post SET series_id = NULL, series_position = 0 WHERE series_id = ?").bind(id),
			...postIds.map((postId, index) => ctx.db.prepare("UPDATE post SET series_id = ?, series_position = ? WHERE id = ? AND deleted_at IS NULL").bind(id, index + 1, postId)),
			revisionStatement(ctx, by, "series", id, next, { id, slug: text(row.slug), ...modelOf(row), postIds }, "Đặt lại các phần"),
			audit(ctx, by, { action: "series.parts", entityType: "series", entityId: id, before: { postIds: before }, after: { postIds, ...(moved.length ? { movedFromOtherSeries: moved } : {}) } }),
		])
		.catch((error) => conflictOf(error, "Địa chỉ này đã có bộ khác dùng."));
	return getSeries(ctx, id);
}

/** To the trash; its posts go back to belonging to no series (they stay as they are otherwise). */
export async function deleteSeries(ctx: AuthContext, by: Authed, id: string): Promise<void> {
	const row = await findRow(ctx, id);
	const parts = (await partsOf(ctx.db, id)).map((part) => part.id);
	await ctx.db.batch([
		ctx.db.prepare("UPDATE post SET series_id = NULL, series_position = 0 WHERE series_id = ?").bind(id),
		trashStatement(ctx, by, "series", id),
		audit(ctx, by, { action: "series.trash", entityType: "series", entityId: id, before: { title: row.title, postIds: parts } }),
	]);
}

/**
 * The check a post goes through when it is given a series (from the post form): the series exists, is not in the trash, and is of
 * the post's own section. Throws a 400 on the field `seriesId`.
 */
export async function assertSeriesFits(db: AdminDb, seriesId: string, section: string): Promise<void> {
	const row = await db.prepare("SELECT section FROM series WHERE id = ? AND deleted_at IS NULL").bind(seriesId).first();
	if (!row) throw new ApiError(400, "invalid_input", "Bộ bài không tồn tại.", { seriesId: "Bộ bài không tồn tại." });
	if (text(row.section) !== section) throw new ApiError(400, "invalid_input", "Bộ bài này thuộc chuyên trang khác.", { seriesId: "Bộ bài này thuộc chuyên trang khác." });
}

registerTrashable({
	type: "series",
	label: "Bộ bài",
	table: "series",
	titleSql: "title",
	module: "series",
	// A series has no publish right of its own and shows only while it has visible parts; restoring one puts no part back (its posts were let go).
	isLive: () => false,
	hasCreatedBy: true,
	purge: (ctx, _by, id) => [
		ctx.db.prepare("DELETE FROM revision WHERE entity_type = 'series' AND entity_id = ?").bind(id),
		ctx.db.prepare("DELETE FROM media_usage WHERE entity_type = 'series' AND entity_id = ?").bind(id),
		ctx.db.prepare("UPDATE post SET series_id = NULL, series_position = 0 WHERE series_id = ?").bind(id),
	],
});
