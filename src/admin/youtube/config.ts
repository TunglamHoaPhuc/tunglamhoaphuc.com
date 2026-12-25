// The settings of the sync, in one row of `setting` of its own ("youtube.sync"). Missing or damaged values fall back to the defaults:
// the sync may be run by hand, nothing runs by itself, Shorts are left out.
import { auditStatement } from "../audit/log";
import type { AuthContext, Authed } from "../auth/service";
import type { AdminDb } from "../db";
import { ApiError } from "../http/errors";
import { json } from "../special/common";

export const CONFIG_KEY = "youtube.sync";
/** @tunglamhoaphuc, read from the channel's own page on 25/12/2026. */
export const DEFAULT_CHANNEL_ID = "UCFLExu5JEuCT0k5AVEK_L2A";
export const MAX_PLAYLISTS = 10;

export type SyncConfig = {
	version: number;
	/** The main switch: off, nothing runs, by hand or by itself, and a run on its way stops. */
	enabled: boolean;
	/** The hourly run. */
	auto: boolean;
	/** Who switched the hourly run on: its drafts are made in that person's name and with that person's rights. */
	autoBy: string | null;
	shorts: boolean;
	channelId: string;
	playlists: string[];
};

const DEFAULTS: SyncConfig = { version: 0, enabled: true, auto: false, autoBy: null, shorts: false, channelId: DEFAULT_CHANNEL_ID, playlists: [] };

const CHANNEL = /^UC[A-Za-z0-9_-]{22}$/;
const PLAYLIST = /^(?:PL|UU|FL|OL)[A-Za-z0-9_-]{10,60}$/;

/** A channel id, or the address of the channel that holds it. */
export function channelIdOf(value: string): string | null {
	const text = value.trim();
	const id = /^https?:\/\/(?:www\.|m\.)?youtube\.com\/channel\/([^/?#]+)/i.exec(text)?.[1] ?? text;
	return CHANNEL.test(id) ? id : null;
}

/** A playlist id, or the address of the playlist (or of a video opened from it). */
export function playlistIdOf(value: string): string | null {
	const text = value.trim();
	const id = /^https?:\/\/(?:www\.|m\.)?(?:youtube\.com|youtu\.be)\/[^\s#]*[?&]list=([^&#\s]+)/i.exec(text)?.[1] ?? text;
	return PLAYLIST.test(id) ? id : null;
}

export async function readConfig(db: AdminDb): Promise<SyncConfig> {
	const row = await db.prepare("SELECT value FROM setting WHERE key = ?").bind(CONFIG_KEY).first();
	const saved = json<Partial<Record<keyof SyncConfig, unknown>> | null>(row?.value, null) ?? {};
	return {
		version: typeof saved.version === "number" ? saved.version : 0,
		// Anything but a plain "true" in a row that exists keeps the sync still.
		enabled: row ? saved.enabled === true : DEFAULTS.enabled,
		auto: saved.auto === true,
		autoBy: typeof saved.autoBy === "string" && saved.autoBy ? saved.autoBy : null,
		shorts: saved.shorts === true,
		channelId: typeof saved.channelId === "string" && CHANNEL.test(saved.channelId) ? saved.channelId : DEFAULTS.channelId,
		playlists: Array.isArray(saved.playlists) ? saved.playlists.filter((id): id is string => typeof id === "string" && PLAYLIST.test(id)).slice(0, MAX_PLAYLISTS) : [],
	};
}

export type ConfigPatch = { enabled?: boolean; auto?: boolean; shorts?: boolean; channelId?: string; playlists?: string[] };

export async function saveConfig(ctx: AuthContext, by: Authed, version: number, patch: ConfigPatch): Promise<SyncConfig> {
	const before = await readConfig(ctx.db);
	const conflict = () => new ApiError(409, "conflict", "Người khác vừa đổi cấu hình này. Hãy tải lại trang rồi sửa tiếp.");
	if (before.version !== version) throw conflict();
	const fields: Record<string, string> = {};
	const next: SyncConfig = { ...before, version: version + 1 };
	if (patch.enabled !== undefined) next.enabled = patch.enabled;
	if (patch.shorts !== undefined) next.shorts = patch.shorts;
	if (patch.auto !== undefined) {
		next.auto = patch.auto;
		if (!patch.auto) next.autoBy = null;
		else if (!before.auto || !before.autoBy) next.autoBy = by.user.id;
	}
	if (patch.channelId !== undefined) {
		const id = channelIdOf(patch.channelId);
		if (id) next.channelId = id;
		else fields.channelId = "Nhập mã kênh gồm 24 ký tự, bắt đầu bằng UC, hoặc địa chỉ có dạng youtube.com/channel/UC…";
	}
	if (patch.playlists !== undefined) {
		const lines = patch.playlists.map((line) => line.trim()).filter(Boolean);
		const wrong = lines.find((line) => !playlistIdOf(line));
		if (wrong) fields.playlists = `Không đọc được playlist "${wrong.slice(0, 80)}". Hãy dán địa chỉ có phần list=… hoặc mã bắt đầu bằng PL.`;
		else {
			next.playlists = [...new Set(lines.map((line) => playlistIdOf(line)!))];
			if (next.playlists.length > MAX_PLAYLISTS) fields.playlists = `Tối đa ${MAX_PLAYLISTS} playlist.`;
		}
	}
	if (Object.keys(fields).length) throw new ApiError(400, "invalid_input", "Cấu hình chưa hợp lệ.", fields);

	const value = JSON.stringify(next);
	const changed = (Object.keys(next) as (keyof SyncConfig)[]).filter((key) => key !== "version" && JSON.stringify(before[key]) !== JSON.stringify(next[key]));
	if (!changed.length) return before;
	const pick = (from: SyncConfig) => Object.fromEntries(changed.map((key) => [key, from[key]]));
	await ctx.db.batch([
		ctx.db
			.prepare("INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value WHERE CASE WHEN json_valid(setting.value) THEN COALESCE(json_extract(setting.value, '$.version'), 0) ELSE 0 END = ?")
			.bind(CONFIG_KEY, value, version),
		// Written only when the row is ours now: somebody who saved at the same moment leaves no entry of ours.
		auditStatement(
			ctx.db,
			{ userId: by.user.id, userEmail: by.user.email, ip: ctx.ip, userAgent: ctx.userAgent, action: "youtube.config", entityType: "setting", entityId: CONFIG_KEY, before: pick(before), after: pick(next) },
			ctx.now(),
			{ sql: "EXISTS (SELECT 1 FROM setting WHERE key = ? AND value = ?)", args: [CONFIG_KEY, value] },
		),
	]);
	const stored = await readConfig(ctx.db);
	if (JSON.stringify(stored) !== value) throw conflict();
	return stored;
}
