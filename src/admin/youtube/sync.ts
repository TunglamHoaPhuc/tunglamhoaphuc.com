// One run of the sync (RV-20.1): the channel's newest videos become DRAFTS of Trí Tuệ Phật Pháp › Video Phật Pháp. It publishes nothing and
// never writes to a post that is there already.
//   No double: a video is one row of youtube_video (primary key), written in the same batch as its draft, so the second of two overlapping
//   runs loses the whole batch and makes nothing. A video an older post holds is only noted.
//   One run at a time: the row "running" of youtube_run is the lock (partial unique index); a run that died gives it up when it expires.
//   "Tắt là ngừng": the switch is read again before every video.
import { auditStatement } from "../audit/log";
import type { AuthContext, Authed } from "../auth/service";
import { createItem } from "../content/service";
import { KINDS } from "../content/kinds";
import { num, text, type AdminDb, type AdminStmt, type Row } from "../db";
import { ApiError } from "../http/errors";
import { newId } from "../ids";
import { vietnamMonth } from "../media/photoMonth";
import { uploadMedia } from "../media/service";
import type { MediaStore } from "../media/store";
import { can } from "../rbac/check";
import { slugify } from "../slug";
import { json } from "../special/common";
import { readConfig, type SyncConfig } from "./config";
import { draftBody, draftSummary, draftTitle, hashtagsOf, type FeedVideo } from "./feed";
import { fetchCover, fetchFeed, YoutubeError } from "./fetcher";

export const SECTION = "tri-tue-phat-phap";
export const CATEGORY_SLUG = "video";
/** A run renews its lock at every video; one that has been silent this long is dead. */
const LOCK_MS = 5 * 60_000;
const KEEP_RUNS = 200;

export type RunMode = "manual" | "auto";
export type RunStatus = "running" | "ok" | "partial" | "error" | "stopped";
export type PlaylistRef = { id: string; title: string };
type Counts = { found: number; created: number; existing: number; skipped: number; failed: number };
export type RunResult = Counts & { id: string; status: RunStatus; message: string };

export const STOPPED = "Đồng bộ đang tắt. Hãy bật lại rồi chạy.";
const INTERRUPTED = "Lượt chạy bị ngắt giữa chừng. Lượt sau sẽ làm tiếp, không tạo bài trùng.";

/** The run no longer holds the lock, or somebody switched the sync off: leave at once. */
class Halt extends Error {
	constructor(readonly why: "stopped" | "lost") {
		super(why);
	}
}

export const missingTable = (error: unknown): boolean => /no such table: youtube_/i.test(error instanceof Error ? error.message : String(error));
export const notReady = () => new ApiError(503, "not_ready", "Cơ sở dữ liệu chưa có bảng của phần đồng bộ YouTube (migration 0014). Hãy báo người vận hành.");

const friendly = (error: unknown): string => {
	if (error instanceof YoutubeError || error instanceof ApiError) return error.message;
	console.error("youtube sync", error);
	return "Có lỗi ở máy chủ khi tạo bản nháp. Lượt sau sẽ thử lại.";
};

/** Closes a run whose lock has run out, so its row does not say "đang chạy" for ever. */
export const closeDeadRuns = (db: AdminDb, now: string): AdminStmt =>
	db.prepare("UPDATE youtube_run SET status = 'error', message = ?, finished_at = ? WHERE status = 'running' AND expires_at <= ?").bind(INTERRUPTED, now, now);

async function openRun(ctx: AuthContext, by: Authed, mode: RunMode): Promise<string> {
	const now = ctx.now();
	const id = newId("ytrun", now.getTime());
	try {
		await ctx.db.batch([
			closeDeadRuns(ctx.db, now.toISOString()),
			ctx.db
				.prepare("INSERT INTO youtube_run (id, mode, status, started_at, expires_at, user_id) VALUES (?, ?, 'running', ?, ?, ?)")
				.bind(id, mode, now.toISOString(), new Date(now.getTime() + LOCK_MS).toISOString(), by.user.id),
		]);
	} catch (error) {
		if (missingTable(error)) throw notReady();
		if (/UNIQUE/i.test(error instanceof Error ? error.message : "")) throw new ApiError(409, "already_running", "Đang có một lượt đồng bộ chạy. Hãy đợi lượt đó xong.");
		throw error;
	}
	return id;
}

