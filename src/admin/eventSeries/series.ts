// Dòng sự kiện (RV-33): an occasion that comes back every year, and the list of its holdings. Every write is one batch: the change, a
// revision, the cover's usage and the audit entry.
import type { AuthContext, Authed } from "../auth/service";
import { num, text, type Row } from "../db";
import { ApiError, notFound } from "../http/errors";
import { newId } from "../ids";
import { mediaPath, replaceUsageStatements } from "../media/service";
import { revisionStatement } from "../revision";
import { registerTrashable } from "../trash";
import { audit, checkMedia, diffOf, invalid, mayChangeLive, staleVersion, stamp, taken } from "../special/common";
import { publicPath } from "../../libs/eventSeries/document";
import { addressFor, nextVersion, writeError } from "./common";
import { instanceRows } from "./instances";
import type { SeriesDetail, SeriesItem, SeriesStatus } from "./types";

type Model = { title: string; description: string; coverMediaId: string | null; status: SeriesStatus };
export type SeriesPatch = Partial<Model> & { slug?: string };

const TAKEN = "Địa chỉ này đã có dòng sự kiện khác dùng.";
const SELECT = `SELECT s.*, m.r2_key AS cover_key, m.url AS cover_url,
	(SELECT COUNT(*) FROM event_instance i WHERE i.series_id = s.id AND i.deleted_at IS NULL) AS instance_count,
	(SELECT COUNT(*) FROM event_instance i WHERE i.series_id = s.id AND i.deleted_at IS NULL AND i.status = 'published') AS live_count,
	EXISTS (SELECT 1 FROM event_instance i WHERE i.series_id = s.id AND i.first_published_at IS NOT NULL) AS was_public
	FROM event_series s LEFT JOIN media m ON m.id = s.cover_media_id`;

const modelOf = (row: Row): Model => ({ title: text(row.title), description: text(row.description), coverMediaId: text(row.cover_media_id) || null, status: text(row.status) === "draft" ? "draft" : "published" });

const itemOf = (row: Row): SeriesItem => ({
	...modelOf(row),
	id: text(row.id),
	slug: text(row.slug),
	coverUrl: row.cover_key || row.cover_url ? mediaPath(text(row.cover_key) || null, text(row.cover_url) || null) : null,
	position: num(row.position),
	instanceCount: num(row.instance_count),
	liveCount: num(row.live_count),
	slugLocked: num(row.was_public) === 1,
	version: num(row.version) || 1,
	publicPath: publicPath(text(row.slug)),
});

async function findRow(ctx: AuthContext, id: string): Promise<Row> {
	const row = await ctx.db.prepare(`${SELECT} WHERE s.id = ? AND s.deleted_at IS NULL`).bind(id).first();
	if (!row) throw notFound("Dòng sự kiện");
	return row;
}

export async function listEventSeries(ctx: AuthContext): Promise<SeriesItem[]> {
	const { results } = await ctx.db.prepare(`${SELECT} WHERE s.deleted_at IS NULL ORDER BY s.position, s.title, s.id`).all();
	return results.map(itemOf);
}

export async function getEventSeries(ctx: AuthContext, id: string): Promise<SeriesDetail> {
	return { ...itemOf(await findRow(ctx, id)), instances: await instanceRows(ctx, id) };
}

const coverUses = (model: Model) => (model.coverMediaId ? [{ mediaId: model.coverMediaId, field: "cover_media_id" }] : []);

export async function createEventSeries(ctx: AuthContext, by: Authed, input: { title: string; slug?: string; description?: string; coverMediaId?: string | null }): Promise<SeriesDetail> {
	const model: Model = { title: input.title, description: input.description ?? "", coverMediaId: input.coverMediaId ?? null, status: "published" };
	await checkMedia(ctx, "coverMediaId", model.coverMediaId);
	const slug = await addressFor(input.slug, model.title, (value) => taken(ctx, "event_series", "slug", value), TAKEN);
	const last = await ctx.db.prepare("SELECT COALESCE(MAX(position), 0) AS n FROM event_series WHERE deleted_at IS NULL").first();
	const id = newId("dong", ctx.now().getTime());
	const now = stamp(ctx);
	try {
		await ctx.db.batch([
			ctx.db
				.prepare("INSERT INTO event_series (id, slug, title, description, cover_media_id, position, status, version, created_at, updated_at, created_by, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)")
				.bind(id, slug, model.title, model.description, model.coverMediaId, num(last?.n) + 1, model.status, now, now, by.user.id, by.user.id),
			...replaceUsageStatements(ctx, "event_series", id, coverUses(model)),
			revisionStatement(ctx, by, "event_series", id, 1, { id, slug, ...model }, "Tạo dòng sự kiện"),
			audit(ctx, by, { action: "event_series.create", entityType: "event_series", entityId: id, after: { slug, ...model } }),
		]);
	} catch (error) {
		writeError(error, TAKEN);
	}
	return getEventSeries(ctx, id);
}

