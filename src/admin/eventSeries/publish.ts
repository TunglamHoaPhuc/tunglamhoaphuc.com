// Publishing a holding and taking it off (RV-33). The calendar event and the posts are made and changed by the services of their own
// modules, each in its own batch, so a publish is many batches: the plan is checked before the first of them, `publishing_at` keeps a
// second person out, every record is tied to the holding by the write that makes it, and the holding itself turns public in the last batch.
// A publish that stops midway says what is done; pressing again carries on from there and makes nothing twice.
import type { AuthContext, Authed } from "../auth/service";
import { randomToken } from "../auth/tokens";
import { num, text, type AdminDb, type AdminStmt } from "../db";
import { ApiError } from "../http/errors";
import { saveGallery } from "../content/gallery";
import { KINDS } from "../content/kinds";
import { changeStatus, createItem, updateItem } from "../content/service";
import { createEvent, updateEvent, type EventModel } from "../special/events";
import { audit, stamp } from "../special/common";
import { revisionStatement } from "../revision";
import { conflict, editedWhileHidden, entitiesOf, freeEntitySlug, isLive, mustHide, nextVersion, PAGE_SECTIONS, placeOf, targetOf, usageStatements, writeError, type Entity, type Link, type Synced } from "./common";
import { checkCurrent, draftOf, findInstance, getInstance, lockEdge, publishing } from "./instances";
import { planHide, planPublish, type Attached, type Fields, type Job, type Plan, type Want } from "./plan";
import type { PublishResult, Target } from "./types";

const NO_SLUG = "Địa chỉ của kỳ vừa bị kỳ khác dùng.";
const SECTION = { news: PAGE_SECTIONS[0], talk: PAGE_SECTIONS[1] } as const;

// ------------------------------------------------------------------ the lock

/** Holds the holding for one publish. It is renewed as the work goes on; whoever finds it lost stops at once. */
class Lock {
	private constructor(
		private readonly ctx: AuthContext,
		private readonly id: string,
		private token: string,
		/** The token of a renewal under way: which of the two is stored is not known until it answered. */
		private next = token,
	) {}

	static async take(ctx: AuthContext, id: string, version: number, button: string): Promise<Lock> {
		const lock = new Lock(ctx, id, stamp(ctx));
		const { meta } = await ctx.db
			.prepare("UPDATE event_instance SET publishing_at = ? WHERE id = ? AND version = ? AND deleted_at IS NULL AND (publishing_at IS NULL OR publishing_at <= ?)")
			.bind(lock.token, id, version, lockEdge(ctx))
			.run()
			.catch(async (error) => {
				// It may have landed although its answer did not come back.
				await lock.release();
				throw stopped(error, [], button);
			});
		if (meta.changes === 1) return lock;
		checkCurrent(ctx, await findInstance(ctx, id), version);
		throw publishing();
	}

	async renew(): Promise<void> {
		this.next = stamp(this.ctx);
		const { meta } = await this.ctx.db.prepare("UPDATE event_instance SET publishing_at = ? WHERE id = ? AND publishing_at = ?").bind(this.next, this.id, this.token).run();
		if (meta.changes !== 1) throw publishing();
		this.token = this.next;
	}

	/** For the last batch: `SET … publishing_at = NULL` only while it is still this publish that holds it. */
	get held(): { sql: string; value: string } {
		return { sql: "publishing_at = ?", value: this.token };
	}

	async release(): Promise<void> {
		await this.ctx.db
			.prepare("UPDATE event_instance SET publishing_at = NULL WHERE id = ? AND publishing_at IN (?, ?)")
			.bind(this.id, this.token, this.next)
			.run()
			.catch((error) => console.error("event series: the publish lock was not released (it ends by itself in two minutes)", error));
	}
}

/** `ctx` whose `wrote()` tells whether a write batch went through: a record may be half done when its job fails, and is in no list then. */
function watched(ctx: AuthContext): { ctx: AuthContext; wrote: () => boolean } {
	let wrote = false;
	const db: AdminDb = {
		prepare: (sql) => ctx.db.prepare(sql),
		batch: async (statements) => {
			const result = await ctx.db.batch(statements);
			wrote = true;
			return result;
		},
	};
	return { ctx: { ...ctx, db }, wrote: () => wrote };
}

/**
 * The error of a publish that stopped midway: what went wrong, what is done, and that pressing again carries on. Once something was written
 * a 400, 403 or 404 goes out as 409 (its code and words stay): "refused, nothing happened" would be wrong, and the site has to be refreshed
 * (partial.ts).
 */
