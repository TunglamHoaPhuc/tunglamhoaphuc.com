// The settings of the Fanpage sync (RV-20.8), in one row of `setting` of its own ("facebook.sync"). Off until the owner has a Page and its
// access token: missing or damaged values mean "off". The token is sealed with ADMIN_ENC_KEY like the mail password (src/admin/ops/settings.ts);
// neither the clear nor the sealed text goes to a screen, to the activity log or to a backup.
import { auditStatement } from "../audit/log";
import type { AuthContext, Authed } from "../auth/service";
import { decryptSecret, encryptSecret } from "../crypto";
import type { AdminDb } from "../db";
import { ApiError } from "../http/errors";
import { json } from "../special/common";

export const CONFIG_KEY = "facebook.sync";
export const NO_TOKEN = "Chưa có mã truy cập Trang nên chưa đồng bộ được. Hãy nhập mã Trang và mã truy cập trong phần Cấu hình.";

export type SyncConfig = {
	version: number;
	/** The main switch: off, nothing runs, by hand or by itself, and a run on its way stops. */
	enabled: boolean;
	/** The hourly run. */
	auto: boolean;
	/** Who switched the hourly run on: its drafts are made in that person's name and with that person's rights. */
	autoBy: string | null;
	pageId: string;
	/** The Page access token, sealed. */
	tokenEnc: string;
	/** When the token was last put in: a warning about an older one no longer holds. */
	tokenAt: string;
};
/** What the screen gets. */
export type ConfigView = Pick<SyncConfig, "version" | "enabled" | "auto" | "pageId" | "tokenAt"> & { tokenSet: boolean; ready: boolean };

const PAGE_ID = /^\d{5,25}$/;
/** Printable ASCII without spaces: it travels in a header. */
const TOKEN = /^[\x21-\x7e]{20,1000}$/;

/** The number of a Page, or an address of the Page that holds it. */
export function pageIdOf(value: string): string | null {
	const text = value.trim();
	const id = /^https?:\/\/(?:www\.|m\.)?facebook\.com\/(?:profile\.php\?(?:[^#\s]*&)?id=|(?:people|pages)\/[^/?#\s]+\/)(\d+)/i.exec(text)?.[1] ?? text;
	return PAGE_ID.test(id) ? id : null;
}

export async function readConfig(db: AdminDb): Promise<SyncConfig> {
	const row = await db.prepare("SELECT value FROM setting WHERE key = ?").bind(CONFIG_KEY).first();
	const saved = json<Partial<Record<keyof SyncConfig, unknown>> | null>(row?.value, null) ?? {};
	const words = (value: unknown) => (typeof value === "string" ? value : "");
	return {
		version: typeof saved.version === "number" ? saved.version : 0,
		enabled: saved.enabled === true,
		auto: saved.auto === true,
		autoBy: words(saved.autoBy) || null,
		pageId: PAGE_ID.test(words(saved.pageId)) ? words(saved.pageId) : "",
		tokenEnc: words(saved.tokenEnc),
		tokenAt: words(saved.tokenAt),
	};
}

export const isReady = (config: SyncConfig): boolean => !!config.pageId && !!config.tokenEnc;
export const viewOf = (config: SyncConfig): ConfigView => ({ version: config.version, enabled: config.enabled, auto: config.auto, pageId: config.pageId, tokenAt: config.tokenAt, tokenSet: !!config.tokenEnc, ready: isReady(config) });

/** Null when it cannot be opened any more (ADMIN_ENC_KEY was changed, or the row is damaged). */
export const openToken = (config: SyncConfig, key: string): Promise<string | null> => decryptSecret(config.tokenEnc, key).catch(() => null);

export type ConfigPatch = { enabled?: boolean; auto?: boolean; pageId?: string; /** Absent or empty: keep the stored one. */ token?: string };

export async function saveConfig(ctx: AuthContext, by: Authed, version: number, patch: ConfigPatch): Promise<ConfigView> {
	const before = await readConfig(ctx.db);
	const conflict = () => new ApiError(409, "conflict", "Người khác vừa đổi cấu hình này. Hãy tải lại trang rồi sửa tiếp.");
	if (before.version !== version) throw conflict();
	const fields: Record<string, string> = {};
	const next: SyncConfig = { ...before, version: version + 1 };
	const token = patch.token?.trim() ?? "";
	if (token) {
		if (TOKEN.test(token)) {
			next.tokenEnc = await encryptSecret(token, ctx.env.ADMIN_ENC_KEY);
			next.tokenAt = ctx.now().toISOString();
		} else fields.token = "Mã truy cập chưa đúng. Hãy chép lại cả chuỗi, không có dấu cách hay xuống dòng.";
	}
	if (patch.pageId !== undefined) {
		const id = pageIdOf(patch.pageId);
		if (!id) fields.pageId = "Nhập mã Trang gồm toàn chữ số.";
		else {
			next.pageId = id;
			// A token belongs to one Page: another Page must not inherit it.
			if (before.tokenEnc && before.pageId && id !== before.pageId && !token) fields.token = "Nhập mã truy cập của Trang mới khi đổi mã Trang.";
		}
	}
	if (patch.auto !== undefined) {
		next.auto = patch.auto;
		if (!patch.auto) next.autoBy = null;
		else if (!before.auto || !before.autoBy) next.autoBy = by.user.id;
	}
	if (patch.enabled !== undefined) next.enabled = patch.enabled;
	if (Object.keys(fields).length) throw new ApiError(400, "invalid_input", "Cấu hình chưa hợp lệ.", fields);
	if (patch.enabled && !isReady(next)) throw new ApiError(409, "no_token", NO_TOKEN);

	const value = JSON.stringify(next);
	const changed = (Object.keys(next) as (keyof SyncConfig)[]).filter((key) => key !== "version" && before[key] !== next[key]);
	if (!changed.length) return viewOf(before);
	const pick = (from: SyncConfig) => Object.fromEntries(changed.filter((key) => key !== "tokenEnc" && key !== "tokenAt").map((key) => [key, from[key]]));
	await ctx.db.batch([
		ctx.db
			.prepare("INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value WHERE CASE WHEN json_valid(setting.value) THEN COALESCE(json_extract(setting.value, '$.version'), 0) ELSE 0 END = ?")
			.bind(CONFIG_KEY, value, version),
		// Written only when the row is ours now: somebody who saved at the same moment leaves no entry of ours.
		auditStatement(
			ctx.db,
			{ userId: by.user.id, userEmail: by.user.email, ip: ctx.ip, userAgent: ctx.userAgent, action: "facebook.config", entityType: "setting", entityId: CONFIG_KEY, before: pick(before), after: { ...pick(next), changedToken: !!token } },
			ctx.now(),
			{ sql: "EXISTS (SELECT 1 FROM setting WHERE key = ? AND value = ?)", args: [CONFIG_KEY, value] },
		),
	]);
	const stored = await readConfig(ctx.db);
	if (JSON.stringify(stored) !== value) throw conflict();
	return viewOf(stored);
}
