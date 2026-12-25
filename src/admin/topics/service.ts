// Chủ đề (RV-30): the shared list of topics that posts, statues and books are tagged with. Every write is one batch: the change, a revision
// (its unique version is what turns two editors saving at once into a 409) and the audit entry. What a topic holds is in `topic_item`: the
// tags of a record are chosen in that record's own form; here the items are only put in order, and a merge moves them.
import { auditStatement } from "../audit/log";
import type { AuthContext, Authed } from "../auth/service";
import { num, text, type AdminDb, type AdminStmt, type Row } from "../db";
import { newId } from "../ids";
import { ApiError, notFound } from "../http/errors";
import { revisionStatement } from "../revision";
import { slugify } from "../slug";
import { audit, conflictOf, diffOf, invalid, json, slugFor, staleVersion, stamp, taken } from "../special/common";
import { registerTrashable, trashStatement } from "../trash";
import { PROPOSED_GROUPS } from "./proposed";

export const TOPIC_STATUSES = ["published", "draft"] as const;
export type TopicStatus = (typeof TOPIC_STATUSES)[number];
/** The site opens a topic's page from this many published things on (v3 has the same number). */
export const MIN_PUBLIC_ITEMS = 3;
export const MAX_KEYWORDS = 40;

export type TopicModel = { title: string; groupName: string; description: string; keywords: string[]; status: TopicStatus };
export type TopicRow = TopicModel & { id: string; slug: string; position: number; itemCount: number; publicCount: number; version: number; updatedAt: string | null };
export type TopicEntry = { type: string; id: string; title: string; href: string | null; live: boolean; position: number };
export type TopicDetail = TopicRow & { items: TopicEntry[] };

/** The sections whose posts have a page on the site (`p` is the post): a post of another section has nowhere to be read. */
const PAGE_SECTION = "p.section IN ('dong-chay-hoang-phap', 'tri-tue-phat-phap')";

const SLUG_TAKEN = "Địa chỉ này đã có chủ đề khác dùng.";

const modelOf = (row: Row): TopicModel => ({
	title: text(row.title),
	groupName: text(row.group_name),
	description: text(row.description),
	keywords: json<unknown[]>(row.keywords, []).filter((word): word is string => typeof word === "string"),
	status: text(row.status) === "published" ? "published" : "draft",
});

// ------------------------------------------------------------------ reading

/** The books of Trí Tuệ Phật Pháp live in a table that comes with a later migration (0012): until it is there, no topic has a book. */
async function bookRows(db: AdminDb, sql: string, ...args: unknown[]): Promise<Row[]> {
	try {
		return (await db.prepare(sql).bind(...args).all()).results;
	} catch (error) {
		if (/no such table: book\b/i.test(error instanceof Error ? error.message : String(error))) return [];
		throw error;
	}
}

/** What carries a topic, with its name and whether the site shows it. A record in the trash is left out; one that is gone for good too. */
async function itemsOf(db: AdminDb, topicId: string, nowIso: string): Promise<TopicEntry[]> {
	const { results } = await db
		.prepare(
			`SELECT i.entity_type, i.entity_id, i.position, p.title, p.published_date AS date, '/' || p.section || '/' || p.slug AS href,
				${PAGE_SECTION} AND (p.status = 'published' OR (p.status = 'scheduled' AND p.publish_at <= ?)) AS live
			 FROM topic_item i JOIN post p ON p.id = i.entity_id AND p.deleted_at IS NULL WHERE i.topic_id = ? AND i.entity_type = 'post'
			 UNION ALL
			 SELECT i.entity_type, i.entity_id, i.position, s.name, '', '/bao-tuong/' || s.slug, s.status = 'published'
			 FROM topic_item i JOIN statue s ON s.id = i.entity_id AND s.deleted_at IS NULL WHERE i.topic_id = ? AND i.entity_type = 'statue'`,
		)
		.bind(nowIso, topicId, topicId)
		.all();
	const books = await bookRows(
		db,
		`SELECT i.entity_type, i.entity_id, i.position, b.title, '' AS date, '/tri-tue-phat-phap/' || b.slug AS href, b.status = 'published' AS live
		 FROM topic_item i JOIN book b ON b.id = i.entity_id AND b.deleted_at IS NULL WHERE i.topic_id = ? AND i.entity_type = 'book'`,
		topicId,
	);
	const items = [...results, ...books].map((row) => ({ type: text(row.entity_type), id: text(row.entity_id), title: text(row.title), href: text(row.href) || null, live: num(row.live) === 1, position: num(row.position), date: text(row.date) }));
	// The order of the site: the ones put in order first, the rest after them, newest first.
	items.sort((a, b) => (a.position || 1e9) - (b.position || 1e9) || b.date.localeCompare(a.date) || a.title.localeCompare(b.title, "vi"));
	return items.map(({ type, id, title, href, live, position }) => ({ type, id, title, href, live, position }));
}

