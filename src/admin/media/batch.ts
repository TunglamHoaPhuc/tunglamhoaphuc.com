// One change to several library pictures (RV-22.4, RV-22.6): into a folder (an existing one, or one made in the same step), or ★ on / off.
// All of them or none: everything is one db.batch, and its first statement stops the batch when a picture has gone since it was checked.
import type { AuthContext, Authed } from "../auth/service";
import { num, text } from "../db";
import { ApiError, forbidden } from "../http/errors";
import { can } from "../rbac/check";
import { checkFolder, folderRefused, insertFolder, mediaAudit, prepareFolder, type FolderItem } from "./service";

export const MAX_BATCH = 100;

export type BatchInput = {
	ids: string[];
	/** null: out of every folder. */
	folderId?: string | null;
	newFolder?: { name: string; parentId?: string | null };
	starred?: boolean;
};

const gone = () => new ApiError(409, "conflict", "Có ảnh hoặc thư mục vừa bị người khác xóa nên chưa ảnh nào được đổi. Hãy tải lại trang rồi chọn lại.");

export async function updateMediaBatch(ctx: AuthContext, by: Authed, input: BatchInput): Promise<{ count: number; folder: FolderItem | null }> {
	const ids = [...new Set(input.ids)];
	const list = JSON.stringify(ids); // one bound value, whatever the number of pictures (D1 takes 100)
	const { results: rows } = await ctx.db.prepare("SELECT id, folder_id, starred, uploaded_by FROM media WHERE deleted_at IS NULL AND id IN (SELECT value FROM json_each(?))").bind(list).all();
	if (rows.length !== ids.length) {
		throw new ApiError(404, "not_found", `${ids.length - rows.length} ảnh đã chọn không còn trong thư viện nên chưa ảnh nào được đổi. Hãy bỏ chọn những ảnh đó.`);
	}
	const refused = rows.filter((row) => !can(by.permissions, "media", "update", { userId: by.user.id, ownerId: text(row.uploaded_by) }));
	if (refused.length) throw new ApiError(403, "forbidden", `${refused.length} ảnh đã chọn do người khác tải lên và bạn không có quyền sửa, nên chưa ảnh nào được đổi.`);

	const set: string[] = [];
	const values: unknown[] = [];
	const before: Record<string, unknown> = {};
	const after: Record<string, unknown> = {};
	const statements = [
		// json('') is an error, and an error undoes the whole batch
		ctx.db.prepare("SELECT CASE WHEN (SELECT COUNT(*) FROM media WHERE deleted_at IS NULL AND id IN (SELECT value FROM json_each(?))) = ? THEN 1 ELSE json('') END").bind(list, ids.length),
	];

	let folder: FolderItem | null = null;
	if (input.newFolder || input.folderId !== undefined) {
		let folderId: string | null;
		if (input.newFolder) {
			// the same rights as POST media/folders, whose gate asks for media.create; prepareFolder checks media.update
			if (!can(by.permissions, "media", "create")) throw forbidden();
			const made = await prepareFolder(ctx, by, input.newFolder);
			folder = made.folder;
			folderId = folder.id;
			statements.push(insertFolder(ctx, made.folder), made.log);
		} else folderId = await checkFolder(ctx, input.folderId);
		set.push("folder_id = ?");
		values.push(folderId);
		before.folderIds = Object.fromEntries(rows.map((row) => [text(row.id), text(row.folder_id) || null]));
		after.folderId = folderId;
	}
	if (input.starred !== undefined) {
		set.push("starred = ?");
		values.push(input.starred ? 1 : 0);
		before.starred = Object.fromEntries(rows.map((row) => [text(row.id), num(row.starred) === 1]));
		after.starred = input.starred;
	}
	statements.push(
		ctx.db.prepare(`UPDATE media SET ${set.join(", ")}, updated_at = ?, updated_by = ? WHERE deleted_at IS NULL AND id IN (SELECT value FROM json_each(?))`).bind(...values, ctx.now().toISOString(), by.user.id, list),
		// one entry for the lot; `before` names every picture
		mediaAudit(ctx, by, { action: "media.batch_update", entityType: "media", entityId: ids.length === 1 ? ids[0] : `${ids.length} ảnh`, before, after: { ...after, count: ids.length } }),
	);
	try {
		await ctx.db.batch(statements);
	} catch (error) {
		if (folderRefused(error)) {
			await prepareFolder(ctx, by, input.newFolder!); // says why: the name is taken by now, or the parent is gone
			throw gone();
		}
		if (/malformed JSON|FOREIGN KEY/i.test(error instanceof Error ? error.message : String(error))) throw gone();
		throw error;
	}
	return { count: ids.length, folder: folder && { ...folder, count: ids.length } };
}