/** The post (in the trash too: somebody put it there on purpose) that already holds the video. */
export async function postHolding(db: AdminDb, videoId: string): Promise<string | null> {
	const row = await db
		.prepare("SELECT id FROM post WHERE instr(extra, ?1) > 0 OR instr(videos, ?1) > 0 OR instr(content_html, ?1) > 0 OR instr(intro, ?1) > 0 ORDER BY deleted_at IS NOT NULL, created_at LIMIT 1")
		.bind(videoId)
		.first();
	return row ? text(row.id) : null;
}

/** `db` whose next batch also carries `more`: how the row of the video goes in with the post the content service makes, or neither does. */
export const withStatements = (db: AdminDb, more: AdminStmt[]): AdminDb => ({ prepare: (sql) => db.prepare(sql), batch: (statements) => db.batch([...statements, ...more]) });

type Known = { status: string; playlists: string };

export async function runSync(ctx: AuthContext, by: Authed, media: MediaStore | undefined, mode: RunMode): Promise<RunResult> {
	const config = await readConfig(ctx.db);
	if (!config.enabled) throw new ApiError(409, "sync_off", STOPPED);
	if (!can(by.permissions, "posts", "create")) throw new ApiError(403, "forbidden", "Đồng bộ tạo bài nháp, nên cần cả quyền tạo Bài viết.");
	const runId = await openRun(ctx, by, mode);
	const counts: Counts = { found: 0, created: 0, existing: 0, skipped: 0, failed: 0 };
	const notes: string[] = [];
	let status: RunStatus;
	let message: string;
	try {
		await work(ctx, by, media, config, runId, counts, notes);
		status = counts.failed || notes.length ? "partial" : "ok";
		message = [...(counts.failed ? [`${counts.failed} video chưa tạo được bản nháp, xem lỗi ở từng video. Lượt sau sẽ thử lại.`] : []), ...notes].join(" ");
	} catch (error) {
		if (error instanceof Halt && error.why === "lost") return { ...counts, id: runId, status: "error", message: INTERRUPTED };
		status = error instanceof Halt ? "stopped" : "error";
		message = error instanceof Halt ? "Đã dừng vì đồng bộ được tắt. Các bản nháp đã tạo vẫn còn." : friendly(error);
	}
	await closeRun(ctx, by, runId, mode, status, message.slice(0, 1000), counts);
	return { ...counts, id: runId, status, message };
}

async function closeRun(ctx: AuthContext, by: Authed, id: string, mode: RunMode, status: RunStatus, message: string, counts: Counts): Promise<void> {
	const statements: AdminStmt[] = [
		ctx.db
			.prepare("UPDATE youtube_run SET status = ?, message = ?, found = ?, created = ?, existing = ?, skipped = ?, failed = ?, finished_at = ? WHERE id = ? AND status = 'running'")
			.bind(status, message, counts.found, counts.created, counts.existing, counts.skipped, counts.failed, ctx.now().toISOString(), id),
		ctx.db.prepare("DELETE FROM youtube_run WHERE status <> 'running' AND id NOT IN (SELECT id FROM youtube_run ORDER BY started_at DESC, id DESC LIMIT ?)").bind(KEEP_RUNS),
	];
	// An hourly run that found nothing new is told by its row; the activity log keeps the runs a person started and those that made something.
	if (mode === "manual" || counts.created) {
		statements.push(
			auditStatement(ctx.db, { userId: by.user.id, userEmail: by.user.email, ip: ctx.ip, userAgent: ctx.userAgent, action: "youtube.sync", entityType: "youtube_run", entityId: id, after: { mode, status, message, ...counts } }, ctx.now()),
		);
	}
	await ctx.db.batch(statements);
}

/** Still ours, still on? Renews the lock and puts the counts where the screen reads them. */
async function goOn(ctx: AuthContext, runId: string, counts: Counts): Promise<void> {
	if (!(await readConfig(ctx.db)).enabled) throw new Halt("stopped");
	const renewed = await ctx.db
		.prepare("UPDATE youtube_run SET expires_at = ?, found = ?, created = ?, existing = ?, skipped = ?, failed = ? WHERE id = ? AND status = 'running'")
		.bind(new Date(ctx.now().getTime() + LOCK_MS).toISOString(), counts.found, counts.created, counts.existing, counts.skipped, counts.failed, runId)
		.run();
	if (renewed.meta.changes !== 1) throw new Halt("lost");
}

