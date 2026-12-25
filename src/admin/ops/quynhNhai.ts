// The footer links of Quỳnh Nhai Cam Lộ Tự (RV-11.3), in a setting of their own: `site.info` stays the temple's own details.
// An empty address shows nothing on the public site.
import { z } from "zod";
import type { AuthContext, Authed } from "../auth/service";
import { text } from "../db";
import { ApiError } from "../http/errors";
import { audit } from "./common";
import { getSetting } from "./store";

const KEY = "site.quynh-nhai";

function isHttps(value: string): boolean {
	if (!/^https:\/\/[^\s<>"'\\]+$/i.test(value)) return false;
	try {
		const { hostname, username, password } = new URL(value);
		return !!hostname && !username && !password;
	} catch {
		return false;
	}
}
const link = z
	.string()
	.trim()
	.max(500, "Địa chỉ quá dài.")
	.refine((value) => value === "" || isHttps(value), "Địa chỉ phải đầy đủ và bắt đầu bằng https://")
	.default("");

export const quynhNhaiSchema = z.object({ facebook: link, website: link, version: z.number().int().min(0) });
export type QuynhNhaiInput = z.infer<typeof quynhNhaiSchema>;

export async function readQuynhNhai(ctx: Pick<AuthContext, "db">): Promise<QuynhNhaiInput> {
	const stored = (await getSetting<Partial<QuynhNhaiInput> | null>(ctx.db, KEY)) ?? {};
	const line = (value: unknown) => (typeof value === "string" ? text(value) : "");
	return { facebook: line(stored.facebook), website: line(stored.website), version: typeof stored.version === "number" ? Math.trunc(stored.version) : 0 };
}

export async function writeQuynhNhai(ctx: AuthContext, by: Authed, input: QuynhNhaiInput): Promise<QuynhNhaiInput> {
	const before = await readQuynhNhai(ctx);
	const after = { ...input, version: input.version + 1 };
	// `setting` has no version column, so the version lives in the value. When it is no longer the one that was read, the new value is NULL,
	// the column refuses it and the whole batch, audit entry included, is undone.
	const put = ctx.db
		.prepare(
			`INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value =
			CASE WHEN (CASE WHEN json_valid(setting.value) THEN coalesce(CAST(json_extract(setting.value, '$.version') AS INTEGER), 0) ELSE 0 END) = ? THEN excluded.value END`,
		)
		.bind(KEY, JSON.stringify(after), input.version);
	try {
		await ctx.db.batch([put, audit(ctx, by, { action: "settings.quynh_nhai_update", entityType: "setting", entityId: KEY, before, after })]);
	} catch (error) {
		if (/NOT NULL constraint failed: setting\.value/i.test(error instanceof Error ? error.message : String(error))) {
			throw new ApiError(409, "conflict", "Người khác vừa sửa mục này. Hãy tải lại trang rồi sửa tiếp.");
		}
		throw error;
	}
	return readQuynhNhai(ctx);
}
