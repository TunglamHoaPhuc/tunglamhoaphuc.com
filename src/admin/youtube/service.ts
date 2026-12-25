// What the screen "Đồng bộ YouTube" reads (state, videos with their suggestions) and the one thing it writes to a post: the series and
// topics a person picked, on a draft the sync itself made.
import { auditStatement } from "../audit/log";
import type { AuthContext, Authed } from "../auth/service";
import { KINDS } from "../content/kinds";
import { effectiveStatus, updateItem } from "../content/service";
import { SERIES_SECTION } from "../content/series";
import type { Status } from "../content/kinds";
import { num, text, type AdminDb, type AdminStmt, type Row } from "../db";
import { ApiError, notFound } from "../http/errors";
import type { Page } from "../http/paging";
import { mediaPath, thumbAt } from "../media/service";
import { json } from "../special/common";
import { readConfig, type SyncConfig } from "./config";
import { listRuns, missingTable, notReady, withStatements, type PlaylistRef, type RunRow } from "./sync";
import { suggestSeries, suggestTopics, type SeriesChoice, type SeriesSuggestion, type TopicChoice, type TopicSuggestion } from "./suggest";

export type VideoStatus = "draft" | "existing" | "short" | "error";
export type VideoRow = {
	id: string;
	title: string;
	publishedAt: string | null;
	isShort: boolean;
	status: VideoStatus;
	error: string;
	coverError: string;
	coverUrl: string;
	/** The post that holds the video; `gone` when it is in the trash or was removed for good. */
	post: { id: string; title: string; status: Status; version: number; gone: boolean } | null;
	reviewed: boolean;
	/** What the draft carries now. */
	series: { title: string; part: number } | null;
	topics: string[];
	/** Null when there is nothing to choose: no draft of ours, or somebody has chosen already. */
	suggestions: { series: SeriesSuggestion[]; topics: TopicSuggestion[]; hashtags: string[] } | null;
};

export type Overview = {
	config: SyncConfig;
	autoByName: string;
	running: boolean;
	runs: RunRow[];
	counts: { all: number; waiting: number; draft: number; error: number };
	/** Whether the topics (RV-30) are in this database; without them the hashtags are shown and nothing can be tagged. */
	topicsReady: boolean;
	/** Covers the browser has still to make the smaller copies of. */
	covers: { mediaId: string; url: string }[];
};

const LIVE_DRAFT = "v.status = 'draft' AND p.id IS NOT NULL AND p.deleted_at IS NULL";
const FILTERS: Record<string, string> = {
	waiting: `${LIVE_DRAFT} AND v.reviewed_at IS NULL AND (v.hashtags <> '[]' OR v.playlists <> '[]')`,
	draft: "v.status = 'draft'",
	error: "(v.status = 'error' OR v.cover_error <> '')",
};

const guarded = async <T>(work: () => Promise<T>): Promise<T> => {
	try {
		return await work();
	} catch (error) {
		throw missingTable(error) ? notReady() : error;
	}
};

/** The live topics, or null when the table is not there (migration 0011 comes from another branch and may come later). */
async function allTopics(db: AdminDb): Promise<TopicChoice[] | null> {
	try {
		const { results } = await db.prepare("SELECT id, slug, title, keywords, status FROM topic WHERE deleted_at IS NULL ORDER BY position, title LIMIT 1000").all();
		return results.map((row) => ({ id: text(row.id), slug: text(row.slug), title: text(row.title), keywords: listOf(row.keywords), draft: text(row.status) !== "published" }));
	} catch (error) {
		if (/no such (table|column)/i.test(error instanceof Error ? error.message : String(error))) return null;
		throw error;
	}
}
const listOf = (value: unknown): string[] => {
	const list = json<unknown>(value, []);
	return Array.isArray(list) ? list.filter((item): item is string => typeof item === "string") : [];
};

export const overview = (ctx: AuthContext): Promise<Overview> =>
	guarded(async () => {
		const config = await readConfig(ctx.db);
		const runs = await listRuns(ctx);
		const count = (where: string) => `COALESCE(SUM(CASE WHEN ${where} THEN 1 ELSE 0 END), 0)`;
		const counts = await ctx.db.prepare(`SELECT COUNT(*) AS n_all, ${count(FILTERS.waiting)} AS n_waiting, ${count(FILTERS.draft)} AS n_draft, ${count(FILTERS.error)} AS n_error FROM youtube_video v LEFT JOIN post p ON p.id = v.post_id`).first();
		// A cover stays at version 1 until the browser has put the file back with its smaller copies (the library's own "replace" does that).
		const covers = await ctx.db
			.prepare("SELECT m.id, m.r2_key, m.url FROM youtube_video v JOIN media m ON m.id = v.cover_media_id WHERE v.status = 'draft' AND m.version = 1 AND m.deleted_at IS NULL AND m.r2_key LIKE 'cms/%' LIMIT 50")
			.all();
		const by = config.autoBy ? await ctx.db.prepare("SELECT name FROM user WHERE id = ?").bind(config.autoBy).first() : null;
		return {
			config,
			autoByName: text(by?.name),
			running: runs[0]?.status === "running",
			runs,
			counts: { all: num(counts?.n_all), waiting: num(counts?.n_waiting), draft: num(counts?.n_draft), error: num(counts?.n_error) },
			topicsReady: (await allTopics(ctx.db)) !== null,
			covers: covers.results.map((row) => ({ mediaId: text(row.id), url: mediaPath(text(row.r2_key) || null, text(row.url) || null) })),
		};
	});