async function work(ctx: AuthContext, by: Authed, media: MediaStore | undefined, config: SyncConfig, runId: string, counts: Counts, notes: string[]): Promise<void> {
	const feed = await fetchFeed("channel", config.channelId);
	if (feed.broken) notes.push(`${feed.broken} mục YouTube gửi về bị hỏng nên đã bỏ qua.`);
	counts.found = feed.videos.length;

	// Which playlists hold a video. One that cannot be read leaves its suggestion out and nothing else.
	const playlists = new Map<string, PlaylistRef[]>();
	let playlistsRead = true;
	for (const id of config.playlists) {
		await goOn(ctx, runId, counts);
		try {
			const list = await fetchFeed("playlist", id);
			for (const video of list.videos) playlists.set(video.id, [...(playlists.get(video.id) ?? []), { id, title: list.title }]);
		} catch (error) {
			playlistsRead = false;
			notes.push(friendly(error));
		}
	}

	const category = await ctx.db.prepare("SELECT id FROM category WHERE kind = 'post' AND section = ? AND slug = ? AND deleted_at IS NULL").bind(SECTION, CATEGORY_SLUG).first();
	if (!category) throw new YoutubeError("Chưa có chuyên mục Video Phật Pháp trong Trí Tuệ Phật Pháp nên không có chỗ đặt bản nháp.");

	// The oldest first, so the newest video ends at the top of the list of drafts.
	for (const video of [...feed.videos].sort((a, b) => (a.publishedAt ?? "").localeCompare(b.publishedAt ?? ""))) {
		await goOn(ctx, runId, counts);
		const lists = playlists.get(video.id) ?? [];
		const known = (await ctx.db.prepare("SELECT status, playlists FROM youtube_video WHERE video_id = ?").bind(video.id).first()) as Known | null;
		if (known && (known.status === "draft" || known.status === "existing")) {
			counts.existing++;
			if (playlistsRead && JSON.stringify(json(known.playlists, [])) !== JSON.stringify(lists)) await ctx.db.prepare("UPDATE youtube_video SET playlists = ? WHERE video_id = ?").bind(JSON.stringify(lists), video.id).run();
			continue;
		}
		if (video.isShort && !config.shorts) {
			counts.skipped++;
			if (!known) await note(ctx, runId, video, lists, { status: "short" });
			continue;
		}
		const holder = await postHolding(ctx.db, video.id);
		if (holder) {
			counts.existing++;
			await note(ctx, runId, video, lists, { status: "existing", postId: holder });
			continue;
		}
		try {
			if (await makeDraft(ctx, by, media, runId, video, lists, text(category.id), counts)) counts.created++;
			else counts.existing++;
		} catch (error) {
			if (error instanceof Halt) throw error;
			counts.failed++;
			await note(ctx, runId, video, lists, { status: "error", error: friendly(error) });
		}
	}
	await goOn(ctx, runId, counts);
}

const COLUMNS = "video_id, title, description, published_at, is_short, status, post_id, cover_media_id, cover_error, error, hashtags, playlists, run_id, created_at, updated_at";

/** Writes down a video that got no draft. A row that has its post already is left as it is. */
async function note(ctx: AuthContext, runId: string, video: FeedVideo, lists: PlaylistRef[], what: { status: "short" | "existing" | "error"; postId?: string; error?: string }): Promise<void> {
	const now = ctx.now().toISOString();
	await ctx.db
		.prepare(
			`INSERT INTO youtube_video (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, '', ?, ?, ?, ?, ?, ?)
			 ON CONFLICT(video_id) DO UPDATE SET title = excluded.title, description = excluded.description, status = excluded.status, post_id = excluded.post_id, error = excluded.error,
				hashtags = excluded.hashtags, playlists = excluded.playlists, run_id = excluded.run_id, updated_at = excluded.updated_at
			 WHERE youtube_video.status IN ('short', 'error')`,
		)
		.bind(video.id, video.title, video.description, video.publishedAt, video.isShort ? 1 : 0, what.status, what.postId ?? null, what.error ?? "", JSON.stringify(hashtagsOf(video.title, video.description)), JSON.stringify(lists), runId, now, now)
		.run();
}

