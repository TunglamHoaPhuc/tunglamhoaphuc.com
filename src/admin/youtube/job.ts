// The hourly run. It works in the name, and with the present rights, of the person who switched it on: an account that is locked, removed or
// has lost the right to write posts stops it, and nobody's rights are borrowed. With the switch off (the default) it does nothing.
import type { AuthContext, Authed } from "../auth/service";
import { num, text, type AdminEnv } from "../db";
import { newId } from "../ids";
import { r2Store, type R2Like } from "../media/store";
import { can, loadPermissions } from "../rbac/check";
import { readConfig } from "./config";
import { closeDeadRuns, missingTable, runSync, type RunResult } from "./sync";

/** The bindings as a scheduled run gets them: any of them may be missing. */
type Env = Partial<AdminEnv> & Record<string, unknown>;

const NO_ACTOR = "Không chạy tự động được: tài khoản đã bật chế độ này bị khóa, đã xóa hoặc không còn quyền. Hãy tắt rồi bật lại bằng tài khoản khác.";

async function actorOf(ctx: AuthContext, userId: string | null): Promise<Authed | null> {
	const row = userId ? await ctx.db.prepare("SELECT u.id, u.email, u.name, u.role_id, u.must_change_password, r.name AS role_name FROM user u LEFT JOIN role r ON r.id = u.role_id WHERE u.id = ? AND u.deleted_at IS NULL AND u.locked_at IS NULL").bind(userId).first() : null;
	if (!row) return null;
	const roleId = text(row.role_id) || null;
	const permissions = await loadPermissions(ctx.db, roleId);
	if (!can(permissions, "youtubeSync", "create") || !can(permissions, "posts", "create")) return null;
	return {
		user: { id: text(row.id), email: text(row.email), name: text(row.name), roleId, roleName: text(row.role_name), mustChangePassword: num(row.must_change_password) === 1 },
		session: { id: "", mfaPassed: true, createdAt: "" },
		permissions,
	};
}

/** Null when there was nothing to do: switched off, another run on its way, or the tables are not there yet. */
export async function runYoutubeJob(env: Env, now: Date): Promise<RunResult | null> {
	if (!env.DB) return null;
	// The clock of a run moves on from the time the schedule gave: its lock is renewed by it.
	const started = Date.now();
	const ctx: AuthContext = { db: env.DB, env: env as AdminEnv, now: () => new Date(now.getTime() + Date.now() - started), ip: "", userAgent: "Đồng bộ YouTube tự động" };
	try {
		const config = await readConfig(ctx.db);
		if (!config.enabled || !config.auto) return null;
		const by = await actorOf(ctx, config.autoBy);
		if (by) return await runSync(ctx, by, env.MEDIA ? r2Store(env.MEDIA as R2Like) : undefined, "auto");
		// Said on the screen, once: the same message is not written again every hour.
		const last = await ctx.db.prepare("SELECT message FROM youtube_run ORDER BY started_at DESC, id DESC LIMIT 1").first();
		if (text(last?.message) !== NO_ACTOR) {
			const at = now.toISOString();
			await ctx.db.batch([
				closeDeadRuns(ctx.db, at),
				ctx.db.prepare("INSERT INTO youtube_run (id, mode, status, message, started_at, expires_at, finished_at) VALUES (?, 'auto', 'error', ?, ?, ?, ?)").bind(newId("ytrun", now.getTime()), NO_ACTOR, at, at, at),
			]);
		}
		return null;
	} catch (error) {
		if (missingTable(error)) return null;
		if (error && typeof error === "object" && (error as { code?: unknown }).code === "already_running") return null;
		throw error;
	}
}

/** For the list of scheduled jobs (src/admin/cron/jobs.ts): once an hour, so cloudflare.config.ts needs a trigger with this schedule. */
export const youtubeJob = {
	name: "youtube-sync",
	cron: "0 * * * *",
	run: async (env: Env, now: Date): Promise<void> => void (await runYoutubeJob(env, now)),
};
