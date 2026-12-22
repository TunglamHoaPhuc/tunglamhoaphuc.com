// Kỳ (RV-33): the holdings of a series. Everything here works on the draft; only publish.ts touches what the public reads.
import type { AuthContext, Authed } from "../auth/service";
import { num, text, type Row } from "../db";
import { ApiError, notFound } from "../http/errors";
import { likeWord } from "../http/paging";
import { newId } from "../ids";
import { searchWords } from "../content/search";
import { randomToken } from "../auth/tokens";
import { can } from "../rbac/check";
import { revisionStatement } from "../revision";
import { registerTrashable } from "../trash";
import { audit, invalid, stamp } from "../special/common";
import { emptyDoc, eventDocSchema, publicPath, readEventDoc, type EventDoc } from "../../libs/eventSeries/document";
import { addressFor, adminPathOf, cleanHtml, conflict, editedWhileHidden, entitiesOf, isLive, linksOf, LOCK_MS, mediaIdsOf, mediaRows, mustHide, nameOf, nextVersion, PAGE_SECTIONS, placeOf, SITE, targetOf, usageStatements, writeError, type EntityType, type Link } from "./common";
import { aiOf } from "./suggest";
import type { InstanceDetail, InstanceRow, InstanceStatus, LinkedItem, Target } from "./types";

const TAKEN = "Địa chỉ này đã có kỳ khác của dòng này dùng.";
/** The draft and the published copy sit in one row, and D1 takes at most 2 MB a row. */
const MAX_DOC_BYTES = 900_000;

const LIST_COLUMNS = "i.id, i.slug, i.title, i.start_date, i.end_date, i.status, i.updated_at, (i.published_json IS NULL OR i.published_json != i.draft_json) AS has_changes";

const rowOf = (row: Row): InstanceRow => ({
	id: text(row.id),
	slug: text(row.slug),
	title: text(row.title),
	startDate: text(row.start_date),
	endDate: text(row.end_date),
	status: text(row.status) as InstanceStatus,
	hasChanges: num(row.has_changes) === 1,
	updatedAt: text(row.updated_at) || null,
});

/** The holdings of a series, newest first (without their documents). */
export async function instanceRows(ctx: AuthContext, seriesId: string): Promise<InstanceRow[]> {
	const { results } = await ctx.db.prepare(`SELECT ${LIST_COLUMNS} FROM event_instance i WHERE i.series_id = ? AND i.deleted_at IS NULL ORDER BY i.start_date DESC, i.id DESC`).bind(seriesId).all();
	return results.map(rowOf);
}

export async function findInstance(ctx: AuthContext, id: string): Promise<Row> {
	const row = await ctx.db
		.prepare(
			`SELECT i.*, ${LIST_COLUMNS}, s.slug AS series_slug, s.title AS series_title, s.status AS series_status, s.deleted_at AS series_deleted_at
			 FROM event_instance i JOIN event_series s ON s.id = i.series_id WHERE i.id = ? AND i.deleted_at IS NULL`,
		)
		.bind(id)
		.first();
	if (!row) throw notFound("Kỳ");
	return row;
}

export const draftOf = (row: Row): EventDoc => readEventDoc(row.draft_json) ?? emptyDoc(text(row.title), text(row.start_date), text(row.end_date));

const PUBLISHING = "Kỳ này đang được xuất bản hoặc gỡ. Hãy đợi khoảng hai phút rồi thử lại.";
export const publishing = () => new ApiError(409, "publishing", PUBLISHING);
/** A `publishing_at` up to this moment belongs to a publish that died. */
export const lockEdge = (ctx: AuthContext) => new Date(ctx.now().getTime() - LOCK_MS).toISOString();
export const isBusy = (ctx: AuthContext, row: Row) => !!text(row.publishing_at) && text(row.publishing_at) > lockEdge(ctx);
const NOT_BUSY = "(publishing_at IS NULL OR publishing_at <= ?)";

/** Refuses a write on a holding that is being published, or that was saved by somebody else since. */
export function checkCurrent(ctx: AuthContext, row: Row, version: number): void {
	if (isBusy(ctx, row)) throw publishing();
	if (num(row.version) !== version) throw conflict();
}

