// One run of the Fanpage sync (RV-20.8): the Page's posts that carry #web become DRAFTS of Dòng Chảy Hoằng Pháp, their photos go to the
// library. It publishes nothing and never writes to a post that is there already. Built like the YouTube sync (src/admin/youtube/sync.ts):
//   No double: a post is one row of facebook_post (primary key), written in the same batch as its draft, so the second of two overlapping
//   runs loses the whole batch and makes nothing. The row stays when the draft is deleted, so it is not made again.
//   One run at a time: the row "running" of facebook_run is the lock (partial unique index); a run that died gives it up when it expires.
//   "Tắt là ngừng": the switch is read again before every post and every photo.
//   A token that Facebook refuses ends the run; the settings stay as they are and the screen warns.
import { auditStatement } from "../audit/log";
import type { AuthContext, Authed } from "../auth/service";
import { saveGallery } from "../content/gallery";
import { KINDS } from "../content/kinds";
import { createItem } from "../content/service";
import { num, text, type AdminDb, type AdminStmt, type Row } from "../db";
import { ApiError } from "../http/errors";
import { newId } from "../ids";
import { vietnamMonth } from "../media/photoMonth";
import { uploadMedia } from "../media/service";
import type { MediaStore } from "../media/store";
import { can } from "../rbac/check";
import { slugify } from "../slug";
import { json } from "../special/common";
import { withStatements } from "../youtube/sync";
import { isReady, NO_TOKEN, openToken, readConfig, type SyncConfig } from "./config";
import { FacebookError, fetchPicture, fetchPosts, maskToken } from "./graph";
import { draftOf, hasWebTag, publishedDay, type FacebookPost } from "./posts";

export const SECTION = "dong-chay-hoang-phap";
/** 8 pages of 25: the newest 200 posts of the Page are looked through each time. */
export const MAX_PAGES = 8;
/** Drafts of one run and photos of one post: a Worker may only make so many requests in a run. The next run goes on where this one ended. */
export const MAX_DRAFTS = 5;
export const MAX_IMAGES = 20;
/** A run renews its lock at every post and photo; one that has been silent this long is dead. */
const LOCK_MS = 5 * 60_000;
const KEEP_RUNS = 200;

export type RunMode = "manual" | "auto";
export type RunStatus = "running" | "ok" | "partial" | "error" | "stopped";
type Counts = { scanned: number; found: number; created: number; existing: number; failed: number };
export type RunResult = Counts & { id: string; status: RunStatus; message: string };
export type StoredPicture = { id: string; isNew: boolean };

export const STOPPED = "Đồng bộ đang tắt. Hãy bật lại rồi chạy.";
const INTERRUPTED = "Lượt chạy bị ngắt giữa chừng. Lượt sau sẽ làm tiếp, không tạo bài trùng.";

/** The run no longer holds the lock, or somebody switched the sync off: leave at once. */
class Halt extends Error {
	constructor(readonly why: "stopped" | "lost") {
		super(why);
	}
}

export const missingTable = (error: unknown): boolean => /no such table: facebook_/i.test(error instanceof Error ? error.message : String(error));
export const notReady = () => new ApiError(503, "not_ready", "Cơ sở dữ liệu chưa có bảng của phần đồng bộ Fanpage (migration 0018). Hãy báo người vận hành.");

/** One run and what it works with. */
type Run = { ctx: AuthContext; by: Authed; media: MediaStore | undefined; id: string; counts: Counts; /** What went wrong on the way. */ notes: string[]; /** Posts left for the next run. */ left: number; /** Drafts made without all their photos. */ bare: number; token: string };

function friendly(error: unknown, token = "", otherwise = "Có lỗi ở máy chủ khi tạo bản nháp. Lượt sau sẽ thử lại."): string {
	if (error instanceof FacebookError || error instanceof ApiError) return maskToken(error.message, token);
	console.error("facebook sync", maskToken(error instanceof Error ? `${error.name}: ${error.message}` : String(error), token));
	return otherwise;
}

/** Closes a run whose lock has run out, so its row does not say "đang chạy" for ever. */
export const closeDeadRuns = (db: AdminDb, now: string): AdminStmt =>
	db.prepare("UPDATE facebook_run SET status = 'error', message = ?, finished_at = ? WHERE status = 'running' AND expires_at <= ?").bind(INTERRUPTED, now, now);

