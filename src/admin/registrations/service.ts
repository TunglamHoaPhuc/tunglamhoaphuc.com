// CK-01.2: the registrations of the courses, for the screen "Đăng ký khóa tu". Personal data: whoever looks at a list, exports it or deletes a row is
// written to the activity log, and the log says how many and of which course, never who.
import { z } from "zod";
import type { AuthContext, Authed } from "../auth/service";
import { num, text, type AdminStmt, type Row } from "../db";
import { ApiError, notFound } from "../http/errors";
import { likeWord, type Page } from "../http/paging";
import { loadSmtp } from "../mail/smtp";
import { auditStatement, type AuditEntry } from "../audit/log";
import { audit, invalid, isUniqueError, stamp, vietnamParts } from "../ops/common";
import { can } from "../rbac/check";
import { CONFIG_KEY, configInput, readConfig, type RegistrationConfig } from "./config";
import { BOM, csvLine, phoneText } from "./csv";
import { templateProblem } from "./template";

export const STATUSES = ["new", "confirmed", "cancelled"] as const;
export type RegistrationStatus = (typeof STATUSES)[number];
export const STATUS_LABEL: Record<RegistrationStatus, string> = { new: "Mới", confirmed: "Đã xác nhận", cancelled: "Đã hủy" };

export const filterInput = z.object({
	eventId: z.string().trim().max(120).default(""),
	status: z.enum(["", ...STATUSES]).default(""),
	q: z.string().trim().max(100).default(""),
});
export const searchInput = filterInput.extend({ page: z.number().int().min(1).default(1), pageSize: z.number().int().min(1).max(100).default(30) });
export const statusInput = z.object({ status: z.enum(STATUSES), version: z.number().int().min(1) });
export type Filter = z.infer<typeof filterInput>;

export type RegistrationItem = {
	id: number;
	code: string;
	eventId: string;
	eventTitle: string;
	eventDate: string;
	fullName: string;
	dharmaName: string;
	phone: string;
	email: string;
	participants: number;
	note: string;
	status: RegistrationStatus;
	createdAt: string;
	version: number;
	/** The reminder mail: "" when none was sent. */
	reminder: "" | "claimed" | "sent" | "failed" | "unknown";
};

const SELECT = `SELECT r.*, e.title AS event_title, e.start_date AS event_date, m.status AS reminder_status
	FROM registration r JOIN calendar_event e ON e.id = r.event_id LEFT JOIN registration_reminder m ON m.registration_id = r.id`;

const toItem = (row: Row): RegistrationItem => ({
	id: num(row.id),
	code: text(row.code),
	eventId: text(row.event_id),
	eventTitle: text(row.event_title),
	eventDate: text(row.event_date),
	fullName: text(row.full_name),
	dharmaName: text(row.dharma_name),
	phone: text(row.phone),
	email: text(row.email),
	participants: num(row.participants) || 1,
	note: text(row.note),
	status: (STATUSES as readonly string[]).includes(text(row.status)) ? (text(row.status) as RegistrationStatus) : "new",
	createdAt: text(row.created_at),
	version: num(row.version) || 1,
	reminder: text(row.reminder_status) as RegistrationItem["reminder"],
});

function whereOf(filter: Filter): { sql: string; args: unknown[] } {
	const where = ["1 = 1"];
	const args: unknown[] = [];
	if (filter.eventId) {
		where.push("r.event_id = ?");
		args.push(filter.eventId);
	}
	if (filter.status) {
		where.push("r.status = ?");
		args.push(filter.status);
	}
	if (filter.q) {
		const q = filter.q.normalize("NFC");
		// SQLite's LIKE folds the case of ASCII only: "đặng" would miss "Đặng", so the usual spellings are asked for.
		const spellings = [...new Set([q, q.toLocaleLowerCase("vi"), q.toLocaleUpperCase("vi"), q.toLocaleLowerCase("vi").replace(/(^|\s)\p{L}/gu, (first) => first.toLocaleUpperCase("vi"))])];
		const either: string[] = [];
		for (const spelling of spellings) {
			either.push("r.full_name LIKE ? ESCAPE '\\'", "r.dharma_name LIKE ? ESCAPE '\\'");
			args.push(likeWord(spelling), likeWord(spelling));
		}
		either.push("r.code LIKE ? ESCAPE '\\'", "r.email LIKE ? ESCAPE '\\'");
		args.push(likeWord(q), likeWord(q));
		const digits = q.replace(/[\s.()-]/g, "").replace(/^\+?84(?=\d)/, "0");
		if (/^\d{3,}$/.test(digits)) {
			either.push("r.phone_key LIKE ?");
			args.push(likeWord(digits));
		}
		where.push(`(${either.join(" OR ")})`);
	}
	return { sql: where.join(" AND "), args };
}

