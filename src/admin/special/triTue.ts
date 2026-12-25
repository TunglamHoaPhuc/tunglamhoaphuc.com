// The page Trí Tuệ Phật Pháp, block by block (setting keys page.tri-tue.<block>), with drafts at "<key>.draft": the same
// way as the home page (home.ts). Editors with the update right write a draft; saving the live key (publish) needs the
// publish right and removes the draft. The public site reads the live keys only (or a draft behind a preview code).
import { isTriTueBlock, KINDS, TRI_TUE_BLOCKS, TRI_TUE_DEFAULTS, type Kind, type TriTueBlock } from "../../libs/triTueSettings";
import type { AuthContext, Authed } from "../auth/service";
import { bare } from "../../libs/content/normalize";
import { text, type AdminStmt, type Row } from "../db";
import { ApiError, notFound } from "../http/errors";
import { likeWord } from "../http/paging";
import { mediaPath, replaceUsageStatements } from "../media/service";
import { kindOfRow as kindOfPost, live as liveCondition } from "../../libs/content/sources/d1";
import { effectiveStatus } from "../content/service";
import { SERIES_SECTION } from "../content/series";
import { searchWords } from "../content/search";
import { audit, checkMediaAll, invalid, json } from "./common";

export type BlockState = { block: TriTueBlock; key: string; label: string; live: unknown | null; draft: unknown | null; hasDraft: boolean };
type Pin = { type: "post" | "series"; id: string };

const keyOf = (block: TriTueBlock) => TRI_TUE_BLOCKS[block].key;
const BLOCKS = Object.keys(TRI_TUE_BLOCKS) as TriTueBlock[];
const KIND_BLOCKS: Kind[] = [...KINDS];

async function readKey(ctx: AuthContext, key: string): Promise<unknown | null> {
	const row = await ctx.db.prepare("SELECT value FROM setting WHERE key = ?").bind(key).first();
	return row ? json<unknown | null>(row.value, null) : null;
}

