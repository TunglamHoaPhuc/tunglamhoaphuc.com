// The question assistant of the public site (RV-03.5): on or off, and how many questions a day it may answer. Kept in one setting key of its
// own; the public site (branch v3, src/lib/tro-ly/settings.ts) reads the same key with the same limits and treats anything else as "off".
// Today's count comes from `assistant_usage`, which only the public site writes.
import { z } from "zod";
import type { AuthContext, Authed } from "../auth/service";
import { num, text } from "../db";
import { ApiError } from "../http/errors";
import { audit } from "../ops/common";
import { getSetting } from "../ops/store";

export const ASSISTANT_KEY = "tro-ly-ai.cau-hinh";

/**
 * One question costs at most about 28.4 neurons with the model in use (2,500 tokens in, 400 out; 5,500 and 36,400 neurons per million tokens,
 * Cloudflare's price page read on 25/12/2026). Cloudflare gives 10,000 neurons a day free, shared with the page Tiếng Tạng: 100 questions
 * use 2,840, and 300 use 8,520, which is why the screen accepts no more.
 */
export const DEFAULT_DAILY_CAP = 100;
export const MAX_DAILY_CAP = 300;

const CAP_MESSAGE = `Nhập số nguyên từ 1 đến ${MAX_DAILY_CAP}.`;
export const assistantSchema = z.object({
	on: z.boolean({ message: "Chọn bật hoặc tắt." }),
	dailyCap: z.number({ message: CAP_MESSAGE }).int(CAP_MESSAGE).min(1, CAP_MESSAGE).max(MAX_DAILY_CAP, CAP_MESSAGE),
	/** The version the form was opened with (0: never saved). */
	version: z.number().int().min(0),
});

export type AssistantScreen = { on: boolean; dailyCap: number; version: number; /** Questions answered today (UTC day). */ usedToday: number; maxDailyCap: number };

type Stored = { on: boolean; dailyCap: number; version: number };

async function read(ctx: AuthContext): Promise<Stored> {
	const stored = (await getSetting<Partial<Stored>>(ctx.db, ASSISTANT_KEY)) ?? {};
	const cap = num(stored.dailyCap);
	return { on: stored.on === true, dailyCap: Number.isInteger(cap) && cap >= 1 ? Math.min(cap, MAX_DAILY_CAP) : DEFAULT_DAILY_CAP, version: num(stored.version) };
}

/** Cloudflare counts the free part of a day in UTC, so does the public site: the count starts again at 7:00 in Vietnam. */
const today = (ctx: AuthContext) => ctx.now().toISOString().slice(0, 10);

export async function getAssistant(ctx: AuthContext): Promise<AssistantScreen> {
	const [stored, row] = await Promise.all([read(ctx), ctx.db.prepare("SELECT asked FROM assistant_usage WHERE day = ?").bind(today(ctx)).first()]);
	return { ...stored, usedToday: num(row?.asked), maxDailyCap: MAX_DAILY_CAP };
}

const stale = () => new ApiError(409, "conflict", "Người khác vừa sửa cấu hình này. Hãy tải lại trang rồi sửa tiếp.");

export async function putAssistant(ctx: AuthContext, by: Authed, input: z.infer<typeof assistantSchema>): Promise<AssistantScreen> {
	const before = await read(ctx);
	if (before.version !== input.version) throw stale();
	const after: Stored = { on: input.on, dailyCap: input.dailyCap, version: before.version + 1 };
	try {
		await ctx.db.batch([
			// Saved by somebody else since the read above: the value would be NULL, which the column refuses, and the whole batch is undone.
			ctx.db
				.prepare("INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = CASE WHEN coalesce(json_extract(setting.value, '$.version'), 0) = ? THEN excluded.value END")
				.bind(ASSISTANT_KEY, JSON.stringify(after), before.version),
			audit(ctx, by, { action: "assistant.update", entityType: "setting", entityId: ASSISTANT_KEY, before: { on: before.on, dailyCap: before.dailyCap }, after: { on: after.on, dailyCap: after.dailyCap } }),
		]);
	} catch (error) {
		if (/NOT NULL/i.test(text((error as Error)?.message))) throw stale();
		throw error;
	}
	return getAssistant(ctx);
}