const SELECT = `SELECT t.*,
	(SELECT COUNT(*) FROM topic_item i JOIN post p ON p.id = i.entity_id AND p.deleted_at IS NULL WHERE i.topic_id = t.id AND i.entity_type = 'post')
	+ (SELECT COUNT(*) FROM topic_item i JOIN statue s ON s.id = i.entity_id AND s.deleted_at IS NULL WHERE i.topic_id = t.id AND i.entity_type = 'statue') AS item_count,
	(SELECT COUNT(*) FROM topic_item i JOIN post p ON p.id = i.entity_id AND p.deleted_at IS NULL WHERE i.topic_id = t.id AND i.entity_type = 'post' AND ${PAGE_SECTION} AND (p.status = 'published' OR (p.status = 'scheduled' AND p.publish_at <= ?1)))
	+ (SELECT COUNT(*) FROM topic_item i JOIN statue s ON s.id = i.entity_id AND s.deleted_at IS NULL WHERE i.topic_id = t.id AND i.entity_type = 'statue' AND s.status = 'published') AS public_count
	FROM topic t`;

const rowOf = (row: Row): TopicRow => ({
	...modelOf(row),
	id: text(row.id),
	slug: text(row.slug),
	position: num(row.position),
	itemCount: num(row.item_count),
	publicCount: num(row.public_count),
	version: num(row.version) || 1,
	updatedAt: text(row.updated_at) || null,
});

/** Every topic, group by group (the nine groups of the temple's list first, in its order). */
export async function listTopics(ctx: AuthContext): Promise<{ groups: string[]; topics: TopicRow[] }> {
	const { results } = await ctx.db.prepare(`${SELECT} WHERE t.deleted_at IS NULL ORDER BY t.position, t.title, t.id`).bind(stamp(ctx)).all();
	const books = await bookRows(ctx.db, "SELECT i.topic_id, COUNT(*) AS n, SUM(b.status = 'published') AS live FROM topic_item i JOIN book b ON b.id = i.entity_id AND b.deleted_at IS NULL WHERE i.entity_type = 'book' GROUP BY i.topic_id");
	const booksOf = new Map(books.map((row) => [text(row.topic_id), row]));
	const topics = results.map(rowOf).map((topic) => ({ ...topic, itemCount: topic.itemCount + num(booksOf.get(topic.id)?.n), publicCount: topic.publicCount + num(booksOf.get(topic.id)?.live) }));
	const own = PROPOSED_GROUPS.map((group) => group.name);
	const others = [...new Set(topics.map((topic) => topic.groupName).filter((name) => name && !own.includes(name)))].sort((a, b) => a.localeCompare(b, "vi"));
	return { groups: [...own, ...others], topics };
}

