// What the RV-33 services share: addresses, the version guard of every write, the pictures a document uses, and the records tied to a holding.
import type { AuthContext, Authed } from "../auth/service";
import { num, text, type AdminDb, type AdminStmt, type Row } from "../db";
import { ApiError } from "../http/errors";
import { mediaIdsIn, parseSafe, plainText, serialize, textOf, type HtmlNode } from "../content/html";
import { KINDS, publicPathOf, SECTIONS } from "../content/kinds";
import { mediaIdOfSrc } from "../media/ids";
import { mediaPath } from "../media/service";
import { can } from "../rbac/check";
import { conflictOf, invalid, json, slugFor } from "../special/common";
import { reservedSlugMessage, slugify } from "../slug";
import { IMAGE_WIDTH, imageAt } from "../../libs/content/media";
import { RESERVED_SLUGS, type EventDoc } from "../../libs/eventSeries/document";
import type { Target } from "./types";

export const SITE = "https://www.tunglamhoaphuc.com";
/** A publish that has not finished after this long is taken for dead. */
export const LOCK_MS = 2 * 60_000;
/** D1 allows 100 bound values in a statement. */
const ID_CHUNK = 90;
const USAGE_ROWS = 24;

const CONFLICT = "Người khác vừa sửa mục này. Hãy tải lại trang rồi sửa tiếp.";
export const conflict = () => new ApiError(409, "conflict", CONFLICT);

/**
 * `version = …` of an UPDATE: the next version while the row is still as it was read (and `extra` holds), else NULL, which the column
 * refuses. So a write that comes too late undoes its whole batch, the revision and the audit entry included, instead of changing no row.
 */
export const nextVersion = (extra = "") => `version = CASE WHEN version = ? AND deleted_at IS NULL${extra ? ` AND ${extra}` : ""} THEN version + 1 END`;

/** Turns what a failed batch throws into the 409 a person can act on; anything else is rethrown. */
export function writeError(error: unknown, slugMessage: string): never {
	const message = error instanceof Error ? error.message : String(error);
	if (/NOT NULL constraint failed: event_(series|instance)\.version/i.test(message)) throw conflict();
	if (/UNIQUE constraint failed: event_instance_link\./i.test(message)) throw new ApiError(409, "link_taken", "Có mục gắn sẵn vừa được kỳ khác dùng. Hãy tải lại trang.");
	conflictOf(error, slugMessage);
}

// ------------------------------------------------------------------ addresses

/** The first `length` characters of an address, without the dash a cut may leave at the end ("…-" + "-2" is not an address). */
const cut = (slug: string, length: number) => slug.slice(0, length).replace(/-+$/, "");

/** The first of `base`, `base-2`, `base-3`… that `taken` does not hold. */
export async function freeSlug(base: string, taken: (slug: string) => Promise<boolean>): Promise<string> {
	if (!(await taken(base))) return base;
	for (let n = 2; n < 200; n++) {
		const candidate = `${cut(base, 80 - String(n).length - 1)}-${n}`;
		if (!(await taken(candidate))) return candidate;
	}
	return `${cut(base, 60)}-${Date.now().toString(36)}`;
}

/** The address of something under /khoa-tu: one that was typed is used as it is or refused; one from the title takes the next free one. */
export async function addressFor(typed: string | undefined, title: string, taken: (slug: string) => Promise<boolean>, takenMessage: string): Promise<string> {
	if (!typed?.trim()) return freeSlug(slugify(title) || "khoa-tu", async (slug) => RESERVED_SLUGS.includes(slug) || taken(slug));
	const slug = slugFor(typed, title);
	if (RESERVED_SLUGS.includes(slug)) throw invalid("slug", `Địa chỉ "${slug}" đã dành cho trang khác của khóa tu. Hãy chọn địa chỉ khác.`);
	if (await taken(slug)) throw new ApiError(409, "slug_taken", takenMessage, { slug: takenMessage });
	return slug;
}

