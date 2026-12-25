// CK-01: what is no longer needed goes away by itself. A registration is removed for good once the days promised to the person have passed after the
// last day of the course: the number on the form when they signed up, or the number set now when that is smaller. Its reminder row goes with it.
import { auditStatement } from "../audit/log";
import { num, text, type AdminDb } from "../db";
import { vietnamParts } from "../ops/common";
import { readConfig } from "./config";

const CHUNK = 200;

export async function purgeExpired(db: AdminDb, now: Date): Promise<{ removed: number }> {
	const today = vietnamParts(now).date;
	const { days } = await readConfig(db);
	// Nobody signs up after the end of a course, so a row younger than the days promised means that the course has a wrong date (a past year typed by
	// mistake): it stays until somebody corrects the date. The rows are in no backup.
	const expired = `SELECT r.id FROM registration r JOIN calendar_event e ON e.id = r.event_id
		WHERE date(MAX(e.end_date, e.start_date), '+' || MIN(COALESCE(r.retention_days, ?), ?) || ' days') < ?
		AND date(r.created_at, '+7 hours') NOT BETWEEN date(?, '-' || MIN(COALESCE(r.retention_days, ?), ?) || ' days') AND ?`;
	let removed = 0;
	for (;;) {
		const { results } = await db.prepare(`SELECT r.id, r.event_id FROM registration r WHERE r.id IN (${expired} LIMIT ${CHUNK})`).bind(days, days, today, today, days, days, today).all();
		if (!results.length) break;
		const ids = JSON.stringify(results.map((row) => num(row.id)));
		const events = [...new Set(results.map((row) => text(row.event_id)))];
		const still = { sql: "EXISTS (SELECT 1 FROM registration WHERE id IN (SELECT value FROM json_each(?)))", args: [ids] };
		await db.batch([
			auditStatement(db, { userId: null, userEmail: "lịch tự động", action: "registration.expire", entityType: "registration", entityId: today, after: { count: results.length, events }, ip: "", userAgent: "cron" }, now, still),
			db.prepare("DELETE FROM registration_reminder WHERE registration_id IN (SELECT value FROM json_each(?))").bind(ids),
			db.prepare("DELETE FROM registration WHERE id IN (SELECT value FROM json_each(?))").bind(ids),
		]);
		removed += results.length;
	}
	// The salts and counters of days gone by: yesterday's is kept for a form opened before midnight.
	const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
	await db.batch([db.prepare("DELETE FROM registration_salt WHERE day < ?").bind(yesterday), db.prepare("DELETE FROM registration_throttle WHERE day < ?").bind(yesterday)]);
	return { removed };
}
