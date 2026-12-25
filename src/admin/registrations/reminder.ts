// CK-01.4: the reminder mail, two days before a course, once for each registration. The row in `registration_reminder` is taken BEFORE the mail goes
// out and its key is the registration, so a run that is repeated or overlaps another finds the row and sends nothing. When a mail's fate is not
// known the row stays: at most one mail each is worth more than a certain second one.
import { auditStatement } from "../audit/log";
import { num, text, type AdminDb, type Row } from "../db";
import { loadSmtp, type SmtpConfig } from "../mail/smtp";
import { publicSiteUrl } from "@/config/site";
import { vietnamParts } from "../ops/common";
import { readConfig } from "./config";
import type { TimeSlot } from "./eventTime";
import { courseIcs } from "./ics";
import { validAddress, type MailSession, type OpenSession, type RichMail } from "./mailSession";
import { qrMatrix, qrPng, qrTable } from "./qr";
import { DRESS_NOTE, fill, type TemplateValues } from "./template";

/** Days before the course. */
export const DAYS_BEFORE = 2;
/** Mails taken at a time: what a run that dies leaves unsent is at most this many. */
const CHUNK = 5;
/** A run stops taking more after this long (a scheduled Worker gets 15 minutes). */
const BUDGET_MS = 10 * 60_000;

export type ReminderResult = { skipped?: "off" | "smtp"; sent: number; rejected: number; unknown: number; stopped?: boolean };

const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const dayVn = (date: string) => date.split("-").reverse().join("/");
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

function slots(value: unknown): TimeSlot[] {
	try {
		const parsed: unknown = JSON.parse(text(value) || "[]");
		return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item === "object").map((item) => ({ label: text(item.label), time: text(item.time) })) : [];
	} catch {
		return [];
	}
}

/** The mail for one registration (a row of `registration` joined with its event). */
export async function buildReminder(row: Row, template: { subject: string; body: string }, now: Date): Promise<RichMail> {
	const [code, start, end] = [text(row.code), text(row.start_date), text(row.end_date)];
	const times = slots(row.times);
	const url = publicSiteUrl(`/lich-tu-hoc/${encodeURIComponent(text(row.slug))}`);
	const clock = times.flatMap(({ label, time }) => (time?.trim() ? [[label?.trim(), time.trim()].filter(Boolean).join(" ")] : [])).join(", ");
	const values: TemplateValues = {
		ho_ten: text(row.full_name),
		khoa_tu: text(row.title),
		ngay: dayVn(start),
		thoi_gian: [start === end ? dayVn(start) : `${dayVn(start)} đến ${dayVn(end)}`, clock].filter(Boolean).join(", "),
		dia_diem: text(row.location),
		so_nguoi: String(num(row.participants) || 1),
		ma_dang_ky: code,
		y_phuc: DRESS_NOTE,
		luu_y: text(row.notes).trim(),
		trang_khoa_tu: url,
	};
	const body = fill(template.body, values);
	const matrix = await qrMatrix(code);
	const paragraphs = escapeHtml(body)
		.replace(escapeHtml(url), (link) => `<a href="${link}" style="color:#8a4b08">${link}</a>`)
		.split("\n\n")
		.map((part) => `<p style="margin:0 0 16px">${part.replace(/\n/g, "<br>")}</p>`)
		.join("");
	const html = `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"></head><body style="margin:0;padding:0;background:#ffffff"><div style="max-width:560px;margin:0 auto;padding:20px 16px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.6;color:#2a1d14">${paragraphs}${qrTable(matrix)}<p style="margin:8px 0 0;font-size:18px;font-weight:bold;letter-spacing:1px">${escapeHtml(code)}</p></div></body></html>`;
	const event = { id: text(row.event_id), title: values.khoa_tu, startDate: start, endDate: end, times, location: values.dia_diem, notes: values.luu_y, url };
	return {
		to: text(row.email).trim(),
		subject: fill(template.subject, values).replace(/\s+/g, " "),
		text: body,
		html,
		attachments: [
			{ filename: "lich-khoa-tu.ics", mimeType: "text/calendar; charset=utf-8; method=PUBLISH", bytes: new TextEncoder().encode(courseIcs(event, now)) },
			{ filename: "ma-qr-dang-ky.png", mimeType: "image/png", bytes: qrPng(matrix) },
		],
	};
}

/** The public form takes any address: one mailbox gets at most this many reminders for a day, so the form cannot be used to flood somebody. */
const PER_ADDRESS = 5;

