// The page Kho Ảnh Tư Liệu: its header and its mốc (setting keys page.kho-anh.header / .moc), with drafts at "<key>.draft".
// Editors with the update right write a draft; saving the live key (publish) needs the publish right and removes the draft.
// The public site reads the live keys only. A media id becomes an address the same way for both: the live `media` row,
// then mediaPath(r2_key, url) (see the head of libs/khoAnhSettings.ts).
import { isKhoAnhBlock, KHO_ANH_BLOCKS, KHO_ANH_DEFAULTS, type KhoAnhBlock, type KhoAnhHeader, type KhoAnhMocSetting } from "../../libs/khoAnhSettings";
import type { AuthContext, Authed } from "../auth/service";
import { text, type AdminStmt } from "../db";
import { ApiError, notFound } from "../http/errors";
import { mediaPath, replaceUsageStatements } from "../media/service";
import { audit, checkMedia, json } from "./common";

export type KhoAnhBlockState = { block: KhoAnhBlock; key: string; label: string; live: unknown | null; draft: unknown | null; hasDraft: boolean };

const BLOCKS = Object.keys(KHO_ANH_BLOCKS) as KhoAnhBlock[];

async function readKey(ctx: AuthContext, key: string): Promise<unknown | null> {
	const row = await ctx.db.prepare("SELECT value FROM setting WHERE key = ?").bind(key).first();
	return row ? json<unknown | null>(row.value, null) : null;
}

function blockOf(name: string): KhoAnhBlock {
	if (!isKhoAnhBlock(name)) throw notFound("Khối trang Kho Ảnh Tư Liệu");
	return name;
}

export async function getKhoAnhBlock(ctx: AuthContext, name: string): Promise<KhoAnhBlockState> {
	const block = blockOf(name);
	const { key, label } = KHO_ANH_BLOCKS[block];
	const [live, draft] = await Promise.all([readKey(ctx, key), readKey(ctx, `${key}.draft`)]);
	return { block, key, label, live, draft, hasDraft: draft !== null };
}

/** The pictures a stored value names, with the field each sits in (header: "imageMediaId"; mốc: "<row>.imageMediaId"). */
function picturesOf(block: KhoAnhBlock, value: unknown): { mediaId: string; field: string; usage: string; what: string }[] {
	const rows = block === "header" ? [value] : Array.isArray(value) ? value : [];
	return rows.flatMap((row, index) => {
		const item = (row ?? {}) as Partial<KhoAnhMocSetting> & Partial<KhoAnhHeader>;
		if (typeof item.imageMediaId !== "string" || !item.imageMediaId) return [];
		return block === "header"
			? [{ mediaId: item.imageMediaId, field: "imageMediaId", usage: "header-image", what: "Ảnh đầu trang" }]
			: [{ mediaId: item.imageMediaId, field: `${index}.imageMediaId`, usage: `moc-${item.year}-image`, what: `Ảnh mốc ${item.year}` }];
	});
}

export async function getKhoAnh(ctx: AuthContext) {
	const blocks: KhoAnhBlockState[] = [];
	for (const block of BLOCKS) blocks.push(await getKhoAnhBlock(ctx, block));
	const media: Record<string, string> = {};
	const warnings: { block: KhoAnhBlock; message: string }[] = [];
	for (const state of blocks) {
		for (const [which, value] of [["", state.live], ["Bản nháp: ", state.draft]] as const) {
			for (const picture of picturesOf(state.block, value)) {
				const row = await ctx.db.prepare("SELECT r2_key, url FROM media WHERE id = ? AND deleted_at IS NULL").bind(picture.mediaId).first();
				if (row) media[picture.mediaId] = mediaPath(text(row.r2_key) || null, text(row.url) || null);
				else warnings.push({ block: state.block, message: `${which}${picture.what} không còn trong thư viện. Trang công khai hiện mục này không có ảnh.` });
			}
		}
	}
	return { blocks, media, defaults: KHO_ANH_DEFAULTS, warnings };
}

/** Saves a draft; with `publish` it writes the live key instead (needs the publish right, checked by the caller) and drops the draft. */
export async function saveKhoAnhBlock(ctx: AuthContext, by: Authed, name: string, input: unknown, publish: boolean) {
	const block = blockOf(name);
	const parsed = KHO_ANH_BLOCKS[block].schema.safeParse(input);
	if (!parsed.success) {
		const fields: Record<string, string> = {};
		for (const issue of parsed.error.issues) fields[issue.path.join(".") || "_"] ??= issue.message;
		throw new ApiError(400, "invalid_input", "Dữ liệu chưa hợp lệ.", fields);
	}
	const value = parsed.data;
	const pictures = picturesOf(block, value);
	for (const picture of pictures) await checkMedia(ctx, picture.field, picture.mediaId);
	const { key } = KHO_ANH_BLOCKS[block];
	const target = publish ? key : `${key}.draft`;
	const before = await readKey(ctx, target);
	const statements: AdminStmt[] = [
		ctx.db.prepare("INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(target, JSON.stringify(value)),
		...replaceUsageStatements(ctx, "setting", target, pictures.map((picture) => ({ mediaId: picture.mediaId, field: picture.usage }))),
		audit(ctx, by, { action: publish ? "kho_anh.publish" : "kho_anh.save_draft", entityType: "setting", entityId: target, before: before ?? undefined, after: value }),
	];
	if (publish) statements.push(ctx.db.prepare("DELETE FROM setting WHERE key = ?").bind(`${key}.draft`), ...replaceUsageStatements(ctx, "setting", `${key}.draft`, []));
	await ctx.db.batch(statements);
	return getKhoAnhBlock(ctx, block);
}

/** Copies the draft over the live value (checked again: a picture it names may be gone since). */
export async function publishKhoAnhDraft(ctx: AuthContext, by: Authed, name: string) {
	const block = blockOf(name);
	const draft = await readKey(ctx, `${KHO_ANH_BLOCKS[block].key}.draft`);
	if (draft === null) throw new ApiError(409, "no_draft", "Khối này chưa có bản nháp để xuất bản.");
	return saveKhoAnhBlock(ctx, by, block, draft, true);
}

export async function discardKhoAnhDraft(ctx: AuthContext, by: Authed, name: string) {
	const block = blockOf(name);
	const key = `${KHO_ANH_BLOCKS[block].key}.draft`;
	const draft = await readKey(ctx, key);
	if (draft === null) throw new ApiError(409, "no_draft", "Khối này không có bản nháp.");
	await ctx.db.batch([
		ctx.db.prepare("DELETE FROM setting WHERE key = ?").bind(key),
		...replaceUsageStatements(ctx, "setting", key, []),
		audit(ctx, by, { action: "kho_anh.discard_draft", entityType: "setting", entityId: key, before: draft }),
	]);
	return getKhoAnhBlock(ctx, block);
}