/** For the tag box of the forms: every topic with its words; the box filters by itself. */
export async function topicOptions(ctx: AuthContext): Promise<{ topics: { id: string; title: string; groupName: string; keywords: string[]; status: TopicStatus }[] }> {
	const { groups, topics } = await listTopics(ctx);
	const rank = (name: string) => (groups.indexOf(name) + 1 || groups.length + 1);
	return { topics: topics.sort((a, b) => rank(a.groupName) - rank(b.groupName) || a.position - b.position).map(({ id, title, groupName, keywords, status }) => ({ id, title, groupName, keywords, status })) };
}

async function findRow(ctx: AuthContext, id: string): Promise<Row> {
	const row = await ctx.db.prepare(`${SELECT} WHERE t.id = ?2 AND t.deleted_at IS NULL`).bind(stamp(ctx), id).first();
	if (!row) throw notFound("Chủ đề");
	return row;
}

export async function getTopic(ctx: AuthContext, id: string): Promise<TopicDetail> {
	const row = await findRow(ctx, id);
	const items = await itemsOf(ctx.db, id, stamp(ctx));
	return { ...rowOf(row), itemCount: items.length, publicCount: items.filter((item) => item.live).length, items };
}

// ------------------------------------------------------------------ writing

function checkModel(model: TopicModel): TopicModel {
	const title = model.title.trim().replace(/\s+/g, " ");
	if (!title) throw invalid("title", "Nhập tên chủ đề.");
	if (title.length > 120) throw invalid("title", "Tối đa 120 ký tự.");
	const groupName = model.groupName.trim().replace(/\s+/g, " ");
	if (!groupName) throw invalid("groupName", "Chọn mảng nội dung.");
	const keywords = [...new Set(model.keywords.map((word) => word.trim().replace(/\s+/g, " ")).filter(Boolean))];
	if (keywords.length > MAX_KEYWORDS) throw invalid("keywords", `Tối đa ${MAX_KEYWORDS} từ khóa.`);
	if (keywords.some((word) => word.length > 100)) throw invalid("keywords", "Mỗi từ khóa tối đa 100 ký tự.");
	return { ...model, title, groupName, keywords, description: model.description.trim() };
}

async function lastPosition(ctx: AuthContext, groupName: string): Promise<number> {
	const row = await ctx.db.prepare("SELECT COALESCE(MAX(position), 0) AS n FROM topic WHERE group_name = ? AND deleted_at IS NULL").bind(groupName).first();
	return num(row?.n);
}

const slugTaken = () => new ApiError(409, "slug_taken", SLUG_TAKEN, { slug: SLUG_TAKEN });

export async function createTopic(ctx: AuthContext, by: Authed, input: Partial<TopicModel> & { title: string; groupName: string; slug?: string }): Promise<TopicDetail> {
	const model = checkModel({ title: input.title, groupName: input.groupName, description: input.description ?? "", keywords: input.keywords ?? [], status: input.status ?? "published" });
	const slug = slugFor(input.slug, model.title);
	if (await taken(ctx, "topic", "slug", slug)) throw slugTaken();
	const id = newId("topic", ctx.now().getTime());
	const now = stamp(ctx);
	try {
		await ctx.db.batch([
			ctx.db
				.prepare("INSERT INTO topic (id, slug, title, group_name, description, keywords, position, status, version, created_at, updated_at, created_by, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)")
				.bind(id, slug, model.title, model.groupName, model.description, JSON.stringify(model.keywords), (await lastPosition(ctx, model.groupName)) + 1, model.status, now, now, by.user.id, by.user.id),
			revisionStatement(ctx, by, "topic", id, 1, { id, slug, ...model }, "Tạo chủ đề"),
			audit(ctx, by, { action: "topic.create", entityType: "topic", entityId: id, after: { slug, ...model } }),
		]);
	} catch (error) {
		conflictOf(error, SLUG_TAKEN);
	}
	return getTopic(ctx, id);
}

