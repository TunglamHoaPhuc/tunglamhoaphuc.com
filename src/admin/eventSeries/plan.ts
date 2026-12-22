// What a publish has to do (RV-33), worked out without writing anything: which records are made, brought up to date or hidden, and every
// check that can refuse it (the document, the pictures, the categories, what is attached, the rights over each record).
import type { AuthContext, Authed } from "../auth/service";
import { text, type Row } from "../db";
import { ApiError } from "../http/errors";
import type { GalleryEntry } from "../content/gallery";
import { parseExtra } from "../content/extra";
import { plainText } from "../content/html";
import { vietnamToday } from "../content/service";
import { can } from "../rbac/check";
import { json } from "../special/common";
import { MODULES, type Action } from "../rbac/catalog";
import type { EventDoc } from "../../libs/eventSeries/document";
import { entitiesOf, isLive, linksOf, mediaRows, mustHide, nameOf, PAGE_SECTIONS, placeOf, type Entity, type EntityType, type Link, type Role } from "./common";
import { checkDoc, entityTypeOf } from "./instances";
import { eventFields, hasNews, newsFields, talkFields } from "./compose";

export type Made = Exclude<Role, "linked">;
export type Fields = Record<string, unknown>;
/** A record the document asks for. */
export type Want = { role: Made; talkKey: string; position: number; type: EntityType; fields: Fields; gallery: GalleryEntry[] };
/** `changed`: the fields to write (of `extra`, only the keys that changed; undefined takes a key away). */
export type Job = { kind: "create"; want: Want } | { kind: "update"; want: Want; link: Link & { entity: Entity }; changed: Fields; gallery: boolean } | { kind: "hide"; link: Link & { entity: Entity } };
export type Attached = { type: EntityType; id: string; entity: Entity };
export type Plan = { doc: EventDoc; jobs: Job[]; attached: Attached[] };

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const PLACES: Record<Made, string> = { event: "Sự kiện trong lịch", news: "Bài Dòng Chảy", talk: "Bài Pháp Âm" };

const PHAP_AM = "SELECT id FROM category WHERE kind = 'post' AND section = 'tri-tue-phat-phap' AND slug = 'phap-am' AND deleted_at IS NULL ORDER BY position LIMIT 1";

async function wantsOf(ctx: AuthContext, doc: EventDoc): Promise<Want[]> {
	const today = vietnamToday(ctx.now());
	const wants: Want[] = [];
	if (!doc.linked.some((item) => item.type === "event")) wants.push({ role: "event", talkKey: "", position: 0, type: "calendar_event", fields: eventFields(doc), gallery: [] });
	if (hasNews(doc)) wants.push({ role: "news", talkKey: "", position: 1, type: "post", fields: newsFields(doc, today), gallery: doc.gallery });
	if (doc.talks.some((talk) => talk.audioUrl)) {
		const category = text((await ctx.db.prepare(PHAP_AM).first())?.id);
		if (!category) throw new ApiError(409, "no_category", "Chuyên trang Trí Tuệ Phật Pháp chưa có chuyên mục Pháp Âm nên chưa đăng được pháp thoại.");
		doc.talks.forEach((talk, index) => {
			if (talk.audioUrl) wants.push({ role: "talk", talkKey: talk.key, position: 10 + index, type: "post", fields: talkFields(doc, talk, category, today), gallery: [] });
		});
	}
	return wants;
}

/** What the document names must be there: pictures, categories, sounds the posts accept. All mistakes at once, by field. */
async function checkNames(ctx: AuthContext, doc: EventDoc): Promise<void> {
	const fields: Record<string, string> = {};
	const media = await mediaRows(ctx.db, [...(doc.coverMediaId ? [doc.coverMediaId] : []), ...doc.gallery.map((item) => item.mediaId)]);
	const gone = (id: string) => media.get(id)?.deleted !== false;
	if (doc.coverMediaId && gone(doc.coverMediaId)) fields["doc.coverMediaId"] = "Ảnh bìa không còn trong thư viện. Hãy chọn ảnh khác.";
	doc.gallery.forEach((item, index) => {
		if (gone(item.mediaId)) fields[`doc.gallery.${index}`] = "Ảnh này không còn trong thư viện.";
	});
	// The posts keep a title without its tags (content/service.ts), so one that is nothing but a tag would be refused there, halfway through.
	const NO_TITLE = "Tên này chỉ gồm thẻ HTML nên không còn chữ nào để hiện. Hãy nhập lại.";
	if (!plainText(doc.title)) fields["doc.title"] = NO_TITLE;
	if (doc.newsTitle && !plainText(doc.newsTitle)) fields["doc.newsTitle"] = NO_TITLE;
	doc.talks.forEach((talk, index) => {
		if (talk.title && !plainText(talk.title)) fields[`doc.talks.${index}.title`] = NO_TITLE;
	});
	const category = async (id: string) => ctx.db.prepare("SELECT kind, section FROM category WHERE id = ? AND deleted_at IS NULL").bind(id).first();
	if (doc.eventCategoryId && text((await category(doc.eventCategoryId))?.kind) !== "event") fields["doc.eventCategoryId"] = "Loại sự kiện không còn trong danh sách.";
	if (doc.newsCategoryId) {
		const row = await category(doc.newsCategoryId);
		if (text(row?.kind) !== "post" || text(row?.section) !== "dong-chay-hoang-phap") fields["doc.newsCategoryId"] = "Chọn một chuyên mục của Dòng Chảy Hoằng Pháp.";
	}
	doc.talks.forEach((talk, index) => {
		if (!talk.audioUrl) return;
		const extra = parseExtra("phap-am", { audioUrl: talk.audioUrl, duration: talk.duration });
		if (!extra.ok) for (const [key, message] of Object.entries(extra.fields)) fields[`doc.talks.${index}.${key.replace("extra.", "")}`] = message;
	});
	if (Object.keys(fields).length) throw new ApiError(400, "invalid_input", "Có mục trong kỳ không còn dùng được. Hãy sửa rồi lưu nháp trước khi xuất bản.", fields);
}