/** What the log says about a filter: not the words searched for, which are somebody's name or number. */
const filterNote = (filter: Filter) => ({ event: filter.eventId || "tất cả", status: filter.status || "tất cả", withSearch: !!filter.q });

/** The changed-row count of one statement of a batch, on D1 and on node:sqlite. */
const changesOf = (result: unknown): number => {
	const value = result as { meta?: { changes?: number }; changes?: number | bigint } | undefined;
	return Number(value?.meta?.changes ?? value?.changes ?? 0);
};

const auditWhen = (ctx: AuthContext, by: Authed, entry: Pick<AuditEntry, "action" | "entityType" | "entityId" | "before" | "after">, when: { sql: string; args: unknown[] }): AdminStmt =>
	auditStatement(ctx.db, { ...entry, userId: by.user.id, userEmail: by.user.email, ip: ctx.ip, userAgent: ctx.userAgent }, ctx.now(), when);

// ------------------------------------------------------------------ reading

/** The courses to choose from: those that have registrations, those open for them, and those still to come. */
export async function options(ctx: AuthContext) {
	const { results } = await ctx.db
		.prepare(
			`SELECT e.id, e.title, e.start_date, e.end_date, e.registration_status, e.status, e.deleted_at,
				(SELECT COUNT(*) FROM registration r WHERE r.event_id = e.id AND r.status <> 'cancelled') AS total,
				(SELECT COALESCE(SUM(r.participants), 0) FROM registration r WHERE r.event_id = e.id AND r.status <> 'cancelled') AS people
			 FROM calendar_event e
			 WHERE EXISTS (SELECT 1 FROM registration r WHERE r.event_id = e.id) OR (e.deleted_at IS NULL AND e.end_date >= ?)
			 ORDER BY e.start_date DESC, e.id`,
		)
		.bind(vietnamParts(ctx.now()).date)
		.all();
	return {
		events: results.map((row) => ({
			id: text(row.id),
			title: text(row.title),
			startDate: text(row.start_date),
			endDate: text(row.end_date),
			open: row.registration_status === "open" && row.status === "published" && !row.deleted_at,
			registrations: num(row.total),
			people: num(row.people),
		})),
	};
}

export async function search(ctx: AuthContext, by: Authed, filter: Filter, page: Page): Promise<{ rows: RegistrationItem[]; total: number }> {
	const where = whereOf(filter);
	const total = num((await ctx.db.prepare(`SELECT COUNT(*) AS n FROM registration r WHERE ${where.sql}`).bind(...where.args).first())?.n);
	const { results } = await ctx.db.prepare(`${SELECT} WHERE ${where.sql} ORDER BY r.created_at DESC, r.id DESC LIMIT ? OFFSET ?`).bind(...where.args, page.pageSize, page.offset).all();
	if (results.length) await audit(ctx, by, { action: "registration.list", entityType: "registration", entityId: filter.eventId || "danh-sach", after: { ...filterNote(filter), page: page.page, shown: results.length, total } }).run();
	return { rows: results.map(toItem), total };
}

const HEADER = ["Mã đăng ký", "Khóa tu", "Ngày bắt đầu", "Họ tên", "Pháp danh", "Điện thoại", "Email", "Số người", "Ghi chú", "Trạng thái", "Đăng ký lúc"];
const dayVn = (iso: string) => iso.split("-").reverse().join("/");

/** The whole filtered list as the text of a CSV file; the screen saves it. In JSON like every other answer, so the usual checks and headers apply. */
export async function exportCsv(ctx: AuthContext, by: Authed, filter: Filter): Promise<{ filename: string; csv: string; count: number }> {
	const where = whereOf(filter);
	let out = BOM + csvLine(HEADER);
	let after = 0;
	let count = 0;
	for (;;) {
		const { results } = await ctx.db.prepare(`${SELECT} WHERE ${where.sql} AND r.id > ? ORDER BY r.id LIMIT 500`).bind(...where.args, after).all();
		for (const item of results.map(toItem)) {
			const made = vietnamParts(new Date(item.createdAt));
			out += csvLine([item.code, item.eventTitle, dayVn(item.eventDate), item.fullName, item.dharmaName, phoneText(item.phone), item.email, item.participants, item.note, STATUS_LABEL[item.status], `${dayVn(made.date)} ${made.time.slice(0, 2)}:${made.time.slice(2)}`]);
			after = item.id;
		}
		count += results.length;
		if (results.length < 500) break;
	}
	await audit(ctx, by, { action: "registration.export", entityType: "registration", entityId: filter.eventId || "danh-sach", after: { ...filterNote(filter), count } }).run();
	return { filename: `dang-ky-khoa-tu-${vietnamParts(ctx.now()).date}.csv`, csv: out, count };
}

