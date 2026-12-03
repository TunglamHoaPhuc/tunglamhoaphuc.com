// "Slide ảnh Lịch tu học": the pictures of the public schedule's poster slide that come after the month's own poster
// (table quote_image: id, title, media_id, position; no active flag, no trash, no version). Standing alone: nothing else reads or writes it.
import type { AuthContext, Authed } from "../auth/service";
import { num, text, type Row } from "../db";
import { ApiError, notFound } from "../http/errors";
import { newId } from "../ids";
import { mediaPath, replaceUsageStatements } from "../media/service";
import { audit, checkMedia, invalid } from "./common";

export const MAX_QUOTE_IMAGES = 60;
export const MAX_TITLE = 200;
/** The field the 0003 backfill used for these pictures in media_usage. */
const USAGE_FIELD = "image";
const USAGE_ENTITY = "quote_image";

export type QuoteImageItem = { id: string; title: string; mediaId: string; url: string; filename: string; missing: boolean; position: number };

const SELECT = `SELECT q.id, q.title, q.media_id, q.position, m.r2_key AS img_key, m.url AS img_url, m.filename AS filename, m.deleted_at AS gone
	FROM quote_image q LEFT JOIN media m ON m.id = q.media_id`;

const itemOf = (row: Row): QuoteImageItem => ({
	id: text(row.id),
	title: text(row.title),
	mediaId: text(row.media_id),
	url: mediaPath(text(row.img_key) || null, text(row.img_url) || null),
	filename: text(row.filename),
	missing: (!row.img_key && !row.img_url) || !!row.gone,
	position: num(row.position),
});

export async function listQuoteImages(ctx: AuthContext): Promise<QuoteImageItem[]> {
	const { results } = await ctx.db.prepare(`${SELECT} ORDER BY q.position, q.id`).all();
	return results.map(itemOf);
}

async function findRow(ctx: AuthContext, id: string): Promise<Row> {
	const row = await ctx.db.prepare(`${SELECT} WHERE q.id = ?`).bind(id).first();
	if (!row) throw notFound("Ảnh slide");
	return row;
}

function cleanTitle(value: string): string {
	const title = value.trim();
	if (title.length > MAX_TITLE) throw invalid("title", `Tiêu đề tối đa ${MAX_TITLE} ký tự.`);
	return title;
}

export async function createQuoteImage(ctx: AuthContext, by: Authed, input: { mediaId: string; title?: string }): Promise<QuoteImageItem> {
	const title = cleanTitle(input.title ?? "");
	await checkMedia(ctx, "mediaId", input.mediaId);
	const count = await ctx.db.prepare("SELECT COUNT(*) AS n, COALESCE(MAX(position), -1) AS top FROM quote_image").first();
	if (num(count?.n) >= MAX_QUOTE_IMAGES) throw invalid("mediaId", `Slide chứa tối đa ${MAX_QUOTE_IMAGES} ảnh. Hãy xóa bớt ảnh cũ.`);
	if (await ctx.db.prepare("SELECT 1 AS yes FROM quote_image WHERE media_id = ?").bind(input.mediaId).first()) {
		throw new ApiError(409, "duplicate_media", "Ảnh này đã có trong slide.", { mediaId: "Ảnh này đã có trong slide." });
	}
	const id = newId("quote-image", ctx.now().getTime());
	const position = num(count?.top) + 1;
	await ctx.db.batch([
		ctx.db.prepare("INSERT INTO quote_image (id, title, media_id, position) VALUES (?, ?, ?, ?)").bind(id, title, input.mediaId, position),
		...replaceUsageStatements(ctx, USAGE_ENTITY, id, [{ mediaId: input.mediaId, field: USAGE_FIELD }]),
		audit(ctx, by, { action: "quote_image.create", entityType: USAGE_ENTITY, entityId: id, after: { title, mediaId: input.mediaId, position } }),
	]);
	return itemOf(await findRow(ctx, id));
}

/** A new title and/or another picture from the library in the same place (the position and the id stay). */
export async function updateQuoteImage(ctx: AuthContext, by: Authed, id: string, input: { title?: string; mediaId?: string }): Promise<QuoteImageItem> {
	const row = await findRow(ctx, id);
	const title = input.title === undefined ? text(row.title) : cleanTitle(input.title);
	const mediaId = input.mediaId ?? text(row.media_id);
	const newPicture = mediaId !== text(row.media_id);
	if (newPicture) {
		await checkMedia(ctx, "mediaId", mediaId);
		if (await ctx.db.prepare("SELECT 1 AS yes FROM quote_image WHERE media_id = ? AND id <> ?").bind(mediaId, id).first()) {
			throw new ApiError(409, "duplicate_media", "Ảnh này đã có trong slide.", { mediaId: "Ảnh này đã có trong slide." });
		}
	}
	if (title !== text(row.title) || newPicture) {
		await ctx.db.batch([
			ctx.db.prepare("UPDATE quote_image SET title = ?, media_id = ? WHERE id = ?").bind(title, mediaId, id),
			...(newPicture ? replaceUsageStatements(ctx, USAGE_ENTITY, id, [{ mediaId, field: USAGE_FIELD }]) : []),
			audit(ctx, by, { action: "quote_image.update", entityType: USAGE_ENTITY, entityId: id, before: newPicture ? { title: text(row.title), mediaId: text(row.media_id) } : { title: text(row.title) }, after: newPicture ? { title, mediaId } : { title } }),
		]);
	}
	return itemOf(await findRow(ctx, id));
}

/** The whole list in its new order: `ids` must be exactly the pictures there are now (someone else adding or removing one makes it a conflict). */
export async function reorderQuoteImages(ctx: AuthContext, by: Authed, ids: string[]): Promise<QuoteImageItem[]> {
	if (new Set(ids).size !== ids.length) throw invalid("ids", "Có ảnh được nêu hai lần.");
	const { results } = await ctx.db.prepare("SELECT id FROM quote_image ORDER BY position, id").all();
	const live = results.map((row) => text(row.id));
	if (live.length !== ids.length || live.some((id) => !ids.includes(id))) {
		throw new ApiError(409, "conflict", "Danh sách ảnh vừa được người khác thay đổi. Hãy tải lại trang rồi sắp xếp tiếp.");
	}
	await ctx.db.batch([
		...ids.map((id, index) => ctx.db.prepare("UPDATE quote_image SET position = ? WHERE id = ?").bind(index, id)),
		audit(ctx, by, { action: "quote_image.reorder", entityType: USAGE_ENTITY, entityId: "order", before: { ids: live }, after: { ids } }),
	]);
	return listQuoteImages(ctx);
}

/** The table has no trash column: the row goes for good, and the audit entry keeps what it was. */
export async function deleteQuoteImage(ctx: AuthContext, by: Authed, id: string): Promise<void> {
	const row = await findRow(ctx, id);
	await ctx.db.batch([
		ctx.db.prepare("DELETE FROM quote_image WHERE id = ?").bind(id),
		...replaceUsageStatements(ctx, USAGE_ENTITY, id, []),
		audit(ctx, by, { action: "quote_image.delete", entityType: USAGE_ENTITY, entityId: id, before: { title: text(row.title), mediaId: text(row.media_id), position: num(row.position) } }),
	]);
}