export async function instanceDetail(ctx: AuthContext, by: Authed, row: Row): Promise<InstanceDetail> {
	const doc = draftOf(row);
	const links = await linksOf(ctx, text(row.id));
	const media = await mediaRows(ctx.db, await mediaIdsOf(doc));
	const path = publicPath(text(row.series_slug), text(row.slug));
	const may = (action: "update" | "publish" | "delete") => can(by.permissions, "eventSeries", action);
	return {
		...rowOf(row),
		series: { id: text(row.series_id), slug: text(row.series_slug), title: text(row.series_title) },
		doc,
		version: num(row.version) || 1,
		publishedAt: text(row.published_at) || null,
		slugLocked: !!text(row.first_published_at),
		media: Object.fromEntries([...media].filter(([, item]) => !item.deleted).map(([id, item]) => [id, { url: item.url, thumbUrl: item.thumbUrl }])),
		linkedItems: await linkedItemsOf(ctx, by, doc),
		targets: links.flatMap((link) => standing(by, link)),
		publicPath: path,
		publicUrl: `${SITE}${path}`,
		rights: { update: may("update"), publish: may("publish"), delete: may("delete") },
		aiAvailable: aiOf(ctx.env) !== null,
	};
}

/** How a record of the holding stands now, before anybody presses Xuất bản. */
function standing(by: Authed, { role, managed, synced, entity }: Link): Target[] {
	if (!entity) return [];
	if (!managed) return [targetOf(by, role, "linked", entity)];
	const place = entity.deleted ? "show" : placeOf(entity, synced);
	return [{ ...targetOf(by, role, place === "live" ? "unchanged" : place === "kept" ? "kept_hidden" : "hidden", entity, synced), ...(!entity.deleted && editedWhileHidden(entity, synced) ? { editedElsewhere: true } : {}) }];
}

export async function getInstance(ctx: AuthContext, by: Authed, id: string): Promise<InstanceDetail> {
	return instanceDetail(ctx, by, await findInstance(ctx, id));
}

export const entityTypeOf = (type: "event" | "post"): EntityType => (type === "event" ? "calendar_event" : "post");

/** What the draft attaches, in its order; something gone since is still listed, so that it can be taken out. */
async function linkedItemsOf(ctx: AuthContext, by: Authed, doc: EventDoc): Promise<LinkedItem[]> {
	const idsOf = (type: "event" | "post") => doc.linked.filter((item) => item.type === type).map((item) => item.id);
	const found = { event: await entitiesOf(ctx, "calendar_event", idsOf("event")), post: await entitiesOf(ctx, "post", idsOf("post")) };
	return doc.linked.map(({ type, id }) => {
		const entity = found[type].get(id);
		return { type, id, ...(entity && !entity.deleted ? nameOf(by, entity) : { title: "(Mục này đã bị xóa)", date: "" }), adminPath: adminPathOf(entityTypeOf(type), id) };
	});
}

// ------------------------------------------------------------------ writing the draft

const slugTaken = (ctx: AuthContext, seriesId: string, exceptId = "") => async (slug: string) =>
	!!(await ctx.db.prepare("SELECT 1 AS yes FROM event_instance WHERE series_id = ? AND slug = ? AND deleted_at IS NULL AND id != ?").bind(seriesId, slug, exceptId).first());

const shift = (day: string, from: string, to: string) => new Date(Date.parse(`${day}T00:00:00Z`) + Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)).toISOString().slice(0, 10);

function encode(doc: EventDoc): string {
	const value = JSON.stringify(doc);
	if (new TextEncoder().encode(value).length > MAX_DOC_BYTES) throw new ApiError(413, "too_large", "Nội dung của kỳ quá lớn (hơn 900 KB chữ). Hãy rút gọn bản chép lời hoặc bài tin.");
	return value;
}

/** The document through its schema; the fields of the errors are named as in the request ("doc.title"). */
export function checkDoc(value: unknown): EventDoc {
	const result = eventDocSchema.safeParse(value);
	if (result.success) return result.data;
	const fields: Record<string, string> = {};
	for (const issue of result.error.issues) fields[["doc", ...issue.path].join(".")] ??= issue.message;
	throw new ApiError(400, "invalid_input", "Nội dung của kỳ chưa hợp lệ.", fields);
}

export type NewInstance = { title: string; startDate: string; endDate?: string; slug?: string; copyFrom?: string };