async function attachedOf(ctx: AuthContext, by: Authed, instanceId: string, doc: EventDoc): Promise<Attached[]> {
	const out: Attached[] = [];
	const [gone, taken]: Record<string, string>[] = [{}, {}];
	if (!doc.linked.length) return out;
	const idsOf = (type: "event" | "post") => doc.linked.filter((item) => item.type === type).map((item) => item.id);
	const found = { event: await entitiesOf(ctx, "calendar_event", idsOf("event")), post: await entitiesOf(ctx, "post", idsOf("post")) };
	// One query for all of them (the document allows 30): a Worker may ask D1 1,000 times for one request.
	const { results: owners } = await ctx.db
		.prepare(`SELECT l.entity_type, l.entity_id, l.instance_id, l.managed, i.title, i.created_by FROM event_instance_link l JOIN event_instance i ON i.id = l.instance_id WHERE l.entity_id IN (${doc.linked.map(() => "?").join(", ")})`)
		.bind(...doc.linked.map((item) => item.id))
		.all();
	for (const [index, item] of doc.linked.entries()) {
		const type = entityTypeOf(item.type);
		const entity = found[item.type].get(item.id);
		if (!entity || entity.deleted) {
			gone[`doc.linked.${index}`] = "Mục gắn sẵn này không còn. Hãy bỏ ra khỏi kỳ.";
			continue;
		}
		if (item.type === "post" && !(PAGE_SECTIONS as readonly string[]).includes(entity.section)) {
			gone[`doc.linked.${index}`] = "Trang của kỳ chỉ hiện được bài của Dòng Chảy Hoằng Pháp và Trí Tuệ Phật Pháp. Bài này thuộc chuyên trang khác, hãy bỏ ra khỏi kỳ.";
			continue;
		}
		if (!entity.onSite) {
			gone[`doc.linked.${index}`] = "Mục gắn sẵn này chưa hiện trên trang. Hãy xuất bản mục đó trước, hoặc bỏ ra khỏi kỳ.";
			continue;
		}
		const link = owners.find((row) => row.entity_type === type && row.entity_id === item.id);
		if (link && text(link.instance_id) !== instanceId) {
			const named = can(by.permissions, "eventSeries", "view", { userId: by.user.id, ownerId: text(link.created_by) });
			taken[`doc.linked.${index}`] = named ? `Mục này đã thuộc kỳ "${text(link.title)}".` : "Mục này đã thuộc kỳ khác.";
		} else if (link && link.managed === 1) taken[`doc.linked.${index}`] = "Mục này do chính kỳ này sinh ra, không cần gắn.";
		else out.push({ type, id: item.id, entity });
	}
	if (Object.keys(gone).length) throw new ApiError(400, "invalid_input", "Có mục gắn sẵn không dùng được.", gone);
	if (Object.keys(taken).length) throw new ApiError(409, "link_taken", "Có mục gắn sẵn đã thuộc một kỳ.", taken);
	return out;
}

/** The fields that differ from what the holding last wrote: an editor's own changes to the other fields stay. */
function changedOf(doc: EventDoc, want: Want, link: Link & { entity: Entity }): Fields {
	const changed: Fields = Object.fromEntries(Object.entries(want.fields).filter(([key, value]) => !(key in link.synced) || !same(value, link.synced[key])));
	if (changed.extra) {
		const [now, was] = [changed.extra, link.synced.extra ?? {}] as Fields[];
		const extra: Fields = Object.fromEntries([...new Set([...Object.keys(was), ...Object.keys(now)])].filter((key) => !same(now[key], was[key])).map((key) => [key, now[key]]));
		// The site plays the library's sound before the address, so a new address on the holding takes away a sound picked by hand.
		changed.extra = "audioUrl" in extra ? { ...extra, audioMediaId: undefined } : extra;
	}
	// The date moves by itself while the last day is still to come: when only that happened, a date set by hand is left alone.
	if ("publishedDate" in changed && link.synced.endDate === doc.endDate && link.entity.date !== link.synced.publishedDate) delete changed.publishedDate;
	return changed;
}