/**
 * The first free address for a record a holding makes, asked for in one query however many records share the name (a talk called "Khai thị"
 * may have a hundred before it, and a Worker may ask D1 1,000 times for one request). It is the address exactly as the record's service will
 * store it: the record is found again by it (publish.ts, tieStatements).
 */
export async function freeEntitySlug(db: AdminDb, type: EntityType, section: string, title: string, fallback: string): Promise<string> {
	const stored = (slug: string) => (type === "post" ? slugify(slug, Number.MAX_SAFE_INTEGER) : slugFor(slug, title));
	const base = slugify(plainText(title)) || fallback;
	// freeSlug() shortens the longest names to make room for the number, so those are looked for by a shorter beginning.
	const start = base.slice(0, 75);
	const where = `deleted_at IS NULL AND substr(slug, 1, ${start.length}) = ?`;
	const { results } = await (type === "post" ? db.prepare(`SELECT slug FROM post WHERE section = ? AND ${where}`).bind(section, start) : db.prepare(`SELECT slug FROM calendar_event WHERE ${where}`).bind(start)).all();
	const used = new Set(results.map((row) => text(row.slug)));
	return stored(await freeSlug(base, async (slug) => used.has(stored(slug)) || (type === "post" && reservedSlugMessage(section, stored(slug)) !== null)));
}

// ------------------------------------------------------------------ pictures

export type MediaRow = { url: string; thumbUrl: string; deleted: boolean };

export async function mediaRows(db: AdminDb, ids: Iterable<string>): Promise<Map<string, MediaRow>> {
	const unique = [...new Set(ids)].filter(Boolean);
	const out = new Map<string, MediaRow>();
	for (let start = 0; start < unique.length; start += ID_CHUNK) {
		const chunk = unique.slice(start, start + ID_CHUNK);
		const { results } = await db.prepare(`SELECT id, r2_key, url, mime, deleted_at FROM media WHERE id IN (${chunk.map(() => "?").join(", ")})`).bind(...chunk).all();
		for (const row of results) {
			const url = mediaPath(text(row.r2_key) || null, text(row.url) || null);
			out.set(text(row.id), { url, thumbUrl: url && text(row.mime).startsWith("image/") ? imageAt(url, IMAGE_WIDTH.small) : url, deleted: !!text(row.deleted_at) });
		}
	}
	return out;
}

const elements = (nodes: HtmlNode[]): Extract<HtmlNode, { type: "element" }>[] => nodes.flatMap((node) => (node.type === "element" ? [node, ...elements(node.children)] : []));

/** The library pictures a document uses, those its texts hold only by address included. */
export async function mediaIdsOf(doc: EventDoc): Promise<string[]> {
	const ids = new Set<string>([...(doc.coverMediaId ? [doc.coverMediaId] : []), ...doc.gallery.map((item) => item.mediaId)]);
	for (const html of [doc.introHtml, doc.newsHtml]) {
		if (!html) continue;
		const tree = parseSafe(html);
		for (const id of mediaIdsIn(tree)) ids.add(id);
		for (const node of elements(tree)) {
			if (node.tag !== "img" || node.attrs["data-media-id"]) continue;
			const id = await mediaIdOfSrc(node.attrs.src ?? "");
			if (id) ids.add(id);
		}
	}
	return [...ids];
}

/**
 * `media_usage` of a holding: the pictures of the draft and those of the published copy, so that neither can be deleted from the library.
 * Several rows a statement: an album may hold 300 pictures.
 */
