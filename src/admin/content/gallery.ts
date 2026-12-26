// The picture gallery of a post ("Thư viện ảnh của bài viết"): the editors keep an ordered list of library pictures per post.
// It lives in `album` / `album_item`, tied to the post by `post.album_id` and `post.gallery_count`; the public pages already read it.
import { audit } from "../special/common";
import type { AuthContext, Authed } from "../auth/service";
import { num, text, type AdminStmt, type Row } from "../db";
import { ApiError, forbidden, notFound } from "../http/errors";
import { newId } from "../ids";
import { mediaPath, replaceUsageStatements, thumbAt } from "../media/service";
import { can } from "../rbac/check";
import { revisionStatement } from "../revision";

export type GalleryEntry = { mediaId: string; title: string; caption: string };
export type GalleryItem = GalleryEntry & { url: string; thumbUrl: string; width: number | null; height: number | null; sizeBytes: number | null };
export type GalleryState = { postId: string; albumId: string | null; version: number; items: GalleryItem[]; canUpdate: boolean };

export const MAX_GALLERY = 300;

/** D1 allows 100 bound values in a statement: ids are asked for in pieces of 90 and rows are inserted 20 at a time (5 values each). */
const ID_CHUNK = 90;
const ROW_CHUNK = 20;

async function findPost(ctx: AuthContext, postId: string): Promise<Row> {
	const row = await ctx.db.prepare("SELECT id, status, version, created_by, album_id FROM post WHERE id = ? AND deleted_at IS NULL").bind(postId).first();
	if (!row) throw notFound("Bài viết");
	return row;
}

const ownerOf = (row: Row) => text(row.created_by) || "";

/** Whether `by` may change the gallery of this post: the gallery right, the post's own right, and (for a live post) the publish right. */
function mayChangeGallery(by: Authed, row: Row): boolean {
	if (!can(by.permissions, "postGallery", "update")) return false;
	if (!can(by.permissions, "posts", "update", { userId: by.user.id, ownerId: ownerOf(row) })) return false;
	const status = text(row.status);
	return !(status === "published" || status === "scheduled") || can(by.permissions, "posts", "publish");
}

async function itemsOf(ctx: AuthContext, albumId: string | null): Promise<GalleryItem[]> {
	if (!albumId) return [];
	const { results } = await ctx.db
		.prepare(
			`SELECT ai.media_id, ai.title, ai.caption, m.r2_key, m.url, m.mime, m.width, m.height, m.size_bytes
			 FROM album_item ai LEFT JOIN media m ON m.id = ai.media_id AND m.deleted_at IS NULL
			 WHERE ai.album_id = ? ORDER BY ai.position`,
		)
		.bind(albumId)
		.all();
	return results.map((row) => {
		const url = mediaPath(text(row.r2_key) || null, text(row.url) || null);
		return {
			mediaId: text(row.media_id),
			title: text(row.title),
			caption: text(row.caption),
			url,
			thumbUrl: thumbAt(url, text(row.mime)),
			width: row.width == null ? null : num(row.width),
			height: row.height == null ? null : num(row.height),
			sizeBytes: row.size_bytes == null ? null : num(row.size_bytes),
		};
	});
}

async function stateOf(ctx: AuthContext, by: Authed, row: Row): Promise<GalleryState> {
	const albumId = text(row.album_id) || null;
	return { postId: text(row.id), albumId, version: num(row.version) || 1, items: await itemsOf(ctx, albumId), canUpdate: mayChangeGallery(by, row) };
}

export async function getGallery(ctx: AuthContext, by: Authed, postId: string): Promise<GalleryState> {
	return stateOf(ctx, by, await findPost(ctx, postId));
}

const invalidItems = (message: string) => new ApiError(400, "invalid", message, { items: message });

/** The ids of `ids` that are still in the library. */
async function stillThere(ctx: AuthContext, ids: string[]): Promise<Set<string>> {
	const found = new Set<string>();
	for (let start = 0; start < ids.length; start += ID_CHUNK) {
		const chunk = ids.slice(start, start + ID_CHUNK);
		const { results } = await ctx.db.prepare(`SELECT id FROM media WHERE deleted_at IS NULL AND id IN (${chunk.map(() => "?").join(", ")})`).bind(...chunk).all();
		for (const row of results) found.add(text(row.id));
	}
	return found;
}

async function checkEntries(ctx: AuthContext, items: GalleryEntry[]): Promise<void> {
	if (items.length > MAX_GALLERY) throw invalidItems(`Thư viện tối đa ${MAX_GALLERY} ảnh.`);
	const ids = items.map((item) => item.mediaId);
	if (new Set(ids).size !== ids.length) throw invalidItems("Có ảnh được chọn hai lần.");
	const found = await stillThere(ctx, ids);
	if (ids.some((id) => !found.has(id))) throw invalidItems("Có ảnh không còn trong thư viện.");
}