export async function planPublish(ctx: AuthContext, by: Authed, row: Row): Promise<Plan> {
	const id = text(row.id);
	if (text(row.series_deleted_at)) throw new ApiError(409, "series_deleted", "Dòng sự kiện của kỳ này đang ở thùng rác.");
	if (text(row.series_status) !== "published") throw new ApiError(409, "series_draft", "Dòng sự kiện đang ở trạng thái nháp nên trang của kỳ chưa mở được. Hãy cho dòng sự kiện hiện trên trang rồi xuất bản.");
	// The stored text itself, not draftOf(): an unreadable draft must stop here instead of going out as an empty holding.
	const doc = checkDoc(json<unknown>(row.draft_json, null));
	await checkNames(ctx, doc);
	const attached = await attachedOf(ctx, by, id, doc);
	const managed = (await linksOf(ctx, id)).filter((link) => link.managed);
	const jobs: Job[] = [];
	const wanted = new Set<Link>();
	for (const want of await wantsOf(ctx, doc)) {
		const link = managed.find((item) => item.role === want.role && item.talkKey === want.talkKey);
		if (link) wanted.add(link);
		if (!link?.entity) {
			jobs.push({ kind: "create", want });
			continue;
		}
		if (link.entity.deleted) {
			throw new ApiError(409, "managed_trashed", `${PLACES[want.role]} "${nameOf(by, link.entity, link.synced).title}" của kỳ này đang ở Thùng rác. Hãy khôi phục ở Thùng rác, hoặc để trống phần đó trong kỳ, rồi xuất bản lại.`);
		}
		const known = link as Link & { entity: Entity };
		jobs.push({ kind: "update", want, link: known, changed: changedOf(doc, want, known), gallery: want.role === "news" && !same(want.gallery, link.synced.gallery ?? []) });
	}
	for (const link of managed) if (!wanted.has(link) && link.entity && isLive(link.entity)) jobs.push({ kind: "hide", link: link as Link & { entity: Entity } });
	const rank = (job: Job) => ["event", "news", "talk"].indexOf(job.kind === "hide" ? job.link.role : job.want.role);
	jobs.sort((a, b) => rank(a) - rank(b));
	checkRights(by, jobs, "xuất bản");
	return { doc, jobs, attached };
}

/** What taking the holding off has to hide, and what is about to show by itself and is left alone (`mustHide`). */
export async function planHide(ctx: AuthContext, by: Authed, instanceId: string): Promise<{ jobs: Extract<Job, { kind: "hide" }>[]; links: Link[] }> {
	const links = await linksOf(ctx, instanceId);
	const jobs = links.flatMap((link) => (link.managed && link.entity && isLive(link.entity) ? [{ kind: "hide" as const, link: link as Link & { entity: Entity } }] : []));
	checkRights(by, jobs, "gỡ");
	return { jobs, links };
}

const VERBS: Record<Action, string> = { view: "xem", create: "tạo", update: "sửa", delete: "xóa", publish: "xuất bản" };

/** Every right the jobs take, asked before the first write; the refusal names all that are missing. */
function checkRights(by: Authed, jobs: Job[], doing: string): void {
	const missing = new Set<string>();
	const need = (module: "events" | "posts" | "postGallery", action: Action, owner: string) => {
		if (!can(by.permissions, module, action, { userId: by.user.id, ownerId: owner })) missing.add(`${VERBS[action]} ở mục ${MODULES[module]}`);
	};
	for (const job of jobs) {
		if (job.kind === "hide" && !mustHide(job.link.entity, job.link.synced)) continue;
		const module = (job.kind === "create" ? job.want.type : job.link.type) === "calendar_event" ? "events" : "posts";
		const place = job.kind === "update" ? placeOf(job.link.entity, job.link.synced) : "show";
		const writes = job.kind !== "update" || job.gallery || Object.keys(job.changed).length > 0;
		if (!writes && place !== "show") continue;
		const owner = job.kind === "create" ? by.user.id : job.link.entity.createdBy;
		if (job.kind === "create") need(module, "create", owner);
		if (module === "events" || (job.kind !== "hide" && writes)) need(module, "update", owner);
		if (place !== "kept") need(module, "publish", owner);
		if (job.kind === "create" ? job.want.gallery.length : job.kind === "update" && job.gallery) need("postGallery", "update", owner);
	}
	if (missing.size) throw new ApiError(403, "forbidden", `Để ${doing} kỳ này, bạn còn thiếu quyền: ${[...missing].join("; ")}.`);
}