export async function updateEventSeries(ctx: AuthContext, by: Authed, id: string, version: number, patch: SeriesPatch): Promise<SeriesDetail> {
	const row = await findRow(ctx, id);
	mayChangeLive(by, "eventSeries", num(row.live_count) > 0);
	staleVersion(row, version);
	const before = modelOf(row);
	const model: Model = { title: patch.title ?? before.title, description: patch.description ?? before.description, coverMediaId: patch.coverMediaId === undefined ? before.coverMediaId : patch.coverMediaId, status: patch.status ?? before.status };
	if (model.coverMediaId !== before.coverMediaId) await checkMedia(ctx, "coverMediaId", model.coverMediaId);
	const oldSlug = text(row.slug);
	if (patch.slug !== undefined && !patch.slug.trim()) throw invalid("slug", "Nhập địa chỉ của dòng sự kiện.");
	if (patch.slug !== undefined && patch.slug !== oldSlug && num(row.was_public) === 1) {
		throw new ApiError(409, "slug_locked", "Dòng này đã có kỳ từng lên trang nên địa chỉ không đổi được nữa (đường dẫn đã chia sẻ sẽ hỏng).", { slug: "Địa chỉ đã khóa." });
	}
	const slug = patch.slug === undefined || patch.slug === oldSlug ? oldSlug : await addressFor(patch.slug, model.title, (value) => taken(ctx, "event_series", "slug", value, id), TAKEN);
	const now = stamp(ctx);
	const [oldAll, newAll] = [{ slug: oldSlug, ...before }, { slug, ...model }];
	try {
		await ctx.db.batch([
			ctx.db
				// The guard asks again about the address: a holding may have been published since the row was read.
				.prepare(`UPDATE event_series SET ${nextVersion("(slug = ? OR NOT EXISTS (SELECT 1 FROM event_instance i WHERE i.series_id = event_series.id AND i.first_published_at IS NOT NULL))")}, slug = ?, title = ?, description = ?, cover_media_id = ?, status = ?, updated_by = ?, updated_at = ? WHERE id = ?`)
				.bind(version, slug, slug, model.title, model.description, model.coverMediaId, model.status, by.user.id, now, id),
			...replaceUsageStatements(ctx, "event_series", id, coverUses(model)),
			revisionStatement(ctx, by, "event_series", id, version + 1, { id, ...newAll }, "Sửa dòng sự kiện"),
			audit(ctx, by, { action: "event_series.update", entityType: "event_series", entityId: id, before: diffOf(oldAll, newAll, "before"), after: diffOf(oldAll, newAll, "after") }),
		]);
	} catch (error) {
		writeError(error, TAKEN);
	}
	return getEventSeries(ctx, id);
}

/** To the trash, only when it holds nothing: its holdings are deleted one by one first. */
export async function deleteEventSeries(ctx: AuthContext, by: Authed, id: string): Promise<void> {
	const row = await findRow(ctx, id);
	if (num(row.instance_count) > 0) throw new ApiError(409, "not_empty", `Dòng này còn ${num(row.instance_count)} kỳ. Hãy xóa các kỳ trước.`);
	const version = num(row.version) || 1;
	const now = stamp(ctx);
	try {
		await ctx.db.batch([
			// The guard asks again whether it is empty: a holding made in between undoes the batch.
			ctx.db
				.prepare(`UPDATE event_series SET ${nextVersion("NOT EXISTS (SELECT 1 FROM event_instance i WHERE i.series_id = event_series.id AND i.deleted_at IS NULL)")}, deleted_at = ?, deleted_by = ?, updated_at = ? WHERE id = ?`)
				.bind(version, now, by.user.id, now, id),
			revisionStatement(ctx, by, "event_series", id, version + 1, { id, slug: text(row.slug), ...modelOf(row) }, "Đưa vào thùng rác"),
			audit(ctx, by, { action: "event_series.trash", entityType: "event_series", entityId: id, before: { title: row.title, slug: row.slug } }),
		]);
	} catch (error) {
		writeError(error, TAKEN);
	}
}

registerTrashable({
	type: "event_series",
	label: "Dòng sự kiện",
	table: "event_series",
	titleSql: "title",
	module: "eventSeries",
	// It goes to the trash empty and its holdings come back one by one, never live: restoring it shows nothing.
	isLive: () => false,
	hasCreatedBy: true,
	purge: (ctx, _by, id) => [
		ctx.db.prepare("DELETE FROM revision WHERE entity_type = 'event_series' AND entity_id = ?").bind(id),
		ctx.db.prepare("DELETE FROM media_usage WHERE entity_type = 'event_series' AND entity_id = ?").bind(id),
	],
});