function stopped(error: unknown, done: Target[], button: string, wrote = false): ApiError {
	const known = error instanceof ApiError;
	if (!known) console.error("event series: publishing stopped", error);
	const finished = done.length ? ` Đã xong: ${done.map((item) => `${item.label} (${item.title})`).join(", ")}.` : "";
	const message = `${known ? error.message : `${button} bị gián đoạn vì lỗi máy chủ.`}${finished} Bấm lại nút ${button} để làm tiếp phần còn lại, không sinh trùng.`;
	return new ApiError(known ? (wrote && error.status < 500 ? 409 : error.status) : 500, known ? error.code : "publish_failed", message, undefined, undefined, { targets: done });
}

// ------------------------------------------------------------------ the records it makes

/**
 * The context for one call of another module's service, whose write batch also carries `extra`: the record and what the holding knows of it
 * change together or not at all, so a publish that dies between two writes leaves nothing to guess. `written` tells whether there was a batch
 * (a save that changes nothing sends none).
 */
function withStatements(ctx: AuthContext, extra: AdminStmt[]): { ctx: AuthContext; written: () => boolean } {
	let sent = false;
	const db: AdminDb = {
		prepare: (sql) => ctx.db.prepare(sql),
		batch: (statements) => {
			sent = true;
			return ctx.db.batch([...statements, ...extra]);
		},
	};
	return { ctx: { ...ctx, db }, written: () => sent };
}

const syncedStatement = (ctx: AuthContext, link: Pick<Link, "type" | "id">, synced: Synced) =>
	ctx.db.prepare("UPDATE event_instance_link SET synced = ? WHERE entity_type = ? AND entity_id = ?").bind(JSON.stringify(synced), link.type, link.id);

/** Ties the record that the batch before it makes to the holding, by the address it was given (one live record an address). */
function tieStatements(ctx: AuthContext, by: Authed, instanceId: string, want: Want, slug: string, synced: Synced): AdminStmt[] {
	const made = want.type === "post" ? "SELECT id FROM post WHERE section = ? AND slug = ? AND deleted_at IS NULL" : "SELECT id FROM calendar_event WHERE slug = ? AND deleted_at IS NULL";
	const at = want.type === "post" ? [SECTION[want.role as "news" | "talk"], slug] : [slug];
	return [
		// A link left by a record that was removed for good makes room.
		ctx.db.prepare("DELETE FROM event_instance_link WHERE instance_id = ? AND role = ? AND talk_key = ? AND managed = 1").bind(instanceId, want.role, want.talkKey),
		ctx.db
			.prepare(`INSERT INTO event_instance_link (entity_id, instance_id, entity_type, role, talk_key, managed, synced, position) VALUES ((${made}), ?, ?, ?, ?, 1, ?, ?)`)
			.bind(...at, instanceId, want.type, want.role, want.talkKey, JSON.stringify(synced), want.position),
		audit(ctx, by, { action: "event_instance.link", entityType: "event_instance", entityId: instanceId, after: { role: want.role, entityType: want.type, slug } }),
	];
}

const blankEvent: Omit<EventModel, "title" | "startDate" | "endDate" | "slug"> = {
	subtitle: "", categoryId: null, times: [], location: "", description: "", notes: "", imageMediaId: null, imagePosition: "center 50%", video: null, linkedPostId: null, registrationStatus: "closed", status: "published", lunarManual: false, lunar: null,
};

/** A new record, tied to the holding by the write that makes it. The event is shown at once; a post is a draft until its album is in. */
async function makeRecord(ctx: AuthContext, by: Authed, instanceId: string, want: Want, endDate: string): Promise<Pick<Link, "type" | "id" | "synced">> {
	const synced: Synced = { ...want.fields, endDate };
	const title = String(want.fields.title);
	if (want.type === "post") {
		const section = SECTION[want.role as "news" | "talk"];
		const slug = await freeEntitySlug(ctx.db, "post", section, title, "khoa-tu");
		const { id } = await createItem(withStatements(ctx, tieStatements(ctx, by, instanceId, want, slug, synced)).ctx, by, KINDS.posts, { ...want.fields, section, slug }, { summary: "Tạo từ kỳ khóa tu" });
		return { type: "post", id, synced };
	}
	const slug = await freeEntitySlug(ctx.db, "calendar_event", "", title, "khoa-tu");
	synced.status = "published";
	const fields = want.fields as Pick<EventModel, "title" | "startDate" | "endDate">;
	const { id } = await createEvent(withStatements(ctx, tieStatements(ctx, by, instanceId, want, slug, synced)).ctx, by, { ...blankEvent, ...fields, slug });
	return { type: "calendar_event", id, synced };
}