async function openRun(ctx: AuthContext, by: Authed, mode: RunMode): Promise<string> {
	const now = ctx.now();
	const id = newId("fbrun", now.getTime());
	try {
		await ctx.db.batch([
			closeDeadRuns(ctx.db, now.toISOString()),
			ctx.db
				.prepare("INSERT INTO facebook_run (id, mode, status, started_at, expires_at, user_id) VALUES (?, ?, 'running', ?, ?, ?)")
				.bind(id, mode, now.toISOString(), new Date(now.getTime() + LOCK_MS).toISOString(), by.user.id),
		]);
	} catch (error) {
		if (missingTable(error)) throw notReady();
		if (/UNIQUE/i.test(error instanceof Error ? error.message : "")) throw new ApiError(409, "already_running", "Đang có một lượt đồng bộ chạy. Hãy đợi lượt đó xong.");
		throw error;
	}
	return id;
}

export async function runSync(ctx: AuthContext, by: Authed, media: MediaStore | undefined, mode: RunMode): Promise<RunResult> {
	const config = await readConfig(ctx.db);
	if (!isReady(config)) throw new ApiError(409, "no_token", NO_TOKEN);
	if (!config.enabled) throw new ApiError(409, "sync_off", STOPPED);
	if (!can(by.permissions, "posts", "create")) throw new ApiError(403, "forbidden", "Đồng bộ tạo bài nháp, nên cần cả quyền tạo Bài viết.");
	const run: Run = { ctx, by, media, id: await openRun(ctx, by, mode), counts: { scanned: 0, found: 0, created: 0, existing: 0, failed: 0 }, notes: [], left: 0, bare: 0, token: "" };
	const { counts } = run;
	let status: RunStatus;
	let message: string;
	let reason = "";
	try {
		await work(run, config);
		status = counts.failed || run.bare || run.notes.length ? "partial" : "ok";
		message = [
			...(counts.failed ? [`${counts.failed} bài chưa tạo được bản nháp, xem lỗi ở từng bài. Lượt sau sẽ thử lại.`] : []),
			...(run.bare ? [`${run.bare} bản nháp thiếu ảnh, xem ở từng bài rồi thêm ảnh trong bài.`] : []),
			...run.notes,
			...(run.left ? [`Còn ${run.left} bài có #web, lượt sau lấy tiếp.`] : []),
		].join(" ");
	} catch (error) {
		if (error instanceof Halt && error.why === "lost") return { ...counts, id: run.id, status: "error", message: INTERRUPTED };
		status = error instanceof Halt ? "stopped" : "error";
		message = error instanceof Halt ? "Đã dừng vì đồng bộ được tắt. Các bản nháp đã tạo vẫn còn." : friendly(error, run.token);
		if (error instanceof FacebookError && (error.kind === "token" || error.kind === "permission")) reason = error.kind;
	}
	message = message.slice(0, 1000);
	await closeRun(run, mode, status, reason, message);
	return { ...counts, id: run.id, status, message };
}

async function closeRun({ ctx, by, id, counts }: Run, mode: RunMode, status: RunStatus, reason: string, message: string): Promise<void> {
	const statements: AdminStmt[] = [
		ctx.db
			.prepare("UPDATE facebook_run SET status = ?, reason = ?, message = ?, scanned = ?, found = ?, created = ?, existing = ?, failed = ?, finished_at = ? WHERE id = ? AND status = 'running'")
			.bind(status, reason, message, counts.scanned, counts.found, counts.created, counts.existing, counts.failed, ctx.now().toISOString(), id),
		ctx.db.prepare("DELETE FROM facebook_run WHERE status <> 'running' AND id NOT IN (SELECT id FROM facebook_run ORDER BY started_at DESC, id DESC LIMIT ?)").bind(KEEP_RUNS),
	];
	// An hourly run that found nothing new is told by its row; the activity log keeps the runs a person started, those that made something and
	// the one that lost its access.
	if (mode === "manual" || counts.created || reason) {
		statements.push(
			auditStatement(ctx.db, { userId: by.user.id, userEmail: by.user.email, ip: ctx.ip, userAgent: ctx.userAgent, action: "facebook.sync", entityType: "facebook_run", entityId: id, after: { mode, status, message, ...counts } }, ctx.now()),
		);
	}
	await ctx.db.batch(statements);
}

