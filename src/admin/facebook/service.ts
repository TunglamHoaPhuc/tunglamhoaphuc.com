// What the screen "Đồng bộ Fanpage" reads.
import type { AuthContext } from "../auth/service";
import type { Status } from "../content/kinds";
import { effectiveStatus } from "../content/service";
import { num, text } from "../db";
import type { Page } from "../http/paging";
import { mediaPath, thumbAt } from "../media/service";
import { readConfig, viewOf, type ConfigView } from "./config";
import { accessAlert, listRuns, missingTable, notReady, type RunRow } from "./sync";

export type PostRow = {
	id: string;
	title: string;
	permalink: string;
	publishedAt: string | null;
	status: "draft" | "existing" | "error";
	error: string;
	imageError: string;
	imageCount: number;
	coverUrl: string;
	/** The post on this site; `gone` when it is in the trash or was removed for good. */
	post: { id: string; title: string; status: Status; gone: boolean } | null;
};

export type Overview = {
	config: ConfigView;
	autoByName: string;
	running: boolean;
	runs: RunRow[];
	counts: { all: number; draft: number; error: number };
	/** Facebook refused the token: what to do about it, until it is done. */
	alert: { message: string; at: string } | null;
	/** Photos the browser has still to make WebP, with the smaller copies. */
	pictures: { mediaId: string; url: string }[];
};

const FILTERS: Record<string, string> = { draft: "v.status = 'draft'", error: "(v.status = 'error' OR v.image_error <> '')" };

const guarded = async <T>(work: () => Promise<T>): Promise<T> => {
	try {
		return await work();
	} catch (error) {
		throw missingTable(error) ? notReady() : error;
	}
};

export const overview = (ctx: AuthContext): Promise<Overview> =>
	guarded(async () => {
		const config = await readConfig(ctx.db);
		const runs = await listRuns(ctx);
		const count = (where: string) => `COALESCE(SUM(CASE WHEN ${where} THEN 1 ELSE 0 END), 0)`;
		const counts = await ctx.db.prepare(`SELECT COUNT(*) AS n_all, ${count(FILTERS.draft)} AS n_draft, ${count(FILTERS.error)} AS n_error FROM facebook_post v`).first();
		// A photo stays at version 1 until the browser has put the file back as WebP with its smaller copies (the library's own "replace" does that).
		const pictures = await ctx.db
			.prepare(
				`SELECT DISTINCT m.id, m.r2_key, m.url FROM facebook_post v JOIN json_each(v.media) AS j JOIN media m ON m.id = json_extract(j.value, '$.id')
				 WHERE v.status = 'draft' AND json_extract(j.value, '$.isNew') = 1 AND m.version = 1 AND m.deleted_at IS NULL AND m.r2_key LIKE 'cms/%' LIMIT 100`,
			)
			.all();
		const by = config.autoBy ? await ctx.db.prepare("SELECT name FROM user WHERE id = ?").bind(config.autoBy).first() : null;
		return {
			config: viewOf(config),
			autoByName: text(by?.name),
			running: runs[0]?.status === "running",
			runs,
			counts: { all: num(counts?.n_all), draft: num(counts?.n_draft), error: num(counts?.n_error) },
			alert: config.tokenEnc ? await accessAlert(ctx.db, config) : null,
			pictures: pictures.results.map((row) => ({ mediaId: text(row.id), url: mediaPath(text(row.r2_key) || null, text(row.url) || null) })),
		};
	});

export const listPosts = (ctx: AuthContext, filter: string, page: Page): Promise<{ rows: PostRow[]; total: number }> =>
	guarded(async () => {
		const where = Object.hasOwn(FILTERS, filter) ? FILTERS[filter] : "1";
		const total = await ctx.db.prepare(`SELECT COUNT(*) AS n FROM facebook_post v WHERE ${where}`).first();
		const { results } = await ctx.db
			.prepare(
				`SELECT v.*, json_array_length(v.media) AS n_media, p.id AS p_id, p.title AS p_title, p.status AS p_status, p.publish_at AS p_publish_at, p.deleted_at AS p_deleted, m.r2_key AS cover_key, m.mime AS cover_mime
				 FROM facebook_post v LEFT JOIN post p ON p.id = v.post_id LEFT JOIN media m ON m.id = json_extract(v.media, '$[0].id') AND m.deleted_at IS NULL
				 WHERE ${where} ORDER BY v.published_at DESC, v.fb_id LIMIT ? OFFSET ?`,
			)
			.bind(page.pageSize, page.offset)
			.all();
		return {
			total: num(total?.n),
			rows: results.map((row) => ({
				id: text(row.fb_id),
				title: text(row.title),
				permalink: text(row.permalink),
				publishedAt: text(row.published_at) || null,
				status: text(row.status) as PostRow["status"],
				error: text(row.error),
				imageError: text(row.image_error),
				imageCount: num(row.n_media),
				coverUrl: text(row.cover_key) ? thumbAt(mediaPath(text(row.cover_key), null), text(row.cover_mime)) : "",
				post: text(row.post_id) ? { id: text(row.post_id), title: text(row.p_title), status: effectiveStatus({ status: row.p_status, publish_at: row.p_publish_at }, ctx.now()), gone: !text(row.p_id) || !!text(row.p_deleted) } : null,
			})),
		};
	});