async function fresh(ctx: AuthContext, { type, id }: Pick<Link, "type" | "id">): Promise<Entity> {
	const entity = (await entitiesOf(ctx, type, [id])).get(id);
	if (!entity || entity.deleted) throw conflict();
	return entity;
}

/**
 * What an event points at and that is gone since (a picture, a post, a type): the event form refuses to save such an event, so the holding
 * could neither change nor hide it. Those fields, and only those, are emptied by the same write.
 */
async function lostOf(ctx: AuthContext, id: string): Promise<Partial<EventModel>> {
	const row = await ctx.db
		.prepare(
			`SELECT e.image_media_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM media m WHERE m.id = e.image_media_id AND m.deleted_at IS NULL) AS picture,
				e.linked_post_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM post p WHERE p.id = e.linked_post_id AND p.deleted_at IS NULL) AS linked,
				e.category_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM category c WHERE c.id = e.category_id AND c.kind = 'event' AND c.deleted_at IS NULL) AS type
			 FROM calendar_event e WHERE e.id = ?`,
		)
		.bind(id)
		.first();
	return { ...(num(row?.picture) ? { imageMediaId: null } : {}), ...(num(row?.linked) ? { linkedPostId: null } : {}), ...(num(row?.type) ? { categoryId: null } : {}) };
}

/** `synced` without the fields that were emptied: they are written again as soon as the holding has a value for them. */
const without = (synced: Synced, lost: object): Synced => Object.fromEntries(Object.entries(synced).filter(([key]) => !(key in lost)));

/**
 * Writes the changed fields (and the album) over the record as it is now, and shows it unless a person took it off (placeOf). Every write
 * takes what the holding knows of the record with it.
 */
async function bringUpToDate(ctx: AuthContext, by: Authed, want: Want, endDate: string, link: Pick<Link, "type" | "id" | "synced">, changed: Fields, gallery: boolean): Promise<Pick<Target, "action" | "editedElsewhere">> {
	const entity = await fresh(ctx, link);
	const place = placeOf(entity, link.synced);
	const edited = editedWhileHidden(entity, link.synced);
	const fieldsChanged = Object.keys(changed).length > 0;
	const { hiddenVersion, ...known } = link.synced;
	let synced: Synced = { ...known, ...(fieldsChanged ? want.fields : {}), endDate, ...(place === "live" ? { status: "published" } : {}) };
	// While the record is still hidden the holding's own writes move the version it was hidden at, so they are not taken for somebody else's.
	const at = (version: number): Synced => (synced.status !== "hidden" ? synced : { ...synced, hiddenVersion: edited ? hiddenVersion : version });
	let version = entity.version;
	let wrote = false;
	const write = async (next: Synced, work: (inner: AuthContext) => Promise<{ version: number }>) => {
		synced = next;
		const call = withStatements(ctx, [syncedStatement(ctx, link, at(version + 1))]);
		version = (await work(call.ctx)).version;
		if (!call.written()) await ctx.db.batch([syncedStatement(ctx, link, at(version))]);
		wrote = true;
	};
	const shown: Synced = { ...synced, status: "published" };
	if (link.type === "calendar_event") {
		if (fieldsChanged || place === "show") {
			const lost = await lostOf(ctx, link.id);
			const patch = { ...lost, ...changed, ...(place === "show" ? { status: "published" as const } : {}) };
			const emptied = Object.fromEntries(Object.entries(lost).filter(([key]) => !(key in changed)));
			await write(without(place === "show" ? shown : synced, emptied), (inner) => updateEvent(inner, by, link.id, version, patch));
		}
	} else {
		if (fieldsChanged) {
			const { extra, ...rest } = changed as Fields & { extra?: Fields };
			await write(synced, (inner) => updateItem(inner, by, KINDS.posts, link.id, { ...rest, ...(extra ? { extra: { ...entity.extra, ...extra } } : {}), version }));
		}
		if (gallery) await write({ ...synced, gallery: want.gallery }, (inner) => saveGallery(inner, by, link.id, { version, items: want.gallery }));
		if (place === "show") await write({ ...synced, status: "published" }, (inner) => changeStatus(inner, by, KINDS.posts, link.id, "publish", { version }));
	}
	// Shown by hand since the holding hid it: from now on the holding counts it as shown.
	if (!wrote && place === "live" && link.synced.status !== "published") await ctx.db.batch([syncedStatement(ctx, link, synced)]);
	return { action: place === "kept" ? "kept_hidden" : wrote ? "updated" : "unchanged", ...(edited ? { editedElsewhere: true } : {}) };
}