/** Still ours, still on? Renews the lock and puts the counts where the screen reads them. */
async function goOn({ ctx, id, counts }: Run): Promise<void> {
	if (!(await readConfig(ctx.db)).enabled) throw new Halt("stopped");
	const renewed = await ctx.db
		.prepare("UPDATE facebook_run SET expires_at = ?, scanned = ?, found = ?, created = ?, existing = ?, failed = ? WHERE id = ? AND status = 'running'")
		.bind(new Date(ctx.now().getTime() + LOCK_MS).toISOString(), counts.scanned, counts.found, counts.created, counts.existing, counts.failed, id)
		.run();
	if (renewed.meta.changes !== 1) throw new Halt("lost");
}

/** The #web posts among the newest of the Page. A later page that cannot be read leaves the older posts for the next run. */
async function readPosts(run: Run, config: SyncConfig): Promise<FacebookPost[]> {
	const { counts, notes } = run;
	const posts = new Map<string, FacebookPost>();
	let after: string | null = null;
	let broken = 0;
	for (let page = 0; page < MAX_PAGES; page++) {
		await goOn(run);
		try {
			const answer = await fetchPosts(config.pageId, run.token, after);
			counts.scanned += answer.posts.length;
			broken += answer.broken;
			// The cursors move when a post is added meanwhile: the same post may come twice.
			for (const post of answer.posts) if (hasWebTag(post.message)) posts.set(post.id, post);
			after = answer.after;
		} catch (error) {
			if (!page || !(error instanceof FacebookError) || error.kind === "token" || error.kind === "permission") throw error;
			notes.push(friendly(error, run.token));
			break;
		}
		if (!after) break;
	}
	if (broken) notes.push(`${broken} mục Facebook gửi về bị hỏng nên đã bỏ qua.`);
	counts.found = posts.size;
	return [...posts.values()];
}