export async function usageStatements(ctx: AuthContext, instanceId: string, draft: EventDoc | null, published: EventDoc | null): Promise<AdminStmt[]> {
	const rows: [string, string][] = [];
	for (const [field, doc] of [["draft", draft], ["published", published]] as const) if (doc) for (const id of await mediaIdsOf(doc)) rows.push([id, field]);
	const known = await mediaRows(ctx.db, rows.map(([id]) => id));
	const uses = rows.filter(([id]) => known.has(id));
	const out: AdminStmt[] = [ctx.db.prepare("DELETE FROM media_usage WHERE entity_type = 'event_instance' AND entity_id = ?").bind(instanceId)];
	for (let start = 0; start < uses.length; start += USAGE_ROWS) {
		const chunk = uses.slice(start, start + USAGE_ROWS);
		out.push(ctx.db.prepare(`INSERT OR IGNORE INTO media_usage (media_id, entity_type, entity_id, field) VALUES ${chunk.map(() => "(?, ?, ?, ?)").join(", ")}`).bind(...chunk.flatMap(([id, field]) => [id, "event_instance", instanceId, field])));
	}
	return out;
}

/** A text of the editor as the site may show it (the same cleaning as a post's body); "" when nothing is left to see. */
export async function cleanHtml(db: AdminDb, html: string): Promise<string> {
	if (!html.trim()) return "";
	const first = parseSafe(html, { strictMedia: true });
	const ids = mediaIdsIn(first);
	const mediaSrc = new Map([...(ids.length ? await mediaRows(db, ids) : [])].map(([id, row]) => [id, row.url]));
	const tree = mediaSrc.size ? parseSafe(html, { mediaSrc, strictMedia: true }) : first;
	const shows = textOf(tree) !== "" || elements(tree).some((node) => ["img", "audio", "iframe"].includes(node.tag));
	return shows ? serialize(tree).trim() : "";
}

// ------------------------------------------------------------------ the records tied to a holding

export type EntityType = "calendar_event" | "post";
export type Role = "event" | "news" | "talk" | "linked";
/** A calendar event or post, as much of it as publishing needs. */
export type Entity = { type: EntityType; id: string; title: string; slug: string; section: string; status: string; version: number; createdBy: string; date: string; deleted: boolean; /** The public can open it now. */ onSite: boolean; /** Of a post: the fields of its category. */ extra: Record<string, unknown> };
/**
 * What the holding last wrote to a record it made: the values of the fields (so that only what changed on the holding is written again), and
 * where it left the record. It is stored in the same batch as the write it speaks of (withStatements), so the two never disagree.
 */
export type Synced = Record<string, unknown> & { status?: "published" | "hidden"; /** With "hidden": the record's version once hidden. */ hiddenVersion?: number };
export type Link = { role: Role; talkKey: string; managed: boolean; synced: Synced; position: number; type: EntityType; id: string; /** Null once the record was removed for good. */ entity: Entity | null };

/** On the site, or about to be by itself. */
export const isLive = (entity: Pick<Entity, "status" | "deleted">) => !entity.deleted && (entity.status === "published" || entity.status === "scheduled");

/**
 * What a publish does with the status of a record the holding made. "live": it is on the site. "show": the holding never showed it, or hid
 * it itself. "kept": the holding had shown it and it is off now, so a person took it off, and it stays off.
 */
export const placeOf = (entity: Entity, synced: Synced): "live" | "show" | "kept" => (entity.onSite ? "live" : synced.status === "published" ? "kept" : "show");

/** The holding hid it and it was written to since: by somebody else, as the holding's own writes are counted (publish.ts). */
export const editedWhileHidden = (entity: Entity, synced: Synced) => synced.status === "hidden" && !entity.onSite && entity.version !== synced.hiddenVersion;

/**
 * What taking off (or leaving out) has to hide. A post that is off by a person's hand and has a time to come back is that person's: hiding it
 * would lose the time, so it is left as it is.
 */
export const mustHide = (entity: Entity, synced: Synced) => isLive(entity) && placeOf(entity, synced) !== "kept";

const entityOf = (type: EntityType, row: Row, now: string): Entity => ({
	type,
	id: text(row.id),
	title: text(row.title),
	slug: text(row.slug),
	section: text(row.section),
	status: text(row.status),
	version: num(row.version) || 1,
	createdBy: text(row.created_by),
	date: text(row.date),
	deleted: !!text(row.deleted_at),
	// A scheduled post whose time has come is on the site while its row still says "scheduled" (content/service.ts, effectiveStatus).
	onSite: !text(row.deleted_at) && (row.status === "published" || (row.status === "scheduled" && !!text(row.publish_at) && text(row.publish_at) <= now)),
	extra: json<Record<string, unknown>>(row.extra, {}),
});