export async function createInstance(ctx: AuthContext, by: Authed, seriesId: string, input: NewInstance): Promise<InstanceDetail> {
	if (!(await ctx.db.prepare("SELECT 1 AS yes FROM event_series WHERE id = ? AND deleted_at IS NULL").bind(seriesId).first())) throw notFound("Dòng sự kiện");
	const sourceRow = input.copyFrom ? await ctx.db.prepare("SELECT title, start_date, end_date, draft_json FROM event_instance WHERE id = ? AND deleted_at IS NULL").bind(input.copyFrom).first() : null;
	if (input.copyFrom && !sourceRow) throw invalid("copyFrom", "Kỳ để chép không còn.");
	const source = sourceRow ? draftOf(sourceRow) : null;
	// Without a last day, a copy lasts as long as the holding it is copied from.
	const endDate = input.endDate || (source ? shift(source.endDate, source.startDate, input.startDate) : input.startDate);
	if (endDate < input.startDate) throw invalid("endDate", "Ngày kết thúc không được trước ngày bắt đầu.");
	const doc = checkDoc({
		...emptyDoc(input.title, input.startDate, endDate),
		...(source
			? {
					location: source.location,
					eventCategoryId: source.eventCategoryId,
					introHtml: source.introHtml,
					tags: source.tags,
					sessions: source.sessions.map((session) => ({ ...session, date: shift(session.date, source.startDate, input.startDate) })).filter((session) => session.date <= endDate),
				}
			: {}),
	});
	const slug = await addressFor(input.slug, doc.title, slugTaken(ctx, seriesId), TAKEN);
	const id = newId("ky", ctx.now().getTime());
	const now = stamp(ctx);
	const draft = encode(doc);
	try {
		await ctx.db.batch([
			ctx.db
				.prepare("INSERT INTO event_instance (id, series_id, slug, title, start_date, end_date, status, draft_json, preview_nonce, version, created_at, updated_at, created_by, updated_by) VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?, 1, ?, ?, ?, ?)")
				.bind(id, seriesId, slug, doc.title, doc.startDate, doc.endDate, draft, randomToken(16), now, now, by.user.id, by.user.id),
			...(await usageStatements(ctx, id, doc, null)),
			revisionStatement(ctx, by, "event_instance", id, 1, { slug, doc }, "Tạo kỳ"),
			audit(ctx, by, { action: "event_instance.create", entityType: "event_instance", entityId: id, after: { seriesId, slug, title: doc.title, startDate: doc.startDate, endDate: doc.endDate, ...(input.copyFrom ? { copyFrom: input.copyFrom } : {}) } }),
		]);
	} catch (error) {
		writeError(error, TAKEN);
	}
	return getInstance(ctx, by, id);
}

/** Saves the draft. The public site keeps reading the published copy. */
export async function saveDraft(ctx: AuthContext, by: Authed, id: string, version: number, input: EventDoc, typedSlug?: string): Promise<InstanceDetail> {
	const row = await findInstance(ctx, id);
	checkCurrent(ctx, row, version);
	const oldSlug = text(row.slug);
	let slug = oldSlug;
	if (typedSlug !== undefined && typedSlug.trim() !== oldSlug) {
		if (text(row.first_published_at)) throw new ApiError(409, "slug_locked", "Kỳ này đã từng lên trang nên địa chỉ không đổi được nữa (đường dẫn đã chia sẻ sẽ hỏng).", { slug: "Địa chỉ đã khóa." });
		slug = await addressFor(typedSlug, input.title, slugTaken(ctx, text(row.series_id), id), TAKEN);
	}
	const doc: EventDoc = { ...input, introHtml: await cleanHtml(ctx.db, input.introHtml), newsHtml: await cleanHtml(ctx.db, input.newsHtml) };
	const draft = encode(doc);
	const before = draftOf(row);
	const changed = (Object.keys(doc) as (keyof EventDoc)[]).filter((key) => JSON.stringify(doc[key]) !== JSON.stringify(before[key]));
	const now = stamp(ctx);
	try {
		await ctx.db.batch([
			ctx.db
				.prepare(`UPDATE event_instance SET ${nextVersion(NOT_BUSY)}, slug = ?, title = ?, start_date = ?, end_date = ?, draft_json = ?, updated_by = ?, updated_at = ? WHERE id = ?`)
				.bind(version, lockEdge(ctx), slug, doc.title, doc.startDate, doc.endDate, draft, by.user.id, now, id),
			...(await usageStatements(ctx, id, doc, readEventDoc(row.published_json))),
			revisionStatement(ctx, by, "event_instance", id, version + 1, { slug, doc }, "Lưu nháp"),
			// The words themselves are in the revision; the log says which parts changed.
			audit(ctx, by, { action: "event_instance.update", entityType: "event_instance", entityId: id, before: { slug: oldSlug, title: before.title }, after: { slug, title: doc.title, changed } }),
		]);
	} catch (error) {
		writeError(error, TAKEN);
	}
	return getInstance(ctx, by, id);
}

/**
 * To the trash, never while something of it is on the site. What was attached is let go (another holding may take it); the records it made
 * stay its own, so that a restored holding carries on with them.
 */