export async function updateTopic(ctx: AuthContext, by: Authed, id: string, version: number, patch: Partial<TopicModel> & { slug?: string }): Promise<TopicDetail> {
	const row = await findRow(ctx, id);
	staleVersion(row, version);
	const before = modelOf(row);
	const model = checkModel({ ...before, ...Object.fromEntries(Object.entries(patch).filter(([key, value]) => value !== undefined && key !== "slug")) });
	const oldSlug = text(row.slug);
	const slug = patch.slug === undefined ? oldSlug : slugFor(patch.slug, model.title);
	if (slug !== oldSlug && (await taken(ctx, "topic", "slug", slug, id))) throw slugTaken();
	// A topic moved to another group goes to the end of it.
	const position = model.groupName === before.groupName ? num(row.position) : (await lastPosition(ctx, model.groupName)) + 1;
	const next = version + 1;
	const oldAll = { slug: oldSlug, ...before };
	const newAll = { slug, ...model };
	try {
		await ctx.db.batch([
			ctx.db
				.prepare("UPDATE topic SET slug = ?, title = ?, group_name = ?, description = ?, keywords = ?, position = ?, status = ?, version = ?, updated_by = ?, updated_at = ? WHERE id = ? AND version = ? AND deleted_at IS NULL")
				.bind(slug, model.title, model.groupName, model.description, JSON.stringify(model.keywords), position, model.status, next, by.user.id, stamp(ctx), id, version),
			revisionStatement(ctx, by, "topic", id, next, { id, ...newAll }, "Sửa chủ đề"),
			audit(ctx, by, { action: "topic.update", entityType: "topic", entityId: id, before: diffOf(oldAll, newAll, "before"), after: diffOf(oldAll, newAll, "after") }),
		]);
	} catch (error) {
		conflictOf(error, SLUG_TAKEN);
	}
	return getTopic(ctx, id);
}

/** Puts the topics of one group in the order given. The list must be exactly the group as it is now, or somebody else changed it meanwhile. */
export async function reorderTopics(ctx: AuthContext, by: Authed, groupName: string, ids: string[]): Promise<{ groups: string[]; topics: TopicRow[] }> {
	const { results } = await ctx.db.prepare("SELECT id FROM topic WHERE group_name = ? AND deleted_at IS NULL ORDER BY position, title, id").bind(groupName).all();
	const now = results.map((row) => text(row.id));
	if (now.length !== ids.length || new Set(ids).size !== ids.length || ids.some((id) => !now.includes(id))) throw new ApiError(409, "conflict", "Danh sách chủ đề của mảng này vừa thay đổi. Hãy tải lại rồi sắp xếp tiếp.");
	const list = JSON.stringify(ids);
	await ctx.db.batch([
		ctx.db.prepare("UPDATE topic SET position = (SELECT w.key + 1 FROM json_each(?1) w WHERE w.value = topic.id) WHERE group_name = ?2 AND deleted_at IS NULL AND id IN (SELECT value FROM json_each(?1))").bind(list, groupName),
		audit(ctx, by, { action: "topic.reorder", entityType: "topic", entityId: "", before: { groupName, ids: now }, after: { groupName, ids } }),
	]);
	return listTopics(ctx);
}

/** The order of what carries a topic, as its page shows it (the learning path). Nothing is added or taken off here. */
export async function orderItems(ctx: AuthContext, by: Authed, id: string, version: number, items: { type: string; id: string }[]): Promise<TopicDetail> {
	const row = await findRow(ctx, id);
	staleVersion(row, version);
	const before = (await itemsOf(ctx.db, id, stamp(ctx))).map((item) => `${item.type}:${item.id}`);
	const after = items.map((item) => `${item.type}:${item.id}`);
	if (new Set(after).size !== after.length || after.length !== before.length || after.some((key) => !before.includes(key))) throw new ApiError(409, "conflict", "Các mục của chủ đề vừa thay đổi. Hãy tải lại rồi sắp xếp tiếp.");
	const next = version + 1;
	try {
		await ctx.db.batch([
			ctx.db.prepare("UPDATE topic SET version = ?, updated_by = ?, updated_at = ? WHERE id = ? AND version = ?").bind(next, by.user.id, stamp(ctx), id, version),
			ctx.db
				.prepare("UPDATE topic_item SET position = COALESCE((SELECT w.key + 1 FROM json_each(?1) w WHERE w.value = topic_item.entity_type || ':' || topic_item.entity_id), position) WHERE topic_id = ?2")
				.bind(JSON.stringify(after), id),
			revisionStatement(ctx, by, "topic", id, next, { id, slug: text(row.slug), ...modelOf(row), items: after }, "Sắp xếp các mục"),
			audit(ctx, by, { action: "topic.items", entityType: "topic", entityId: id, before: { items: before }, after: { items: after } }),
		]);
	} catch (error) {
		conflictOf(error, SLUG_TAKEN);
	}
	return getTopic(ctx, id);
}

