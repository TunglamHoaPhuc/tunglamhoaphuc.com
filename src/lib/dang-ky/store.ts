// CK-01.1: nơi ghi đăng ký vào D1. Ngoài tệp này và src/lib/tro-ly/store.ts (đếm lượt hỏi), V3 chỉ đọc. Ba bảng được ghi: `registration` (một dòng một đăng ký),
// `registration_salt` và `registration_throttle` (migration 0013 của www). Không tệp nào khác được có câu ghi.
//
// Các ràng buộc quan trọng nằm trong chính câu lệnh, không nằm ở bước kiểm trước đó: khóa còn mở (điều kiện của câu INSERT … SELECT), một số
// điện thoại một đăng ký còn hiệu lực trong một khóa (chỉ mục duy nhất), đếm lượt gửi (một câu UPSERT). Gửi đồng thời vì thế không lọt.
import { readEventTime, type TimeSlot } from "@/lib/calendar/event-time";
import type { D1Like } from "@/lib/tlhp-content/sources/d1";
import { CONFIG_KEY, DEFAULT_DAYS, MAX_DAYS, type Registration } from "./rules";
import { confirmCode, dayBefore, randomText, registrationCode, sha256, vietnamDay, type FormToken, type Salt } from "./protect";

export type Course = { id: string; slug: string; title: string; startDate: string; endDate: string; times: TimeSlot[]; location: string };

const str = (value: unknown) => (typeof value === "string" ? value : "");
const run = async (db: D1Like, sql: string, ...args: unknown[]) => (await db.prepare(sql).bind(...args).all<Record<string, unknown>>()).results;

function timesOf(value: unknown): TimeSlot[] {
	try {
		const list: unknown = JSON.parse(str(value) || "[]");
		return Array.isArray(list) ? list.filter((item) => item && typeof item === "object").map((item) => ({ label: str(item.label), time: str(item.time) })) : [];
	} catch {
		return [];
	}
}

const toCourse = (row: Record<string, unknown>): Course => ({
	id: str(row.id),
	slug: str(row.slug),
	title: str(row.title),
	startDate: str(row.start_date),
	endDate: str(row.end_date) || str(row.start_date),
	times: timesOf(row.times),
	location: str(row.location),
});

/** Khóa tu đã kết thúc, theo giờ Việt Nam; chỉ có ngày thì tính hết ngày cuối. */
export function courseEnded({ startDate, endDate, times }: Course, now: Date): boolean {
	const time = readEventTime({ startDate, endDate, slots: times });
	const end = time.kind === "timed" ? Date.parse(`${time.end.date}T${time.end.clock}:00+07:00`) : Date.parse(`${time.endDate}T00:00:00+07:00`) + 86_400_000;
	return now.getTime() >= end;
}

/** Buổi đang nhận đăng ký: đã xuất bản, không ở thùng rác, admin đặt "Mở đăng ký", chưa qua ngày cuối. */
const OPEN = "e.deleted_at IS NULL AND e.status = 'published' AND e.registration_status = 'open' AND MAX(e.end_date, e.start_date) >= ?";

/** Các khóa đang nhận đăng ký, gần nhất trước. Rỗng khi D1 chưa có bảng của phần đăng ký: khi đó không nơi nào hiện nút hay biểu mẫu. */
export async function openCourses(db: D1Like | null, now = new Date()): Promise<Course[]> {
	if (!db) return [];
	try {
		const rows = await run(db, `SELECT e.id, e.slug, e.title, e.start_date, e.end_date, e.times, e.location FROM calendar_event e WHERE ${OPEN} AND (SELECT COUNT(*) FROM registration_salt) >= 0 ORDER BY e.start_date, e.id`, vietnamDay(now));
		return rows.map(toCourse).filter((course) => !courseEnded(course, now));
	} catch {
		return [];
	}
}

/** Số ngày lưu admin đặt; thiếu hay sai thì theo mặc định. */
export async function keepDays(db: D1Like): Promise<number> {
	try {
		const [row] = await run(db, "SELECT value FROM setting WHERE key = ?", CONFIG_KEY);
		const days = (JSON.parse(str(row?.value) || "null") as { days?: unknown } | null)?.days;
		return typeof days === "number" && Number.isInteger(days) && days >= 1 && days <= MAX_DAYS ? days : DEFAULT_DAYS;
	} catch {
		return DEFAULT_DAYS;
	}
}

/** Muối của hôm nay; tạo khi chưa có, và nhân đó dọn muối cùng số đếm cũ hơn hôm qua. */
export async function saltOfToday(db: D1Like, now: Date): Promise<Salt> {
	const day = vietnamDay(now);
	const [kept] = await run(db, "SELECT salt FROM registration_salt WHERE day = ?", day);
	if (kept) return { day, salt: str(kept.salt) };
	const made = await run(db, "INSERT INTO registration_salt (day, salt, created_at) VALUES (?, ?, ?) ON CONFLICT (day) DO NOTHING RETURNING salt", day, randomText(32), now.toISOString());
	if (made.length) {
		await run(db, "DELETE FROM registration_salt WHERE day < ?", dayBefore(day));
		await run(db, "DELETE FROM registration_throttle WHERE day < ?", dayBefore(day));
	}
	const [row] = await run(db, "SELECT salt FROM registration_salt WHERE day = ?", day);
	return { day, salt: str(row.salt) };
}