async function work(run: Run, config: SyncConfig): Promise<void> {
	const { ctx, counts } = run;
	const token = await openToken(config, ctx.env.ADMIN_ENC_KEY);
	if (!token) throw new FacebookError("Không mở được mã truy cập đã lưu. Hãy dán lại mã trong phần Cấu hình.", "token");
	run.token = token;
	await finishGalleries(run);

	const fresh: FacebookPost[] = [];
	const failed: FacebookPost[] = [];
	const posts = await readPosts(run, config);
	// One query for all of them: a run has a limited number of queries on D1.
	const { results } = await ctx.db.prepare("SELECT fb_id, status FROM facebook_post WHERE fb_id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(posts.map((post) => post.id))).all();
	const known = new Map(results.map((row) => [text(row.fb_id), text(row.status)]));
	for (const post of posts) {
		if (!known.has(post.id)) fresh.push(post);
		else if (known.get(post.id) === "error") failed.push(post);
		else counts.existing++;
	}
	// The oldest first, so the newest post ends at the top of the list of drafts. Those that failed before come last: they never keep a new one waiting.
	const byDate = (a: FacebookPost, b: FacebookPost) => (a.publishedAt ?? "").localeCompare(b.publishedAt ?? "");
	for (const post of [...fresh.sort(byDate), ...failed.sort(byDate)]) {
		if (counts.created + counts.failed >= MAX_DRAFTS) {
			run.left++;
			continue;
		}
		await goOn(run);
		const holder = await postHolding(ctx.db, post);
		if (holder) {
			counts.existing++;
			await note(run, post, { status: "existing", postId: holder });
			continue;
		}
		try {
			if (await makeDraft(run, post)) counts.created++;
			else counts.existing++;
		} catch (error) {
			if (error instanceof Halt) throw error;
			counts.failed++;
			await note(run, post, { status: "error", error: friendly(error, run.token) });
		}
	}
	await goOn(run);
}

/** The post (in the trash too: somebody put it there on purpose) whose text links to this very post of the Page. */
async function postHolding(db: AdminDb, post: FacebookPost): Promise<string | null> {
	const row = await db.prepare("SELECT id FROM post WHERE instr(replace(content_html, '&amp;', '&'), ?1) > 0 ORDER BY deleted_at IS NOT NULL, created_at LIMIT 1").bind(post.permalink).first();
	return row ? text(row.id) : null;
}

const COLUMNS = "fb_id, title, permalink, published_at, status, post_id, media, gallery_pending, image_error, error, run_id, created_at, updated_at";

/** Writes down a post that got no draft. A row that has its draft already is left as it is. */
async function note({ ctx, id }: Run, post: FacebookPost, what: { status: "existing" | "error"; postId?: string; error?: string }): Promise<void> {
	const now = ctx.now().toISOString();
	await ctx.db
		.prepare(
			`INSERT INTO facebook_post (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, '[]', 0, '', ?, ?, ?, ?)
			 ON CONFLICT(fb_id) DO UPDATE SET title = excluded.title, permalink = excluded.permalink, status = excluded.status, post_id = excluded.post_id, error = excluded.error, run_id = excluded.run_id, updated_at = excluded.updated_at
			 WHERE facebook_post.status = 'error'`,
		)
		.bind(post.id, draftOf(post).title, post.permalink, post.publishedAt, what.status, what.postId ?? null, what.error ?? "", id, now, now)
		.run();
}

/** The photos in the library, by the same way a picture is uploaded; the browser makes them WebP with the smaller copies after the run (src/components/admin/youtube-sync/covers.ts). */
async function storePictures(run: Run, post: FacebookPost, title: string): Promise<{ pictures: StoredPicture[]; error: string; missing: boolean }> {
	const { ctx, by, media } = run;
	if (!post.images.length) return { pictures: [], error: "", missing: false };
	if (!media) return { pictures: [], error: "Kho ảnh chưa được cấu hình trên máy chủ này.", missing: true };
	if (!can(by.permissions, "media", "create")) return { pictures: [], error: "Tài khoản chạy đồng bộ không có quyền tải ảnh lên thư viện.", missing: true };
	// Without the right to a post's gallery there is only room for the cover.
	const wanted = post.images.slice(0, can(by.permissions, "postGallery", "update") ? MAX_IMAGES : 1);
	const pictures: StoredPicture[] = [];
	const errors: string[] = [];
	const month = vietnamMonth(post.publishedAt ? new Date(post.publishedAt) : ctx.now());
	for (const [index, address] of wanted.entries()) {
		await goOn(run);
		let name = "";
		try {
			const { bytes, ext } = await fetchPicture(address);
			name = `${slugify(title, 50) || "fanpage"}-${index + 1}.${ext}`;
			pictures.push({ id: (await uploadMedia(ctx, by, media, { bytes, filename: name, alt: title, title: title.slice(0, 200), photoMonth: month })).id, isNew: true });
		} catch (error) {
			// The library has this very file already: its copy is used, and left as it is. Unless a run that was cut off put it there: the same file
			// under the very name this post gives it. Then it is still this sync's to compress.
			const same = error instanceof ApiError && error.code === "duplicate" ? error.fields?.id : undefined;
			if (!same) errors.push(friendly(error, run.token, "Không lưu được ảnh vào thư viện."));
			else if (!pictures.some((picture) => picture.id === same)) {
				const ours = await ctx.db.prepare("SELECT 1 AS n FROM media WHERE id = ? AND version = 1 AND original_filename = ?").bind(same, name).first();
				pictures.push({ id: same, isNew: Boolean(ours) });
			}
		}
	}
	const said = [
		errors.length ? `Thiếu ${errors.length} ảnh. ${[...new Set(errors)].slice(0, 2).join(" ")}` : "",
		post.images.length > wanted.length ? `Bài có ${post.images.length} ảnh, chỉ lấy ${wanted.length} ảnh đầu.` : "",
	];
	return { pictures, error: said.filter(Boolean).join(" "), missing: errors.length > 0 };
}

/** False when another run made the draft in the meantime. */
async function makeDraft(run: Run, post: FacebookPost): Promise<boolean> {
	const { ctx, by } = run;
	const draft = draftOf(post);
	const { pictures, error: imageError, missing } = await storePictures(run, post, draft.title);
	// Fetching the photos took a while: ask once more before anything is made.
	await goOn(run);
	const now = ctx.now().toISOString();
	const cover = pictures[0]?.id;
	const claim = [
		ctx.db.prepare("DELETE FROM facebook_post WHERE fb_id = ? AND status = 'error'").bind(post.id),
		// A plain INSERT on purpose: when the post has its row already, it fails and takes the whole batch, the new draft included, with it.
		// The draft was put in by the same batch just before, so it is the newest row of its moment.
		ctx.db
			.prepare(
				`INSERT INTO facebook_post (${COLUMNS}) VALUES (?1, ?2, ?3, ?4, 'draft',
					(SELECT id FROM post WHERE section = ?5 AND created_at = ?6 AND created_by = ?7 ORDER BY rowid DESC LIMIT 1), ?8, ?9, ?10, '', ?11, ?6, ?6)`,
			)
			.bind(post.id, draft.title, post.permalink, post.publishedAt, SECTION, now, by.user.id, JSON.stringify(pictures), pictures.length > 1 ? 1 : 0, imageError, run.id),
	];
	try {
		await createItem(
			{ ...ctx, now: () => new Date(now), db: withStatements(ctx.db, claim) },
			by,
			KINDS.posts,
			{ title: draft.title, section: SECTION, summary: draft.summary, contentHtml: draft.html, publishedDate: publishedDay(post), ...(cover ? { thumbnailMediaId: cover, bannerMediaId: cover } : {}) },
			{ summary: `Lấy từ Fanpage (${post.id})`, action: "facebook_import" },
		);
	} catch (error) {
		if (/UNIQUE constraint failed: facebook_post/i.test(error instanceof Error ? error.message : "")) return false;
		throw error;
	}
	if (missing) run.bare++;
	if (pictures.length > 1) await finishGalleries(run, post.id);
	return true;
}

/** Puts the photos of a draft into its picture gallery: a save of its own, so a run cut off between the two leaves it to the next one. */
async function finishGalleries({ ctx, by, notes, token }: Run, only?: string): Promise<void> {
	const { results } = await ctx.db
		.prepare(`SELECT v.fb_id, v.title, v.media, p.id AS p_id, p.version FROM facebook_post v LEFT JOIN post p ON p.id = v.post_id AND p.deleted_at IS NULL AND p.status = 'draft' AND p.album_id IS NULL AND p.version = 1 WHERE v.gallery_pending = 1 ${only ? "AND v.fb_id = ?" : ""} LIMIT 20`)
		.bind(...(only ? [only] : []))
		.all();
	for (const row of results) {
		const done = (error: string) => ctx.db.prepare("UPDATE facebook_post SET gallery_pending = 0, image_error = trim(image_error || ' ' || ?) WHERE fb_id = ?").bind(error, text(row.fb_id));
		// Somebody has worked on the draft, or threw it away: it is theirs now.
		if (!text(row.p_id)) {
			await done("").run();
			continue;
		}
		const items = json<StoredPicture[]>(row.media, []).map((picture) => ({ mediaId: picture.id, title: "", caption: "" }));
		try {
			await saveGallery({ ...ctx, db: withStatements(ctx.db, [done("")]) }, by, text(row.p_id), { version: num(row.version) || 1, items }, { summary: `Ảnh từ Fanpage (${items.length} ảnh)` });
		} catch (error) {
			const said = friendly(error, token, "Chưa đưa được ảnh vào thư viện ảnh của bài. Lượt sau sẽ thử lại.");
			// This person may not touch galleries: the photos wait for a run by somebody who may.
			if (error instanceof ApiError && error.status === 403) notes.push(`Chưa đưa được ảnh vào thư viện ảnh của bài: ${said}`);
			else if (error instanceof ApiError) await done(`Chưa đưa được ảnh vào thư viện ảnh của bài: ${said}`).run();
			else notes.push(said);
		}
	}
}

// ------------------------------------------------------------------ reading runs

export type RunRow = Counts & { id: string; mode: RunMode; status: RunStatus; message: string; startedAt: string; finishedAt: string | null; userName: string };

export async function listRuns(ctx: AuthContext, limit = 10): Promise<RunRow[]> {
	const { results } = await ctx.db.prepare("SELECT r.*, COALESCE(u.name, '') AS user_name FROM facebook_run r LEFT JOIN user u ON u.id = r.user_id ORDER BY r.started_at DESC, r.id DESC LIMIT ?").bind(limit).all();
	const now = ctx.now().toISOString();
	return results.map((row: Row) => {
		const dead = text(row.status) === "running" && text(row.expires_at) <= now;
		return {
			id: text(row.id),
			mode: text(row.mode) === "auto" ? "auto" : "manual",
			status: dead ? "error" : (text(row.status) as RunStatus),
			message: dead ? INTERRUPTED : text(row.message),
			scanned: num(row.scanned),
			found: num(row.found),
			created: num(row.created),
			existing: num(row.existing),
			failed: num(row.failed),
			startedAt: text(row.started_at),
			finishedAt: text(row.finished_at) || null,
			userName: text(row.user_name),
		};
	});
}

/** Facebook refused the token, and neither a run that went well nor a new token has come since. */
export async function accessAlert(db: AdminDb, config: SyncConfig): Promise<{ message: string; at: string } | null> {
	const last = await db.prepare("SELECT reason, message, started_at FROM facebook_run WHERE status IN ('ok', 'partial') OR reason <> '' ORDER BY started_at DESC, id DESC LIMIT 1").first();
	return last && text(last.reason) && text(last.started_at) >= config.tokenAt ? { message: text(last.message), at: text(last.started_at) } : null;
}
