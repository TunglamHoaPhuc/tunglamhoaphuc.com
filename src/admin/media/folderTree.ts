// The folders Năm / Tháng / Sự kiện of the pictures sent from an article or a holding. Two people sending at the same moment are kept
// apart by the insert itself (insertFolder): it refuses a name that is there already, the whole batch is undone, and the folders are
// looked up again.
import type { AuthContext, Authed } from "../auth/service";
import { text, type AdminStmt } from "../db";
import { ApiError } from "../http/errors";
import { newId } from "../ids";
import { can } from "../rbac/check";
import { slugify } from "../slug";
import { audit } from "../special/common";
import { FOLDER_NAME_MAX, folderNames, monthOf, type FolderTree } from "./folderTreePath";
import { folderRefused, insertFolder } from "./service";

/** `month` as in MONTH_KEY. With `postId`, a post that belongs to a holding is filed with it: the day and the name of the holding count. */
export type FolderSource = { month: string; name: string; postId?: string | null };

const TRIES = 5;

/** The same rights the folder screen asks for: making a folder needs `media.create` and `media.update`, both with scope all. */
const mayCreate = (by: Authed) => can(by.permissions, "media", "create") && can(by.permissions, "media", "update");

async function sourceOf(ctx: AuthContext, by: Authed, source: FolderSource): Promise<{ month: string; name: string }> {
	// the path shows the holding's name, which may still be a draft
	if (!source.postId || !can(by.permissions, "posts", "view") || !can(by.permissions, "eventSeries", "view")) return source;
	const holding = await ctx.db
		.prepare("SELECT i.title, i.start_date FROM event_instance_link l JOIN event_instance i ON i.id = l.instance_id WHERE l.entity_type = 'post' AND l.entity_id = ? AND i.deleted_at IS NULL")
		.bind(source.postId)
		.first();
	const month = monthOf(text(holding?.start_date));
	return holding && month ? { month, name: text(holding.title) } : source;
}

type Step = { name: string; slug: string };

/** The ids of the folders of `steps` that exist, from the top down to the first that does not. */
async function existing(ctx: AuthContext, steps: Step[]): Promise<string[]> {
	const { results } = await ctx.db
		.prepare(`SELECT id, parent_id, slug FROM media_folder WHERE slug IN (${steps.map(() => "?").join(", ")}) ORDER BY position, created_at, id`)
		.bind(...steps.map((step) => step.slug))
		.all();
	const ids: string[] = [];
	for (const step of steps) {
		const parent = ids.at(-1) ?? "";
		const found = results.find((row) => text(row.slug) === step.slug && text(row.parent_id) === parent);
		if (!found) break;
		ids.push(text(found.id));
	}
	return ids;
}

const stepsOf = (names: string[]): Step[] => names.map((name) => ({ name, slug: slugify(name, FOLDER_NAME_MAX) }));

/** Where pictures of `source` go, without making anything. */
export async function folderTree(ctx: AuthContext, by: Authed, source: FolderSource): Promise<FolderTree> {
	const real = await sourceOf(ctx, by, source);
	const path = folderNames(real);
	const ids = await existing(ctx, stepsOf(path));
	return { month: real.month, path, folderId: ids.length === path.length ? (ids.at(-1) ?? null) : null, canCreate: mayCreate(by) };
}

/** The same, once the folders that are missing are made. Whoever may not make folders gets the folder only when it is there already. */
export async function ensureFolderTree(ctx: AuthContext, by: Authed, source: FolderSource): Promise<FolderTree> {
	const real = await sourceOf(ctx, by, source);
	const path = folderNames(real);
	const steps = stepsOf(path);
	const canCreate = mayCreate(by);
	for (let attempt = 0; attempt < TRIES; attempt++) {
		const ids = await existing(ctx, steps);
		const whole = ids.length === steps.length;
		if (whole || !canCreate) return { month: real.month, path, folderId: whole ? (ids.at(-1) ?? null) : null, canCreate };
		const statements: AdminStmt[] = [];
		for (const step of steps.slice(ids.length)) {
			const parentId = ids.at(-1) ?? null;
			const id = newId("mfold", ctx.now().getTime());
			statements.push(
				insertFolder(ctx, { id, parentId, ...step }),
				audit(ctx, by, { action: "media_folder.create", entityType: "media_folder", entityId: id, after: { name: step.name, parentId, auto: true } }),
			);
			ids.push(id);
		}
		try {
			await ctx.db.batch(statements);
			return { month: real.month, path, folderId: ids.at(-1) ?? null, canCreate };
		} catch (error) {
			if (!folderRefused(error)) throw error;
		}
	}
	throw new ApiError(409, "conflict", "Thư mục đang được người khác sửa. Hãy thử lại.");
}