/**
 * Merges a topic into another: everything that carries `id` carries `into` afterwards (once, when it had both), its name and words become words of
 * the one that stays, and it goes to the trash. `merged_into` remembers where it went, for old versions of posts and statues that still name it.
 */
export async function mergeTopic(ctx: AuthContext, by: Authed, id: string, version: number, into: { id: string; version: number }): Promise<TopicDetail> {
	if (id === into.id) throw invalid("intoId", "Chọn một chủ đề khác để gộp vào.");
	const row = await findRow(ctx, id);
	staleVersion(row, version);
	const target = await ctx.db.prepare("SELECT * FROM topic WHERE id = ? AND deleted_at IS NULL").bind(into.id).first();
	if (!target) throw invalid("intoId", "Chủ đề nhận không còn trong danh mục.");
	staleVersion(target, into.version);
	const [from, to] = [modelOf(row), modelOf(target)];
	const seen = new Set([to.title.toLowerCase()]); // “Tịnh Độ” and “tịnh độ” are one keyword
	const keywords = [...to.keywords, from.title, ...from.keywords].filter((word) => !seen.has(word.toLowerCase()) && seen.add(word.toLowerCase())).slice(0, MAX_KEYWORDS);
	const { results: moving } = await ctx.db.prepare("SELECT entity_type, entity_id FROM topic_item WHERE topic_id = ? ORDER BY entity_type, entity_id").bind(id).all();
	const moved = moving.map((item) => `${text(item.entity_type)}:${text(item.entity_id)}`);
	const now = stamp(ctx);
	try {
		await ctx.db.batch([
			// After the ones the target already has in order; what was not put in order stays so.
			ctx.db
				.prepare(
					`INSERT OR IGNORE INTO topic_item (topic_id, entity_type, entity_id, position)
					 SELECT ?1, entity_type, entity_id, CASE WHEN position > 0 THEN position + (SELECT COALESCE(MAX(position), 0) FROM topic_item WHERE topic_id = ?1) ELSE 0 END FROM topic_item WHERE topic_id = ?2`,
				)
				.bind(into.id, id),
			ctx.db.prepare("DELETE FROM topic_item WHERE topic_id = ?").bind(id),
			ctx.db.prepare("UPDATE topic SET merged_into = ? WHERE merged_into = ?").bind(into.id, id),
			ctx.db.prepare("UPDATE topic SET merged_into = ?, version = ?, deleted_at = ?, deleted_by = ?, updated_at = ?, updated_by = ? WHERE id = ? AND version = ?").bind(into.id, version + 1, now, by.user.id, now, by.user.id, id, version),
			ctx.db.prepare("UPDATE topic SET keywords = ?, version = ?, updated_at = ?, updated_by = ? WHERE id = ? AND version = ?").bind(JSON.stringify(keywords), into.version + 1, now, by.user.id, into.id, into.version),
			revisionStatement(ctx, by, "topic", id, version + 1, { id, slug: text(row.slug), ...from, mergedInto: into.id, items: moved }, `Gộp vào “${to.title}”`),
			revisionStatement(ctx, by, "topic", into.id, into.version + 1, { id: into.id, slug: text(target.slug), ...to, keywords }, `Nhận “${from.title}” gộp vào`),
			audit(ctx, by, {
				action: "topic.merge",
				entityType: "topic",
				entityId: id,
				before: { title: from.title, slug: text(row.slug), items: moved },
				after: { mergedInto: into.id, title: to.title },
			}),
		]);
	} catch (error) {
		conflictOf(error, SLUG_TAKEN);
	}
	return getTopic(ctx, into.id);
}