/** The cover in the library, by the same way a picture is uploaded; the browser adds the smaller copies later (src/components/admin/youtube-sync/covers.ts). */
async function storeCover(ctx: AuthContext, by: Authed, media: MediaStore | undefined, video: FeedVideo, title: string): Promise<{ id: string | null; error: string }> {
	if (!media) return { id: null, error: "Kho ảnh chưa được cấu hình trên máy chủ này." };
	if (!can(by.permissions, "media", "create")) return { id: null, error: "Tài khoản chạy đồng bộ không có quyền tải ảnh lên thư viện." };
	try {
		const cover = await fetchCover(video.id);
		const name = `${slugify(title, 50) || "video"}-${video.id.toLowerCase().replace(/[^a-z0-9]/g, "")}.${cover.ext}`;
		const at = video.publishedAt ? new Date(video.publishedAt) : ctx.now();
		return { id: (await uploadMedia(ctx, by, media, { bytes: cover.bytes, filename: name, alt: title, title: title.slice(0, 200), photoMonth: vietnamMonth(at) })).id, error: "" };
	} catch (error) {
		// The library has this very file already: its copy is the cover.
		if (error instanceof ApiError && error.code === "duplicate" && error.fields?.id) return { id: error.fields.id, error: "" };
		return { id: null, error: error instanceof YoutubeError || error instanceof ApiError ? error.message : (console.error("youtube cover", error), "Không lưu được ảnh bìa vào thư viện.") };
	}
}

/** False when another run made the draft in the meantime. */
async function makeDraft(ctx: AuthContext, by: Authed, media: MediaStore | undefined, runId: string, video: FeedVideo, lists: PlaylistRef[], categoryId: string, counts: Counts): Promise<boolean> {
	const title = draftTitle(video.title);
	const cover = await storeCover(ctx, by, media, video, title);
	// Fetching the cover took a while: ask once more before anything is made.
	await goOn(ctx, runId, counts);
	const now = ctx.now().toISOString();
	const claim = [
		ctx.db.prepare("DELETE FROM youtube_video WHERE video_id = ? AND status IN ('short', 'error')").bind(video.id),
		// A plain INSERT on purpose: when the video has its row already, it fails and takes the whole batch, the new post included, with it.
		ctx.db
			.prepare(
				`INSERT INTO youtube_video (${COLUMNS}) VALUES (?1, ?2, ?3, ?4, ?5, 'draft',
					(SELECT id FROM post WHERE section = ?6 AND created_at = ?7 AND json_extract(extra, '$.youtubeId') = ?1 ORDER BY rowid DESC LIMIT 1), ?8, ?9, '', ?10, ?11, ?12, ?7, ?7)`,
			)
			.bind(video.id, video.title, video.description, video.publishedAt, video.isShort ? 1 : 0, SECTION, now, cover.id, cover.error, JSON.stringify(hashtagsOf(video.title, video.description)), JSON.stringify(lists), runId),
	];
	try {
		await createItem(
			{ ...ctx, now: () => new Date(now), db: withStatements(ctx.db, claim) },
			by,
			KINDS.posts,
			{
				title,
				section: SECTION,
				categoryId,
				extra: { youtubeId: video.id },
				summary: draftSummary(video.description),
				contentHtml: draftBody(video.description),
				publishedDate: video.publishedAt ? new Date(Date.parse(video.publishedAt) + 7 * 3600_000).toISOString().slice(0, 10) : undefined,
				...(cover.id ? { thumbnailMediaId: cover.id, bannerMediaId: cover.id } : {}),
			},
			{ summary: `Lấy từ YouTube (${video.id})`, action: "youtube_import" },
		);
	} catch (error) {
		if (/UNIQUE constraint failed: youtube_video/i.test(error instanceof Error ? error.message : "")) return false;
		throw error;
	}
	return true;
}

// ------------------------------------------------------------------ reading runs

export type RunRow = Counts & { id: string; mode: RunMode; status: RunStatus; message: string; startedAt: string; finishedAt: string | null; userName: string };

export async function listRuns(ctx: AuthContext, limit = 10): Promise<RunRow[]> {
	const { results } = await ctx.db.prepare("SELECT r.*, COALESCE(u.name, '') AS user_name FROM youtube_run r LEFT JOIN user u ON u.id = r.user_id ORDER BY r.started_at DESC, r.id DESC LIMIT ?").bind(limit).all();
	const now = ctx.now().toISOString();
	return results.map((row: Row) => {
		const dead = text(row.status) === "running" && text(row.expires_at) <= now;
		return {
			id: text(row.id),
			mode: text(row.mode) === "auto" ? "auto" : "manual",
			status: dead ? "error" : (text(row.status) as RunStatus),
			message: dead ? INTERRUPTED : text(row.message),
			found: num(row.found),
			created: num(row.created),
			existing: num(row.existing),
			skipped: num(row.skipped),
			failed: num(row.failed),
			startedAt: text(row.started_at),
			finishedAt: text(row.finished_at) || null,
			userName: text(row.user_name),
		};
	});
}
