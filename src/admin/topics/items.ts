// The topics (tags) a post, a statue or a book carries: read, checked and written here, so every form that has the tag box does it the same
// way. A form saves its tags in the same batch as the rest of the record (content/service.ts, special/statues.ts), never on its own.
import { text, type AdminDb, type AdminStmt } from "../db";
import { ApiError } from "../http/errors";

export type TopicEntity = "post" | "statue" | "book";
/** The most tags one record carries. */
export const MAX_TOPICS = 20;

/** The tags of a record that are not in the trash, by id: the same tags always compare equal, whatever order they were ticked in. */
export async function topicIdsOf(db: AdminDb, entity: TopicEntity, id: string): Promise<string[]> {
	const { results } = await db
		.prepare("SELECT t.id FROM topic_item i JOIN topic t ON t.id = i.topic_id WHERE i.entity_type = ? AND i.entity_id = ? AND t.deleted_at IS NULL ORDER BY t.id")
		.bind(entity, id)
		.all();
	return results.map((row) => text(row.id));
}

/**
 * The tags to store for the ids a form (or an old version) names. An id that was merged gives the topic it went into. An id that names nothing
 * any more is refused, except when an old version is put back (`restoring`): that tag is let go rather than the whole restore refused.
 * The answer is in the order of `topicIdsOf`.
 */
export async function resolveTopicIds(db: AdminDb, ids: string[], restoring = false): Promise<string[]> {
	const wanted = [...new Set(ids.filter(Boolean))];
	if (!wanted.length) return [];
	if (wanted.length > MAX_TOPICS) throw new ApiError(400, "invalid_input", `Tối đa ${MAX_TOPICS} chủ đề.`, { topicIds: `Tối đa ${MAX_TOPICS} chủ đề.` });
	const { results } = await db
		.prepare(
			`SELECT w.value AS wanted, t.id FROM json_each(?) w
			 JOIN topic o ON o.id = w.value
			 JOIN topic t ON t.id = CASE WHEN o.deleted_at IS NOT NULL AND o.merged_into IS NOT NULL THEN o.merged_into ELSE o.id END
			 WHERE t.deleted_at IS NULL ORDER BY t.id`,
		)
		.bind(JSON.stringify(wanted))
		.all();
	const known = new Set(results.map((row) => text(row.wanted)));
	if (!restoring && wanted.some((id) => !known.has(id))) throw new ApiError(400, "invalid_input", "Có chủ đề không còn trong danh mục.", { topicIds: "Có chủ đề không còn trong danh mục. Hãy bỏ chủ đề đó rồi lưu lại." });
	return [...new Set(results.map((row) => text(row.id)))];
}

/**
 * Makes `ids` the tags of a record. A tag it keeps stays where it is in that topic's own order; a link to a topic in the trash is not touched,
 * so taking the topic out of the trash brings it back.
 */
export function topicItemStatements(db: AdminDb, entity: TopicEntity, id: string, ids: string[]): AdminStmt[] {
	const list = JSON.stringify(ids);
	return [
		db
			.prepare("DELETE FROM topic_item WHERE entity_type = ? AND entity_id = ? AND topic_id IN (SELECT id FROM topic WHERE deleted_at IS NULL) AND topic_id NOT IN (SELECT value FROM json_each(?))")
			.bind(entity, id, list),
		db.prepare("INSERT OR IGNORE INTO topic_item (topic_id, entity_type, entity_id, position) SELECT value, ?, ?, 0 FROM json_each(?)").bind(entity, id, list),
	];
}

/** For removing a record for good. */
export const purgeTopicItems = (db: AdminDb, entity: TopicEntity, id: string): AdminStmt => db.prepare("DELETE FROM topic_item WHERE entity_type = ? AND entity_id = ?").bind(entity, id);

/** The names behind the ids a version keeps, for comparing two versions (a topic in the trash still has its name). */
export async function topicTitles(db: AdminDb, ids: string[]): Promise<string[]> {
	if (!ids.length) return [];
	const { results } = await db.prepare("SELECT w.value AS id, t.title FROM json_each(?) w LEFT JOIN topic t ON t.id = w.value ORDER BY w.key").bind(JSON.stringify(ids)).all();
	return results.map((row) => text(row.title) || "(đã xóa)");
}