async function hide(ctx: AuthContext, by: Authed, link: Link & { entity: Entity }): Promise<Target["action"]> {
	// As it was when the rights were checked: should its time come this very moment, taking off again hides it.
	if (!mustHide(link.entity, link.synced)) return "kept_hidden";
	const entity = await fresh(ctx, link);
	if (!isLive(entity)) return "hidden"; // somebody just took it off by hand
	if (!mustHide(entity, link.synced)) return "kept_hidden"; // or gave it a time
	const lost = link.type === "calendar_event" ? await lostOf(ctx, link.id) : {};
	const { ctx: inner } = withStatements(ctx, [syncedStatement(ctx, link, { ...without(link.synced, lost), status: "hidden", hiddenVersion: entity.version + 1 })]);
	if (link.type === "post") await changeStatus(inner, by, KINDS.posts, link.id, "hide", { version: entity.version });
	else await updateEvent(inner, by, link.id, entity.version, { ...lost, status: "hidden" });
	return "hidden";
}

async function run(ctx: AuthContext, by: Authed, instanceId: string, doc: Plan["doc"], job: Job): Promise<Target> {
	if (job.kind === "hide") {
		const action = await hide(ctx, by, job.link);
		return targetOf(by, job.link.role, action, await fresh(ctx, job.link), job.link.synced);
	}
	const { want } = job;
	if (job.kind === "create") {
		const made = await makeRecord(ctx, by, instanceId, want, doc.endDate);
		await bringUpToDate(ctx, by, want, doc.endDate, made, {}, want.gallery.length > 0);
		return targetOf(by, want.role, "created", await fresh(ctx, made), want.fields);
	}
	const { action, ...flag } = await bringUpToDate(ctx, by, want, doc.endDate, job.link, job.changed, job.gallery);
	return { ...targetOf(by, want.role, action, await fresh(ctx, job.link), want.fields), ...flag };
}

/**
 * After the last batch failed: did it land all the same, and only its answer was lost? Then the holding is one version further, in the state
 * that was asked for, unlocked, and carries this write's own stamp.
 */
async function landed(ctx: AuthContext, by: Authed, id: string, version: number, status: string, now: string): Promise<boolean> {
	const row = await ctx.db
		.prepare("SELECT 1 AS yes FROM event_instance WHERE id = ? AND version = ? AND status = ? AND publishing_at IS NULL AND updated_by = ? AND updated_at = ?")
		.bind(id, version + 1, status, by.user.id, now)
		.first()
		.catch(() => null);
	return row !== null;
}

// ------------------------------------------------------------------ publishing

export async function publishInstance(ctx: AuthContext, by: Authed, id: string, version: number): Promise<PublishResult> {
	const row = await findInstance(ctx, id);
	checkCurrent(ctx, row, version);
	await planPublish(ctx, by, row); // refuses before anything is written, the lock included
	const lock = await Lock.take(ctx, id, version, "Xuất bản");
	const done: Target[] = [];
	const work = watched(ctx);
	try {
		// Planned again under the lock: another person's publish may have stopped midway since the first look.
		const plan = await planPublish(ctx, by, row);
		for (const job of plan.jobs) {
			await lock.renew();
			done.push(await run(work.ctx, by, id, plan.doc, job));
		}
		for (const item of plan.attached) done.push(targetOf(by, "linked", "linked", item.entity));
		await lock.renew();
		await goPublic(ctx, by, id, version, plan, lock);
	} catch (error) {
		await lock.release();
		throw stopped(error, done.filter((item) => item.action !== "linked"), "Xuất bản", work.wrote());
	}
	return { instance: await getInstance(ctx, by, id), targets: done };
}

/** The link rows of what is attached, several a statement (30 at most, and a statement takes 100 values). */
function attachStatements(ctx: AuthContext, id: string, attached: Attached[]): AdminStmt[] {
	const rows = attached.map((item, index) => [id, item.type, item.id, 100 + index]);
	const out: AdminStmt[] = [];
	for (let start = 0; start < rows.length; start += 20) {
		const chunk = rows.slice(start, start + 20);
		out.push(ctx.db.prepare(`INSERT INTO event_instance_link (instance_id, entity_type, entity_id, role, managed, position) VALUES ${chunk.map(() => "(?, ?, ?, 'linked', 0, ?)").join(", ")}`).bind(...chunk.flat()));
	}
	return out;
}