export async function deleteInstance(ctx: AuthContext, by: Authed, id: string): Promise<void> {
	const row = await findInstance(ctx, id);
	if (isBusy(ctx, row)) throw publishing();
	const live = (await linksOf(ctx, id)).filter((link) => link.managed && link.entity && isLive(link.entity));
	if (text(row.status) === "published" || live.some((link) => mustHide(link.entity!, link.synced))) throw new ApiError(409, "still_live", "Kỳ này còn nội dung đang hiện trên trang. Hãy gỡ khỏi trang trước rồi mới xóa.");
	// Taking off leaves these alone (mustHide), so the way out is another one.
	if (live.length) throw new ApiError(409, "still_live", `Bài "${nameOf(by, live[0].entity!, live[0].synced).title}" của kỳ này đang được hẹn giờ lên trang. Hãy bỏ hẹn giờ ở bài đó trước rồi mới xóa kỳ.`);
	const version = num(row.version) || 1;
	const now = stamp(ctx);
	try {
		await ctx.db.batch([
			ctx.db
				.prepare(`UPDATE event_instance SET ${nextVersion(`${NOT_BUSY} AND status != 'published'`)}, deleted_at = ?, deleted_by = ?, updated_at = ?, preview_nonce = ? WHERE id = ?`)
				// A new nonce: the preview links given out stay dead even when the holding is restored.
				.bind(version, lockEdge(ctx), now, by.user.id, now, randomToken(16), id),
			ctx.db.prepare("DELETE FROM event_instance_link WHERE instance_id = ? AND managed = 0").bind(id),
			revisionStatement(ctx, by, "event_instance", id, version + 1, { slug: text(row.slug), doc: draftOf(row) }, "Đưa vào thùng rác"),
			audit(ctx, by, { action: "event_instance.trash", entityType: "event_instance", entityId: id, before: { title: row.title, slug: row.slug, status: row.status } }),
		]);
	} catch (error) {
		writeError(error, TAKEN);
	}
}

registerTrashable({
	type: "event_instance",
	label: "Kỳ khóa tu",
	table: "event_instance",
	titleSql: "title",
	module: "eventSeries",
	// deleteInstance refuses a live one, so this is never true in practice; were such a row to exist, restoring it would be publishing.
	isLive: (row) => text(row.status) === "published",
	hasCreatedBy: true,
	guard: async (ctx, _by, id, action) => {
		if (action !== "update") return;
		const series = await ctx.db.prepare("SELECT s.deleted_at FROM event_instance i JOIN event_series s ON s.id = i.series_id WHERE i.id = ?").bind(id).first();
		if (text(series?.deleted_at)) throw new ApiError(409, "series_deleted", "Không khôi phục được: dòng sự kiện của kỳ này cũng đang ở thùng rác. Hãy khôi phục dòng sự kiện trước.");
	},
	purge: (ctx, _by, id) => [
		ctx.db.prepare("DELETE FROM event_instance_link WHERE instance_id = ?").bind(id),
		ctx.db.prepare("DELETE FROM revision WHERE entity_type = 'event_instance' AND entity_id = ?").bind(id),
		ctx.db.prepare("DELETE FROM media_usage WHERE entity_type = 'event_instance' AND entity_id = ?").bind(id),
	],
});

// ------------------------------------------------------------------ what can be attached

/** Published events, or posts with a page on the site, that no holding has yet (`instanceId`: what that one has attached is offered too), newest first. */
export async function linkOptions(ctx: AuthContext, type: "event" | "post", q: string, instanceId: string): Promise<LinkedItem[]> {
	const entityType = entityTypeOf(type);
	const args: unknown[] = [];
	const where = ["t.deleted_at IS NULL", "t.status = 'published'"];
	if (type === "post") {
		where.push(`t.section IN (${PAGE_SECTIONS.map(() => "?").join(", ")})`);
		args.push(...PAGE_SECTIONS);
	}
	const typed = q.trim().split(/\s+/).filter(Boolean).slice(0, 8);
	const byTitle = typed.map(() => "t.title LIKE ? ESCAPE '\\'").join(" AND ");
	const words = type === "post" ? searchWords(q) : [];
	if (typed.length) {
		where.push(words.length ? `((${words.map(() => "t.search_text LIKE ?").join(" AND ")}) OR (${byTitle}))` : `(${byTitle})`);
		args.push(...words.map((word) => `%${word}%`), ...typed.map(likeWord));
	}
	where.push("NOT EXISTS (SELECT 1 FROM event_instance_link l WHERE l.entity_type = ? AND l.entity_id = t.id AND NOT (l.instance_id = ? AND l.managed = 0))");
	args.push(entityType, instanceId);
	const [table, date] = type === "event" ? ["calendar_event", "t.start_date"] : ["post", "t.published_date"];
	const { results } = await ctx.db.prepare(`SELECT t.id, t.title, ${date} AS date FROM ${table} t WHERE ${where.join(" AND ")} ORDER BY ${date} DESC, t.id LIMIT 20`).bind(...args).all();
	return results.map((row) => ({ type, id: text(row.id), title: text(row.title), date: text(row.date), adminPath: adminPathOf(entityType, text(row.id)) }));
}