const ENTITY_SQL: Record<EntityType, string> = {
	calendar_event: "SELECT id, title, slug, '' AS section, status, version, NULL AS publish_at, NULL AS extra, created_by, start_date AS date, deleted_at FROM calendar_event",
	post: "SELECT id, title, slug, section, status, version, publish_at, extra, created_by, published_date AS date, deleted_at FROM post",
};

export async function entitiesOf(ctx: AuthContext, type: EntityType, ids: string[]): Promise<Map<string, Entity>> {
	const out = new Map<string, Entity>();
	for (let start = 0; start < ids.length; start += ID_CHUNK) {
		const chunk = ids.slice(start, start + ID_CHUNK);
		const { results } = await ctx.db.prepare(`${ENTITY_SQL[type]} WHERE id IN (${chunk.map(() => "?").join(", ")})`).bind(...chunk).all();
		for (const row of results) out.set(text(row.id), entityOf(type, row, ctx.now().toISOString()));
	}
	return out;
}

export async function linksOf(ctx: AuthContext, instanceId: string): Promise<Link[]> {
	const { results } = await ctx.db.prepare("SELECT * FROM event_instance_link WHERE instance_id = ? ORDER BY position, role, entity_id").bind(instanceId).all();
	const idsOf = (type: EntityType) => results.filter((row) => row.entity_type === type).map((row) => text(row.entity_id));
	const found = { calendar_event: await entitiesOf(ctx, "calendar_event", idsOf("calendar_event")), post: await entitiesOf(ctx, "post", idsOf("post")) };
	return results.map((row) => {
		const type = text(row.entity_type) as EntityType;
		const id = text(row.entity_id);
		return { role: text(row.role) as Role, talkKey: text(row.talk_key), managed: num(row.managed) === 1, synced: json<Synced>(row.synced, {}), position: num(row.position), type, id, entity: found[type]?.get(id) ?? null };
	});
}

/**
 * The sections whose posts have a page on the public site (V3); a post of another section would be left out there without a word. The posts
 * a holding makes belong to them too.
 */
export const PAGE_SECTIONS = ["dong-chay-hoang-phap", "tri-tue-phat-phap"] as const;

export const adminPathOf = (type: EntityType, id: string) => `/quan-tri/${type === "post" ? "bai-viet" : "lich-tu-hoc"}/${encodeURIComponent(id)}`;

/**
 * Title and date of a record, for this person: what is not on the site is named only to those who may see its module. `known`: of a record
 * the holding made, what the holding wrote to it; the others see it by that name, which they can read in the holding as well.
 */
export function nameOf(by: Authed, entity: Entity, known?: Record<string, unknown>): { title: string; date: string } {
	const seen = entity.onSite || can(by.permissions, entity.type === "post" ? "posts" : "events", "view", { userId: by.user.id, ownerId: entity.createdBy });
	return seen ? { title: entity.title, date: entity.date } : { title: text(known?.title) || "(Mục chưa hiện trên trang)", date: "" };
}

export function targetOf(by: Authed, target: Role, action: Target["action"], entity: Entity, known?: Record<string, unknown>): Target {
	const event = entity.type === "calendar_event";
	return {
		target,
		label: event ? "Lịch tu học" : (SECTIONS.find((section) => section.slug === entity.section)?.name ?? "Bài viết"),
		title: nameOf(by, entity, known).title,
		action,
		adminPath: adminPathOf(entity.type, entity.id),
		publicPath: !entity.onSite ? null : event ? `/lich-tu-hoc/${entity.slug}` : publicPathOf(KINDS.posts, entity.section, entity.slug),
	};
}