/** Muối của ngày ghi trên thẻ: chỉ hôm nay và hôm qua (biểu mẫu mở trước nửa đêm), cũ hơn là thẻ hết hạn. */
export async function saltOf(db: D1Like, day: string, now: Date): Promise<Salt | null> {
	const today = vietnamDay(now);
	if (day !== today && day !== dayBefore(today)) return null;
	const [row] = await run(db, "SELECT salt FROM registration_salt WHERE day = ?", day);
	return row ? { day, salt: str(row.salt) } : null;
}

/** Đếm thêm một lượt và trả về tổng. */
export async function countUp(db: D1Like, key: string, day: string): Promise<number> {
	const [row] = await run(db, "INSERT INTO registration_throttle (key, day, count) VALUES (?, ?, 1) ON CONFLICT (key) DO UPDATE SET count = count + 1 RETURNING count", key, day);
	return Number(row?.count) || 0;
}

/** Tổng đang có của một bộ đếm, không đếm thêm. */
export async function countOf(db: D1Like, key: string): Promise<number> {
	const [row] = await run(db, "SELECT count FROM registration_throttle WHERE key = ?", key);
	return Number(row?.count) || 0;
}

export type Saved = { result: "saved"; confirm: string } | { result: "duplicate" } | { result: "closed" };

/** Ghi một đăng ký. Đúng một dòng dù gửi lại hay gửi cùng lúc. */
export async function saveRegistration(db: D1Like, value: Registration, form: FormToken, salt: Salt, now: Date): Promise<Saved> {
	const [event] = await run(db, `SELECT e.id, e.slug, e.title, e.start_date, e.end_date, e.times, e.location FROM calendar_event e WHERE e.id = ? AND ${OPEN}`, value.eventId, vietnamDay(now));
	const confirm = await confirmCode(salt, form.nonce, value.eventId, value.phone);
	const hash = await sha256(confirm);
	const at = now.toISOString();
	if (event && !courseEnded(toCourse(event), now)) {
		for (let attempt = 0; attempt < 3; attempt++) {
			const made = await run(
				db,
				`INSERT INTO registration (code, event_id, full_name, dharma_name, phone, phone_key, email, participants, note, status, created_at, updated_at, consent_at, retention_days, confirm_hash)
				 SELECT ?, e.id, ?, ?, ?, ?, ?, ?, ?, 'new', ?, ?, ?, ?, ? FROM calendar_event e WHERE e.id = ? AND ${OPEN}
				 ON CONFLICT DO NOTHING RETURNING id`,
				registrationCode(), value.fullName, value.dharmaName, value.phone, value.phone, value.email, value.participants, value.note, at, at, at, form.days, hash, value.eventId, vietnamDay(now),
			);
			if (made.length) return { result: "saved", confirm };
			// Không ghi được: chính biểu mẫu này đã gửi rồi, số điện thoại đã có đăng ký, khóa vừa đóng, hoặc (hiếm) trùng mã đăng ký thì thử mã khác.
			if ((await run(db, "SELECT 1 AS yes FROM registration WHERE confirm_hash = ?", hash)).length) return { result: "saved", confirm };
			if ((await run(db, "SELECT 1 AS yes FROM registration WHERE event_id = ? AND phone_key = ? AND status <> 'cancelled'", value.eventId, value.phone)).length) return { result: "duplicate" };
		}
		return { result: "closed" };
	}
	// Khóa vừa đóng nhưng biểu mẫu này đã được ghi trước đó: người gửi lại vẫn tới đúng trang xác nhận của mình.
	return (await run(db, "SELECT 1 AS yes FROM registration WHERE confirm_hash = ?", hash)).length ? { result: "saved", confirm } : { result: "closed" };
}

export type Confirmation = { code: string; status: string; course: Course; live: boolean };

/** Trang xác nhận chỉ lấy đúng những gì nó hiện: không họ tên, điện thoại, email, ghi chú. */
export async function readConfirmation(db: D1Like | null, confirm: string): Promise<Confirmation | null> {
	if (!db) return null;
	try {
		const [row] = await run(
			db,
			`SELECT r.code, r.status AS registration, e.id, e.slug, e.title, e.start_date, e.end_date, e.times, e.location, (e.deleted_at IS NULL AND e.status = 'published') AS live
			 FROM registration r JOIN calendar_event e ON e.id = r.event_id WHERE r.confirm_hash = ?`,
			await sha256(confirm),
		);
		return row ? { code: str(row.code), status: str(row.registration), course: toCourse(row), live: row.live === 1 } : null;
	} catch {
		return null;
	}
}