/** To the trash. Its links stay: out of sight while it is there, back when it is restored. */
export async function deleteTopic(ctx: AuthContext, by: Authed, id: string): Promise<void> {
	const row = await findRow(ctx, id);
	await ctx.db.batch([
		ctx.db.prepare("UPDATE topic SET merged_into = NULL WHERE id = ?").bind(id),
		trashStatement(ctx, by, "topic", id),
		audit(ctx, by, { action: "topic.trash", entityType: "topic", entityId: id, before: { title: row.title, slug: row.slug, itemCount: num(row.item_count) } }),
	]);
}

/** The fixed id a tag of the proposed list gets, so loading the list again finds it, whatever its name is by then. */
export const proposedId = (core: string) => `topic-dm-${slugify(core)}`;

/**
 * "Nạp danh mục đề xuất": adds the tags of the temple's list that were never loaded. A tag loaded before is left exactly as it is (renamed, moved,
 * merged or in the trash), and so is a topic somebody made with the same address: nothing is written over.
 */
export async function seedTopics(ctx: AuthContext, by: Authed): Promise<{ added: number; skipped: number; drafts: number }> {
	const now = stamp(ctx);
	const all = PROPOSED_GROUPS.flatMap((group) =>
		group.tags.map((tag, index) => ({ id: proposedId(tag.core), slug: slugify(tag.title), title: tag.title, group: group.name, keywords: tag.keywords, position: index + 1, status: tag.unsure ? "draft" : "published" })),
	);
	const { results } = await ctx.db.prepare("SELECT id, CASE WHEN deleted_at IS NULL THEN slug END AS slug FROM topic").all();
	const known = new Set(results.flatMap((row) => [`id:${text(row.id)}`, `slug:${text(row.slug)}`]));
	const fresh = all.filter((tag) => !known.has(`id:${tag.id}`) && !known.has(`slug:${tag.slug}`));
	const result = { added: fresh.length, skipped: all.length - fresh.length, drafts: fresh.filter((tag) => tag.status === "draft").length };
	if (!fresh.length) return result;
	const statements: AdminStmt[] = [
		// OR IGNORE: two people pressing at once add each tag once.
		ctx.db
			.prepare(
				`INSERT OR IGNORE INTO topic (id, slug, title, group_name, keywords, position, status, version, created_at, updated_at, created_by, updated_by)
				 SELECT json_extract(value, '$.id'), json_extract(value, '$.slug'), json_extract(value, '$.title'), json_extract(value, '$.group'), json_extract(value, '$.keywords'),
					json_extract(value, '$.position'), json_extract(value, '$.status'), 1, ?2, ?2, ?3, ?3 FROM json_each(?1)`,
			)
			.bind(JSON.stringify(fresh), now, by.user.id),
		auditStatement(ctx.db, { action: "topic.seed", entityType: "topic", entityId: "", after: result, userId: by.user.id, userEmail: by.user.email, ip: ctx.ip, userAgent: ctx.userAgent }, ctx.now()),
	];
	await ctx.db.batch(statements);
	return result;
}

registerTrashable({
	type: "topic",
	label: "Chủ đề",
	table: "topic",
	titleSql: "title",
	module: "topics",
	// A topic has no publish right of its own: what it lists is published on its own.
	isLive: () => false,
	hasCreatedBy: true,
	purge: (ctx, _by, id) => [
		ctx.db.prepare("DELETE FROM revision WHERE entity_type = 'topic' AND entity_id = ?").bind(id),
		ctx.db.prepare("DELETE FROM topic_item WHERE topic_id = ?").bind(id),
	],
});