/** The last batch: the draft becomes the published copy, and what is attached is tied. */
async function goPublic(ctx: AuthContext, by: Authed, id: string, version: number, plan: Plan, lock: Lock): Promise<void> {
	const { doc, jobs, attached } = plan;
	const now = stamp(ctx);
	const row = await findInstance(ctx, id);
	const { sql, value } = lock.held;
	const moved: AdminStmt[] = jobs.flatMap((job) =>
		job.kind === "update" && job.link.position !== job.want.position ? [ctx.db.prepare("UPDATE event_instance_link SET position = ? WHERE entity_type = ? AND entity_id = ?").bind(job.want.position, job.link.type, job.link.id)] : [],
	);
	try {
		await ctx.db.batch([
			ctx.db
				.prepare(
					`UPDATE event_instance SET ${nextVersion(sql)}, status = 'published', published_json = draft_json, published_at = ?, first_published_at = COALESCE(first_published_at, ?), publishing_at = NULL, updated_by = ?, updated_at = ? WHERE id = ?`,
				)
				.bind(version, value, now, now, by.user.id, now, id),
			ctx.db.prepare("DELETE FROM event_instance_link WHERE instance_id = ? AND managed = 0").bind(id),
			...attachStatements(ctx, id, attached),
			...moved,
			...(await usageStatements(ctx, id, doc, doc)),
			revisionStatement(ctx, by, "event_instance", id, version + 1, { slug: text(row.slug), doc }, "Xuất bản"),
			audit(ctx, by, { action: "event_instance.publish", entityType: "event_instance", entityId: id, before: { status: row.status }, after: { status: "published", title: doc.title, linked: attached.map((item) => `${item.type}:${item.id}`) } }),
		]);
	} catch (error) {
		if (!(await landed(ctx, by, id, version, "published", now))) writeError(error, NO_SLUG);
	}
}

/** Takes the holding off the site and hides what it made; what was attached, or has a time by hand to show at, stays as it is. The preview links given out end with it. */
export async function unpublishInstance(ctx: AuthContext, by: Authed, id: string, version: number): Promise<PublishResult> {
	const row = await findInstance(ctx, id);
	checkCurrent(ctx, row, version);
	const first = await planHide(ctx, by, id);
	// A first publish that stopped midway leaves a draft holding with live records: those can be taken off too.
	if (text(row.status) !== "published" && !first.jobs.some(({ link }) => mustHide(link.entity, link.synced))) throw new ApiError(409, "not_live", "Kỳ này không có gì đang hiện trên trang.");
	const lock = await Lock.take(ctx, id, version, "Gỡ khỏi trang");
	const done: Target[] = [];
	const work = watched(ctx);
	try {
		const { jobs, links } = await planHide(ctx, by, id);
		for (const job of jobs) {
			await lock.renew();
			done.push(await run(work.ctx, by, id, draftOf(row), job));
		}
		for (const link of links) if (!link.managed && link.entity) done.push(targetOf(by, "linked", "linked", link.entity));
		await lock.renew();
		const status = text(row.published_json) ? "hidden" : "draft";
		const now = stamp(ctx);
		const { sql, value } = lock.held;
		await ctx.db
			.batch([
				ctx.db.prepare(`UPDATE event_instance SET ${nextVersion(sql)}, status = ?, publishing_at = NULL, preview_nonce = ?, updated_by = ?, updated_at = ? WHERE id = ?`).bind(version, value, status, randomToken(16), by.user.id, now, id),
				revisionStatement(ctx, by, "event_instance", id, version + 1, { slug: text(row.slug), doc: draftOf(row) }, "Gỡ khỏi trang"),
				audit(ctx, by, { action: "event_instance.unpublish", entityType: "event_instance", entityId: id, before: { status: row.status }, after: { status } }),
			])
			.catch(async (error) => {
				if (!(await landed(ctx, by, id, version, status, now))) writeError(error, NO_SLUG);
			});
	} catch (error) {
		await lock.release();
		throw stopped(error, done.filter((item) => item.action !== "linked"), "Gỡ khỏi trang", work.wrote());
	}
	return { instance: await getInstance(ctx, by, id), targets: done };
}