export async function saveGallery(ctx: AuthContext, by: Authed, postId: string, input: { version: number; items: GalleryEntry[] }, opts: { summary?: string; action?: string } = {}): Promise<GalleryState> {
	const row = await findPost(ctx, postId);
	if (!can(by.permissions, "postGallery", "update")) throw forbidden();
	if (!can(by.permissions, "posts", "update", { userId: by.user.id, ownerId: ownerOf(row) })) throw forbidden();
	const status = text(row.status);
	if ((status === "published" || status === "scheduled") && !can(by.permissions, "posts", "publish")) {
		throw new ApiError(403, "needs_publisher", "Bài đang hiển thị trên trang. Chỉ người có quyền xuất bản mới sửa được; hãy nhờ biên tập viên.");
	}
	const version = num(row.version) || 1;
	if (input.version !== version) throw new ApiError(409, "conflict", "Bài đã được người khác sửa sau khi bạn mở. Hãy tải bản mới nhất rồi sửa tiếp.", { version: String(version) });
	await checkEntries(ctx, input.items);

	const items = input.items.map((item) => ({ mediaId: item.mediaId, title: item.title, caption: item.caption }));
	const existing = text(row.album_id) || null;
	const albumId = existing ?? (items.length ? newId("album", ctx.now().getTime()) : null);
	const before = (await itemsOf(ctx, existing)).map((item) => item.mediaId);
	const statements: AdminStmt[] = [];
	if (albumId && !existing) statements.push(ctx.db.prepare("INSERT INTO album (id, title) VALUES (?, '')").bind(albumId));
	if (albumId) {
		statements.push(ctx.db.prepare("DELETE FROM album_item WHERE album_id = ?").bind(albumId));
		for (let start = 0; start < items.length; start += ROW_CHUNK) {
			const chunk = items.slice(start, start + ROW_CHUNK);
			statements.push(
				ctx.db
					.prepare(`INSERT INTO album_item (album_id, position, media_id, title, caption) VALUES ${chunk.map(() => "(?, ?, ?, ?, ?)").join(", ")}`)
					.bind(...chunk.flatMap((item, index) => [albumId, start + index + 1, item.mediaId, item.title, item.caption])),
			);
		}
		if (existing) {
			// An album imported from the old site also has the usage rows of migration 0003, under the album and not under the post. Those of the
			// pictures no longer in it go; the rows of the post's text, of its cover and of other albums are not of this album and stay.
			statements.push(
				ctx.db
					.prepare("DELETE FROM media_usage WHERE entity_type = 'album' AND entity_id = ? AND media_id NOT IN (SELECT media_id FROM album_item WHERE album_id = ?)")
					.bind(existing, existing),
			);
		}
	}
	const stamp = ctx.now().toISOString();
	statements.push(
		ctx.db.prepare("UPDATE post SET album_id = ?, gallery_count = ?, version = version + 1, updated_at = ?, updated_by = ? WHERE id = ? AND version = ? AND deleted_at IS NULL").bind(albumId, items.length, stamp, by.user.id, postId, version),
		// The unique (entity, id, version) index of `revision` is what rejects a second editor saving at the same moment: the whole batch is undone.
		revisionStatement(ctx, by, "post", postId, version + 1, { gallery: { albumId, items } }, opts.summary ?? `Sửa thư viện ảnh (${items.length} ảnh)`),
		// "post_gallery", not "post": the call deletes every usage of (entity type, id), and the post's own save writes "post".
		...replaceUsageStatements(ctx, "post_gallery", postId, items.map((item) => ({ mediaId: item.mediaId, field: "album" }))),
		audit(ctx, by, { action: `post.gallery.${opts.action ?? "update"}`, entityType: "post", entityId: postId, before: { albumId: existing, mediaIds: before }, after: { albumId, mediaIds: items.map((item) => item.mediaId) } }),
	);
	try {
		await ctx.db.batch(statements);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		if (/UNIQUE constraint failed: revision\./i.test(message)) throw new ApiError(409, "conflict", "Bài vừa được người khác lưu. Hãy tải bản mới nhất rồi sửa tiếp.");
		throw error;
	}
	return getGallery(ctx, by, postId);
}

// A save of the gallery is a version of the post that keeps only the gallery: { gallery: { albumId, items } }.

/** The gallery a version keeps, or null for a version of the text. */
export function galleryOfSnapshot(snapshot: unknown): GalleryEntry[] | null {
	const items = (snapshot as { gallery?: { items?: unknown } } | null)?.gallery?.items;
	return Array.isArray(items) ? items.map((item: Partial<GalleryEntry>) => ({ mediaId: text(item?.mediaId), title: text(item?.title), caption: text(item?.caption) })) : null;
}

/** Which versions of a post are versions of its gallery; told by how the snapshot begins, so that no whole snapshot is read. */
export async function galleryVersions(ctx: AuthContext, postId: string): Promise<Set<number>> {
	const { results } = await ctx.db.prepare(`SELECT version FROM revision WHERE entity_type = 'post' AND entity_id = ? AND substr(snapshot, 1, 11) = '{"gallery":'`).bind(postId).all();
	return new Set(results.map((row) => num(row.version)));
}

/** Puts the pictures of an old version back as a new version. A picture deleted from the library since is left out and counted. */
export async function restoreGallery(ctx: AuthContext, by: Authed, postId: string, from: number, old: GalleryEntry[], expected?: number): Promise<{ count: number; missing: number }> {
	const row = await findPost(ctx, postId);
	const found = await stillThere(ctx, old.map((item) => item.mediaId));
	const items = old.filter((item) => found.has(item.mediaId));
	const missing = old.length - items.length;
	if (old.length && !items.length) throw new ApiError(409, "gone", `Các ảnh của phiên bản ${from} đã bị xóa khỏi kho Media nên không khôi phục được.`);
	const summary = `Khôi phục thư viện ảnh của phiên bản ${from} (${items.length} ảnh${missing ? `, thiếu ${missing} ảnh đã xóa` : ""})`;
	await saveGallery(ctx, by, postId, { version: expected ?? (num(row.version) || 1), items }, { summary, action: "restore" });
	return { count: items.length, missing };
}