const SELECT = `SELECT v.*, p.id AS p_id, p.title AS p_title, p.status AS p_status, p.publish_at AS p_publish_at, p.version AS p_version, p.deleted_at AS p_deleted, p.series_position AS p_part, s.title AS series_title,
	m.r2_key AS cover_key, m.url AS cover_url, m.mime AS cover_mime
	FROM youtube_video v LEFT JOIN post p ON p.id = v.post_id LEFT JOIN series s ON s.id = p.series_id AND s.deleted_at IS NULL LEFT JOIN media m ON m.id = v.cover_media_id AND m.deleted_at IS NULL`;

export const listVideos = (ctx: AuthContext, filter: string, page: Page): Promise<{ rows: VideoRow[]; total: number }> =>
	guarded(async () => {
		const where = Object.hasOwn(FILTERS, filter) ? FILTERS[filter] : "1";
		const total = await ctx.db.prepare(`SELECT COUNT(*) AS n FROM youtube_video v LEFT JOIN post p ON p.id = v.post_id WHERE ${where}`).first();
		const { results } = await ctx.db.prepare(`${SELECT} WHERE ${where} ORDER BY v.published_at DESC, v.video_id LIMIT ? OFFSET ?`).bind(page.pageSize, page.offset).all();
		const topics = await allTopics(ctx.db);
		const series = await ctx.db
			.prepare("SELECT s.id, s.title, (SELECT COALESCE(MAX(p.series_position), 0) FROM post p WHERE p.series_id = s.id AND p.deleted_at IS NULL) AS last FROM series s WHERE s.section = ? AND s.deleted_at IS NULL ORDER BY s.position LIMIT 500")
			.bind(SERIES_SECTION)
			.all();
		const choices: SeriesChoice[] = series.results.map((row) => ({ id: text(row.id), title: text(row.title), last: num(row.last) }));
		const rows: VideoRow[] = [];
		for (const row of results) rows.push(await toRow(ctx, row, choices, topics));
		return { rows, total: num(total?.n) };
	});

async function toRow(ctx: AuthContext, row: Row, series: SeriesChoice[], topics: TopicChoice[] | null): Promise<VideoRow> {
	const postId = text(row.post_id);
	const gone = !text(row.p_id) || !!text(row.p_deleted);
	const status = text(row.status) as VideoStatus;
	const facts = { title: text(row.title), hashtags: listOf(row.hashtags), playlists: json<PlaylistRef[]>(row.playlists, []) };
	const open = status === "draft" && !gone && !text(row.reviewed_at);
	const tags = open ? suggestTopics(facts, topics ?? []) : null;
	const carried = topics && status === "draft" && !gone ? await ctx.db.prepare("SELECT t.title FROM topic_item i JOIN topic t ON t.id = i.topic_id WHERE i.entity_type = 'post' AND i.entity_id = ? AND t.deleted_at IS NULL ORDER BY t.title").bind(postId).all() : null;
	return {
		id: text(row.video_id),
		title: facts.title,
		publishedAt: text(row.published_at) || null,
		isShort: num(row.is_short) === 1,
		status,
		error: text(row.error),
		coverError: text(row.cover_error),
		coverUrl: text(row.cover_key) ? thumbAt(mediaPath(text(row.cover_key), null), text(row.cover_mime)) : "",
		post: postId ? { id: postId, title: text(row.p_title), status: effectiveStatus({ status: row.p_status, publish_at: row.p_publish_at }, ctx.now()), version: num(row.p_version) || 1, gone } : null,
		reviewed: !!text(row.reviewed_at),
		series: !gone && status === "draft" && text(row.series_title) ? { title: text(row.series_title), part: num(row.p_part) } : null,
		topics: carried ? carried.results.map((item) => text(item.title)) : [],
		suggestions: tags ? { series: suggestSeries(facts, series), topics: tags.topics, hashtags: tags.unmatched } : null,
	};
}