const DUE = `r.status IN ('new', 'confirmed') AND r.email <> '' AND e.start_date = ? AND e.status = 'published' AND e.deleted_at IS NULL
	AND (SELECT COUNT(*) FROM registration o JOIN calendar_event oe ON oe.id = o.event_id WHERE o.id < r.id AND o.status IN ('new', 'confirmed') AND lower(trim(o.email)) = lower(trim(r.email)) AND oe.start_date = e.start_date) < ${PER_ADDRESS}`;

/** Takes the next few registrations for this run; an empty list when none is left. One statement, so two runs never take the same one. */
async function claim(db: AdminDb, date: string, now: Date): Promise<number[]> {
	const { results } = await db
		.prepare(
			`INSERT INTO registration_reminder (registration_id, event_date, status, claimed_at)
			 SELECT r.id, e.start_date, 'claimed', ? FROM registration r JOIN calendar_event e ON e.id = r.event_id
			 WHERE ${DUE} AND NOT EXISTS (SELECT 1 FROM registration_reminder x WHERE x.registration_id = r.id)
			 ORDER BY r.id LIMIT ${CHUNK}
			 ON CONFLICT (registration_id) DO NOTHING RETURNING registration_id`,
		)
		.bind(now.toISOString(), date)
		.all();
	return results.map((row) => num(row.registration_id));
}

export async function sendReminders(db: AdminDb, encKey: string, open: OpenSession, now: Date, clock: () => number = Date.now): Promise<ReminderResult> {
	const result: ReminderResult = { sent: 0, rejected: 0, unknown: 0 };
	const { reminder } = await readConfig(db);
	if (!reminder.enabled) return { ...result, skipped: "off" };
	const smtp: SmtpConfig | null = await loadSmtp(db, encKey);
	if (!smtp) return { ...result, skipped: "smtp" };

	const date = addDays(vietnamParts(now).date, DAYS_BEFORE);
	const due = await db.prepare(`SELECT 1 AS yes FROM registration r JOIN calendar_event e ON e.id = r.event_id WHERE ${DUE} AND NOT EXISTS (SELECT 1 FROM registration_reminder x WHERE x.registration_id = r.id) LIMIT 1`).bind(date).first();
	if (!due) return result;

	const began = clock();
	const release = (id: number) => db.prepare("DELETE FROM registration_reminder WHERE registration_id = ? AND status = 'claimed'").bind(id).run();
	const finish = (id: number, status: "sent" | "failed" | "unknown", error = "") =>
		db.prepare("UPDATE registration_reminder SET status = ?, sent_at = ?, attempts = attempts + 1, error = ? WHERE registration_id = ?").bind(status, status === "sent" ? new Date(clock()).toISOString() : null, error, id).run();

	let session: MailSession | null = null;
	try {
		// Connect first: a server that is down or refuses the account must not use up anybody's one mail.
		session = await open(smtp);
		while (clock() - began < BUDGET_MS) {
			const ids = await claim(db, date, now);
			if (!ids.length) break;
			for (const [index, id] of ids.entries()) {
				// Read right before sending: somebody may have cancelled a moment ago.
				const row = await db
					.prepare(`SELECT r.id, r.code, r.full_name, r.email, r.participants, r.event_id, e.title, e.slug, e.start_date, e.end_date, e.times, e.location, e.notes FROM registration r JOIN calendar_event e ON e.id = r.event_id WHERE r.id = ? AND ${DUE}`)
					.bind(id, date)
					.first();
				if (!row) {
					await release(id);
					continue;
				}
				if (!validAddress(text(row.email).trim())) {
					result.rejected++;
					await finish(id, "failed", "address");
					continue;
				}
				if (!session) {
					try {
						session = await open(smtp);
					} catch (error) {
						// These were never handed to the server: give them back, so a later run can still send them.
						for (const left of ids.slice(index)) await release(left);
						throw error;
					}
				}
				const mail = await buildReminder(row, reminder, now);
				const outcome = await session.send(mail);
				if (outcome === "sent") {
					result.sent++;
					await finish(id, "sent");
					continue;
				}
				result[outcome]++;
				await finish(id, outcome === "rejected" ? "failed" : "unknown", outcome === "rejected" ? "refused" : "connection");
				await session.close();
				session = null;
			}
		}
	} catch {
		// No detail in the log or the activity log: the server's words can hold an address.
		result.stopped = true;
	} finally {
		await session?.close();
	}
	await auditStatement(db, { userId: null, userEmail: "lịch tự động", action: "registration.reminder", entityType: "registration", entityId: date, after: result, ip: "", userAgent: "cron" }, now).run();
	return result;
}