const writeKey = (ctx: AuthContext, key: string, value: unknown): AdminStmt =>
	ctx.db.prepare("INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(key, JSON.stringify(value));

function collectMediaIds(value: unknown, into: Set<string>): void {
	if (Array.isArray(value)) value.forEach((item) => collectMediaIds(item, into));
	else if (value && typeof value === "object") {
		for (const [name, inner] of Object.entries(value)) {
			if (/MediaId$/.test(name) && typeof inner === "string" && inner) into.add(inner);
			else collectMediaIds(inner, into);
		}
	}
}

// ------------------------------------------------------------------ posts of the section, by kind

const POST_SELECT = `SELECT p.id, p.title, p.status, p.publish_at, p.published_date, p.extra, p.videos, p.deleted_at, p.section, c.slug AS cat_slug
	FROM post p LEFT JOIN category c ON c.id = p.category_id`;

/** The number of published posts of the section, by kind. */
async function countByKind(ctx: AuthContext): Promise<Record<Kind, number>> {
	const { results } = await ctx.db.prepare(`${POST_SELECT} WHERE p.section = ? AND ${liveCondition("p")}`).bind(SERIES_SECTION).all();
	const counts: Record<Kind, number> = { book: 0, article: 0, audio: 0, video: 0 };
	for (const row of results) counts[kindOfPost(row)] += 1;
	return counts;
}

// ------------------------------------------------------------------ reading

export async function getBlock(ctx: AuthContext, blockName: string): Promise<BlockState> {
	if (!isTriTueBlock(blockName)) throw notFound("Khối trang Trí Tuệ Phật Pháp");
	const key = keyOf(blockName);
	const [live, draft] = await Promise.all([readKey(ctx, key), readKey(ctx, `${key}.draft`)]);
	return { block: blockName, key, label: TRI_TUE_BLOCKS[blockName].label, live, draft, hasDraft: draft !== null };
}

/** The pins a block holds (blocks without pins: none). */
function pinsOf(block: TriTueBlock, value: unknown): Pin[] {
	if (!value || typeof value !== "object" || Array.isArray(value)) return [];
	if (block !== "featured" && !KIND_BLOCKS.includes(block as Kind)) return [];
	const pins = (value as { pins?: unknown }).pins;
	if (!Array.isArray(pins)) return [];
	return pins.filter((pin): pin is Pin => !!pin && typeof pin === "object" && ((pin as Pin).type === "post" || (pin as Pin).type === "series") && typeof (pin as Pin).id === "string");
}

/** A pin that leads nowhere on the public page: the thing is gone, hidden, not published, or (for a kind block) of another kind. */
async function pinWarning(ctx: AuthContext, block: TriTueBlock, pin: Pin): Promise<string | null> {
	if (pin.type === "series") {
		const row = await ctx.db.prepare("SELECT title, status, deleted_at FROM series WHERE id = ?").bind(pin.id).first();
		if (!row) return `Bộ đã ghim (${pin.id}) không còn tồn tại. Trang công khai bỏ qua mục này.`;
		if (row.deleted_at) return `Bộ "${text(row.title)}" đã vào thùng rác. Trang công khai bỏ qua mục này.`;
		if (text(row.status) !== "published") return `Bộ "${text(row.title)}" đang ẩn. Trang công khai bỏ qua mục này.`;
		return null;
	}
	const row = await ctx.db.prepare(`${POST_SELECT} WHERE p.id = ?`).bind(pin.id).first();
	if (!row) return `Bài đã ghim (${pin.id}) không còn tồn tại. Trang công khai bỏ qua mục này.`;
	const title = text(row.title);
	if (row.deleted_at) return `Bài "${title}" đã vào thùng rác. Trang công khai bỏ qua mục này.`;
	if (effectiveStatus(row, ctx.now()) !== "published") return `Bài "${title}" chưa xuất bản hoặc đang ẩn. Trang công khai bỏ qua mục này.`;
	if (KIND_BLOCKS.includes(block as Kind) && kindOfPost(row) !== block) return `Bài "${title}" không thuộc loại của khối này.`;
	return null;
}

/** The titles of the pinned posts and series of every block (live and draft), as `"post:<id>"` / `"series:<id>"`, for the editor to name them. */
async function pinTitlesOf(ctx: AuthContext, blocks: BlockState[]): Promise<Record<string, string>> {
	const titles: Record<string, string> = {};
	for (const state of blocks) {
		for (const value of [state.live, state.draft]) {
			for (const pin of pinsOf(state.block, value)) {
				const key = `${pin.type}:${pin.id}`;
				if (key in titles) continue;
				const row = await ctx.db.prepare(pin.type === "series" ? "SELECT title FROM series WHERE id = ?" : "SELECT title FROM post WHERE id = ?").bind(pin.id).first();
				if (row) titles[key] = text(row.title);
			}
		}
	}
	return titles;
}

async function warningsOf(ctx: AuthContext, blocks: BlockState[]): Promise<{ block: TriTueBlock; message: string }[]> {
	const out: { block: TriTueBlock; message: string }[] = [];
	for (const state of blocks) {
		for (const [which, value] of [["", state.live], ["Bản nháp: ", state.draft]] as const) {
			for (const pin of pinsOf(state.block, value)) {
				const message = await pinWarning(ctx, state.block, pin);
				if (message) out.push({ block: state.block, message: `${which}${message}` });
			}
		}
	}
	return out;
}

export async function getTriTue(ctx: AuthContext) {
	const blocks: BlockState[] = [];
	for (const block of BLOCKS) blocks.push(await getBlock(ctx, block));
	const ids = new Set<string>();
	for (const state of blocks) for (const value of [state.live, state.draft]) collectMediaIds(value, ids);
	const media: Record<string, string> = {};
	for (const id of ids) {
		const row = await ctx.db.prepare("SELECT r2_key, url FROM media WHERE id = ? AND deleted_at IS NULL").bind(id).first();
		if (row) media[id] = mediaPath(text(row.r2_key) || null, text(row.url) || null);
	}
	return { blocks, media, defaults: TRI_TUE_DEFAULTS, counts: await countByKind(ctx), pinTitles: await pinTitlesOf(ctx, blocks), warnings: await warningsOf(ctx, blocks) };
}

// ------------------------------------------------------------------ pin options

export type PinOption = { type: "post" | "series"; id: string; title: string; kind: Kind; date: string };

/** Posts or series of the section to pin: the typed words (without accents) must all appear in the title; no words -> the latest. At most 20. */
export async function pinOptions(ctx: AuthContext, q: string, type: string): Promise<{ items: PinOption[] }> {
	if (type !== "post" && type !== "series") throw invalid("type", "Loại phải là post hoặc series.");
	const words = searchWords(q);
	if (type === "post") {
		const where = words.map(() => "p.search_text LIKE ?").join(" AND ");
		const { results: indexed } = await ctx.db
			.prepare(`${POST_SELECT} WHERE p.section = ? AND ${liveCondition("p")}${where ? ` AND ${where}` : ""} ORDER BY p.published_date DESC, p.id LIMIT 20`)
			.bind(SERIES_SECTION, ...words.map(likeWord))
			.all();
		// Rows the import left without search text are matched on their title, without accents, here.
		const { results: unindexed } = words.length
			? await ctx.db.prepare(`${POST_SELECT} WHERE p.section = ? AND ${liveCondition("p")} AND p.search_text = '' ORDER BY p.published_date DESC LIMIT 1000`).bind(SERIES_SECTION).all()
			: { results: [] as Row[] };
		const byTitle = unindexed.filter((row) => words.every((word) => bare(text(row.title)).includes(word)));
		return { items: [...indexed, ...byTitle].slice(0, 20).map((row) => ({ type: "post" as const, id: text(row.id), title: text(row.title), kind: kindOfPost(row), date: text(row.published_date) })) };
	}
	const { results } = await ctx.db.prepare("SELECT id, title, updated_at, created_at FROM series WHERE section = ? AND deleted_at IS NULL AND status = 'published' ORDER BY position, title").bind(SERIES_SECTION).all();
	const items: PinOption[] = [];
	for (const row of results) {
		if (!words.every((word) => bare(text(row.title)).includes(word))) continue;
		const { results: parts } = await ctx.db
			.prepare(`${POST_SELECT} WHERE p.series_id = ? AND ${liveCondition("p")} ORDER BY p.series_position, p.published_date, p.id`)
			.bind(text(row.id))
			.all();
		const first = parts[0];
		items.push({
			type: "series",
			id: text(row.id),
			title: text(row.title),
			kind: first ? kindOfPost(first) : "article",
			date: parts.map((part) => text(part.published_date)).sort().at(-1) ?? text(row.updated_at || row.created_at).slice(0, 10),
		});
		if (items.length >= 20) break;
	}
	return { items };
}

// ------------------------------------------------------------------ writing

function parse(blockName: string, value: unknown): { block: TriTueBlock; value: unknown } {
	if (!isTriTueBlock(blockName)) throw notFound("Khối trang Trí Tuệ Phật Pháp");
	const result = TRI_TUE_BLOCKS[blockName].schema.safeParse(value);
	if (!result.success) {
		const fields: Record<string, string> = {};
		for (const issue of result.error.issues) fields[issue.path.join(".") || "_"] ??= issue.message;
		throw new ApiError(400, "invalid_input", "Dữ liệu chưa hợp lệ.", fields);
	}
	return { block: blockName, value: result.data };
}

async function validateBlock(ctx: AuthContext, block: TriTueBlock, value: unknown): Promise<{ uses: { mediaId: string; field: string }[] }> {
	const uses: { mediaId: string; field: string }[] = [];
	if (block === "header") {
		const id = (value as { imageMediaId: string | null }).imageMediaId;
		if (id) uses.push({ mediaId: id, field: "header-image" });
	}
	if (block === "reading") {
		const cards = value as { id: string; imageMediaId: string | null }[];
		if (new Set(cards.map((card) => card.id)).size !== cards.length) throw invalid("_", "Có hai thẻ trùng nhau.");
		for (const card of cards) if (card.imageMediaId) uses.push({ mediaId: card.imageMediaId, field: `reading-${card.id}-image` });
	}
	for (const use of uses) await checkMediaAll(ctx, "imageMediaId", [use.mediaId]);
	// A pin must name something that exists (deleted or hidden is only a warning later, never a refusal now).
	const pins = pinsOf(block, value);
	for (const [index, pin] of pins.entries()) {
		const found = await ctx.db.prepare(pin.type === "series" ? "SELECT 1 AS yes FROM series WHERE id = ? AND section = ?" : "SELECT 1 AS yes FROM post WHERE id = ? AND section = ?").bind(pin.id, SERIES_SECTION).first();
		if (!found) throw new ApiError(400, "invalid_input", "Có mục ghim không tồn tại.", { [`pins.${index}`]: pin.type === "series" ? "Bộ này không tồn tại." : "Bài này không tồn tại trong Trí Tuệ Phật Pháp." });
	}
	if (new Set(pins.map((pin) => `${pin.type}:${pin.id}`)).size !== pins.length) throw invalid("pins", "Có mục được ghim hai lần.");
	return { uses };
}

/** Saves a draft; with `publish` it writes the live key instead (needs the publish right, checked by the caller) and drops the draft. */
export async function saveBlock(ctx: AuthContext, by: Authed, blockName: string, input: unknown, publish: boolean) {
	const { block, value } = parse(blockName, input);
	const { uses } = await validateBlock(ctx, block, value);
	const key = keyOf(block);
	const target = publish ? key : `${key}.draft`;
	const before = await readKey(ctx, target);
	const statements: AdminStmt[] = [
		writeKey(ctx, target, value),
		...replaceUsageStatements(ctx, "setting", target, uses),
		audit(ctx, by, { action: publish ? "tri_tue.publish" : "tri_tue.save_draft", entityType: "setting", entityId: target, before: before ?? undefined, after: value }),
	];
	if (publish) statements.push(ctx.db.prepare("DELETE FROM setting WHERE key = ?").bind(`${key}.draft`), ...replaceUsageStatements(ctx, "setting", `${key}.draft`, []));
	await ctx.db.batch(statements);
	return getBlock(ctx, block);
}

/** Copies the draft over the live value (checked again: what it names may be gone since). */
export async function publishDraft(ctx: AuthContext, by: Authed, blockName: string) {
	if (!isTriTueBlock(blockName)) throw notFound("Khối trang Trí Tuệ Phật Pháp");
	const draft = await readKey(ctx, `${keyOf(blockName)}.draft`);
	if (draft === null) throw new ApiError(409, "no_draft", "Khối này chưa có bản nháp để xuất bản.");
	return saveBlock(ctx, by, blockName, draft, true);
}

export async function discardDraft(ctx: AuthContext, by: Authed, blockName: string) {
	if (!isTriTueBlock(blockName)) throw notFound("Khối trang Trí Tuệ Phật Pháp");
	const key = keyOf(blockName);
	const draft = await readKey(ctx, `${key}.draft`);
	if (draft === null) throw new ApiError(409, "no_draft", "Khối này không có bản nháp.");
	await ctx.db.batch([
		ctx.db.prepare("DELETE FROM setting WHERE key = ?").bind(`${key}.draft`),
		...replaceUsageStatements(ctx, "setting", `${key}.draft`, []),
		audit(ctx, by, { action: "tri_tue.discard_draft", entityType: "setting", entityId: `${key}.draft`, before: draft }),
	]);
	return getBlock(ctx, blockName);
}