// ------------------------------------------------------------------ what a person picked

async function findDraft(ctx: AuthContext, videoId: string): Promise<Row> {
	const row = await ctx.db
		.prepare("SELECT v.status, v.reviewed_at, p.id AS p_id FROM youtube_video v LEFT JOIN post p ON p.id = v.post_id AND p.deleted_at IS NULL WHERE v.video_id = ?")
		.bind(videoId)
		.first();
	if (!row) throw notFound("Video");
	// The suggestions are for what the sync made: a post that was there before is never written to.
	if (text(row.status) !== "draft" || !text(row.p_id)) throw new ApiError(409, "no_draft", "Video này không có bản nháp do đồng bộ tạo, hoặc bản nháp đã bị xóa.");
	if (text(row.reviewed_at)) throw new ApiError(409, "conflict", "Gợi ý của video này đã được người khác duyệt. Hãy tải lại danh sách.");
	return row;
}

const entryOf = (ctx: AuthContext, by: Authed, action: string, videoId: string, after: unknown): AdminStmt =>
	auditStatement(ctx.db, { userId: by.user.id, userEmail: by.user.email, ip: ctx.ip, userAgent: ctx.userAgent, action, entityType: "youtube_video", entityId: videoId, after }, ctx.now());

const markReviewed = (ctx: AuthContext, by: Authed, videoId: string): AdminStmt =>
	ctx.db.prepare("UPDATE youtube_video SET reviewed_at = ?, reviewed_by = ?, updated_at = ? WHERE video_id = ? AND reviewed_at IS NULL").bind(ctx.now().toISOString(), by.user.id, ctx.now().toISOString(), videoId);

export const dismissSuggestions = (ctx: AuthContext, by: Authed, videoId: string): Promise<void> =>
	guarded(async () => {
		await findDraft(ctx, videoId);
		await ctx.db.batch([markReviewed(ctx, by, videoId), entryOf(ctx, by, "youtube.dismiss", videoId, {})]);
	});

export type Picks = { postVersion: number; seriesId: string | null; seriesPosition: number; topicIds: string[] };

export const applySuggestions = (ctx: AuthContext, by: Authed, videoId: string, picks: Picks): Promise<void> =>
	guarded(async () => {
		const row = await findDraft(ctx, videoId);
		const postId = text(row.p_id);
		const topicIds = [...new Set(picks.topicIds)];
		if (!picks.seriesId && !topicIds.length) throw new ApiError(400, "invalid_input", "Hãy chọn ít nhất một gợi ý, hoặc bấm Bỏ qua gợi ý.");
		if (topicIds.length) {
			const topics = await allTopics(ctx.db);
			if (!topics) throw new ApiError(409, "no_topics", "Hệ thống chưa có phần Chủ đề nên chưa gắn được. Hãy bỏ chọn chủ đề rồi lưu lại.");
			if (topicIds.some((id) => !topics.some((topic) => topic.id === id))) throw new ApiError(400, "invalid_input", "Có chủ đề không còn tồn tại. Hãy tải lại danh sách.");
		}
		const more: AdminStmt[] = [
			...topicIds.map((id) => ctx.db.prepare("INSERT OR IGNORE INTO topic_item (topic_id, entity_type, entity_id, position) VALUES (?, 'post', ?, 0)").bind(id, postId)),
			markReviewed(ctx, by, videoId),
			entryOf(ctx, by, "youtube.apply", videoId, { postId, seriesId: picks.seriesId, seriesPosition: picks.seriesId ? picks.seriesPosition : undefined, topicIds }),
		];
		// Through the post's own save (rights, the publish right once it is live, 409, revision), the topics and the mark in the same batch. The version goes up for topics alone
		// too: a form that is open on this post then hears about it instead of saving its old tags over them.
		const carried = topicIds.length ? await ctx.db.prepare("SELECT i.topic_id FROM topic_item i JOIN topic t ON t.id = i.topic_id WHERE i.entity_type = 'post' AND i.entity_id = ? AND t.deleted_at IS NULL").bind(postId).all() : null;
		const changes = {
			...(picks.seriesId ? { seriesId: picks.seriesId, seriesPosition: picks.seriesPosition } : {}),
			// Read by the content service once posts carry topics there (RV-30), passed over until then.
			...(carried ? { topicIds: [...new Set([...carried.results.map((item) => text(item.topic_id)), ...topicIds])] } : {}),
		};
		await updateItem({ ...ctx, db: withStatements(ctx.db, more) }, by, KINDS.posts, postId, { version: picks.postVersion, ...changes }, { summary: "Gắn mục đã chọn từ gợi ý YouTube" });
	});