// ------------------------------------------------------------------ changing

const stale = () => new ApiError(409, "conflict", "Người khác vừa sửa đăng ký này. Hãy tải lại danh sách rồi làm tiếp.");
const idOf = (raw: string) => (/^\d{1,15}$/.test(raw) ? Number(raw) : 0);

async function find(ctx: AuthContext, raw: string): Promise<RegistrationItem> {
	const row = await ctx.db.prepare(`${SELECT} WHERE r.id = ?`).bind(idOf(raw)).first();
	if (!row) throw notFound("Đăng ký");
	return toItem(row);
}

export async function setStatus(ctx: AuthContext, by: Authed, raw: string, input: z.infer<typeof statusInput>): Promise<RegistrationItem> {
	const item = await find(ctx, raw);
	if (item.version !== input.version) throw stale();
	if (item.status === input.status) return item;
	try {
		const done = await ctx.db.batch([
			auditWhen(ctx, by, { action: "registration.status", entityType: "registration", entityId: String(item.id), before: { status: item.status }, after: { status: input.status, event: item.eventId } }, { sql: "EXISTS (SELECT 1 FROM registration WHERE id = ? AND version = ?)", args: [item.id, input.version] }),
			ctx.db.prepare("UPDATE registration SET status = ?, version = version + 1, updated_at = ? WHERE id = ? AND version = ?").bind(input.status, stamp(ctx), item.id, input.version),
		]);
		if (!changesOf(done[1])) throw stale();
	} catch (error) {
		// Cancelled, then the person signed up again: the same phone may have only one live registration in a course.
		if (isUniqueError(error)) throw new ApiError(409, "duplicate", "Số điện thoại này đã có một đăng ký khác còn hiệu lực trong cùng khóa.");
		throw error;
	}
	return find(ctx, raw);
}

/** Removes a registration for good, at the person's request. The log keeps its number and its course, nothing of theirs. */
export async function remove(ctx: AuthContext, by: Authed, raw: string): Promise<null> {
	const item = await find(ctx, raw);
	const done = await ctx.db.batch([
		auditWhen(ctx, by, { action: "registration.delete", entityType: "registration", entityId: String(item.id), after: { event: item.eventId, status: item.status } }, { sql: "EXISTS (SELECT 1 FROM registration WHERE id = ?)", args: [item.id] }),
		ctx.db.prepare("DELETE FROM registration_reminder WHERE registration_id = ?").bind(item.id),
		ctx.db.prepare("DELETE FROM registration WHERE id = ?").bind(item.id),
	]);
	if (!changesOf(done[2])) throw notFound("Đăng ký");
	return null;
}

// ------------------------------------------------------------------ settings

export type ConfigView = RegistrationConfig & { smtpReady: boolean; canEdit: boolean };

export async function getConfig(ctx: AuthContext, by: Authed): Promise<ConfigView> {
	const smtp = await loadSmtp(ctx.db, ctx.env.ADMIN_ENC_KEY);
	return { ...(await readConfig(ctx.db)), smtpReady: !!smtp, canEdit: can(by.permissions, "registrations", "publish") };
}

export async function putConfig(ctx: AuthContext, by: Authed, input: z.infer<typeof configInput>): Promise<ConfigView> {
	const before = await readConfig(ctx.db);
	const conflict = () => new ApiError(409, "conflict", "Người khác vừa sửa cấu hình này. Hãy tải lại trang rồi sửa tiếp.");
	if (before.version !== input.version) throw conflict();
	const subjectProblem = templateProblem(input.reminder.subject, false);
	if (subjectProblem) throw invalid("reminder.subject", subjectProblem);
	const bodyProblem = templateProblem(input.reminder.body, true);
	if (bodyProblem) throw invalid("reminder.body", bodyProblem);
	if (input.reminder.enabled && !(await loadSmtp(ctx.db, ctx.env.ADMIN_ENC_KEY))) throw invalid("reminder.enabled", "Chưa bật được: chưa cấu hình máy chủ thư ở màn Cấu hình hệ thống.");
	const after: RegistrationConfig = { days: input.days, reminder: input.reminder, version: input.version + 1 };
	const same = { sql: "COALESCE((SELECT json_extract(value, '$.version') FROM setting WHERE key = ?), 0) = ?", args: [CONFIG_KEY, input.version] };
	const done = await ctx.db.batch([
		auditWhen(ctx, by, { action: "registration.config", entityType: "setting", entityId: CONFIG_KEY, before, after }, same),
		ctx.db.prepare(`INSERT INTO setting (key, value) SELECT ?, ? WHERE ${same.sql} ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(CONFIG_KEY, JSON.stringify(after), ...same.args),
	]);
	if (!changesOf(done[1])) throw conflict();
	return getConfig(ctx, by);
}
