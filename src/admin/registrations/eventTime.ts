// Chép nguyên văn từ trang công khai (src/lib/calendar/event-time.ts của nhánh v3) để tệp lịch trong thư nhắc ghi đúng giờ như tệp lịch trên web.
// Trang công khai có kiểm thử so hai bản: sửa một bên thì sửa cả bên kia.
// RV-07.2: đọc giờ bắt đầu và kết thúc của một buổi lễ từ ô giờ chữ tự do mà admin nhập ("08h00", "14h00 - 16h00", "Đến 17h00", "07h30 SÁNG").
// Thuần túy, không đọc mạng, không sửa dữ liệu. Nguyên tắc: chỉ nhận giờ khi đọc chắc chắn; mơ hồ thì để cả ngày, và chữ gốc luôn đi kèm
// trong phần mô tả của sự kiện (calendar-entry.ts), để người xem không bao giờ nhận một giờ sai.
//  - có giờ bắt đầu, thiếu giờ kết thúc hay thời lượng không rõ bao lâu: tính 90 phút;
//  - chỉ có giờ kết thúc ("Đến …", "Hoàn mãn …"), "Cả ngày", nhiều thời trong ngày, hay không đọc được: cả ngày;
//  - khóa nhiều ngày: chỉ có giờ khi biết cả giờ khai khóa lẫn giờ hoàn mãn, còn lại là cả ngày từ ngày đầu tới ngày cuối.

export const ASSUMED_MINUTES = 90;

export type TimeSlot = { label?: string; time?: string };
/** Một thời điểm theo giờ Việt Nam: ngày YYYY-MM-DD, giờ HH:MM. */
export type Moment = { date: string; clock: string };

export type EventTime =
	| { kind: "timed"; start: Moment; end: Moment; /** Giờ kết thúc: admin ghi, tính từ thời lượng admin ghi, hay tạm tính 90 phút. */ endFrom: "given" | "duration" | "assumed" }
	| { kind: "all-day"; startDate: string; endDate: string; why: "no-time" | "whole-day" | "only-end" | "several" | "unreadable" | "many-days" };

type Read = { type: "range"; start: number; end: number } | { type: "start"; at: number } | { type: "end"; at: number } | { type: "whole-day" } | { type: "several" } | { type: "unreadable" };

/** Từ chỉ buổi, đứng riêng thành chữ ("tối đa", "tối thiểu" không phải buổi tối). */
const PERIOD = "(?<!\\p{L})(?:sáng|trưa|chiều|tối(?! đa| thiểu)|đêm|khuya)(?!\\p{L})";
/** Một giờ: "8h", "08h30", "7:00 pm", "8 giờ rưỡi tối", "tối 7h", "7 pm". */
const CLOCK = new RegExp(`(?:(${PERIOD})\\s*)?(?<!\\d)(\\d{1,2})(?:\\s*(?:(?:giờ|h|g)(?!\\p{L})|:)\\s*(?:(\\d{2})(?!\\d)(?:\\s*phút)?|(\\d)\\s*phút|(rưỡi))?|(?=\\s*[ap]m(?!\\p{L})))(?:\\s*(${PERIOD}|[ap]m(?!\\p{L})))?`, "gu");
const JOIN = /^\s*(?:-|–|—|đến|tới)\s*$/u;
/** Chữ cho biết đó là lúc xong, không phải lúc bắt đầu hay một thời khóa khác. */
const END_LABEL = /hoàn mãn|kết thúc|kết khóa|bế mạc|tạ đàn/u;
const UNTIL = /(?<!\p{L})(?:đến|tới|trước|hết)(?!\p{L})/u;
const WHOLE_DAY = /(?:cả|trọn|suốt|nguyên) ngày/u;
const EVERY_DAY = /(?:mỗi|mọi|hằng|hàng|từng|các) ngày/u;

const lower = (value: string | undefined) => (value ?? "").normalize("NFC").toLocaleLowerCase("vi").replace(/\s+/g, " ").trim();
const periodsIn = (text: string) => [...new Set(text.match(new RegExp(PERIOD, "gu")) ?? [])];

/** Số phút trong ngày; `null` khi giờ không có thật, trái với buổi ("14h sáng"), không rõ của ngày nào ("12h khuya"), hay là 1-3 giờ mà không nói buổi. */
function minutesOf(hour: number, minute: number, period: string): number | null {
	if (hour > 23 || minute > 59) return null;
	let h = hour;
	if (period === "am") {
		if (hour > 12) return null;
		h = hour % 12;
	}
	if (period === "pm") {
		if (hour === 0) return null;
		if (hour < 12) h += 12;
	}
	if (period === "sáng" && hour >= 12) return null;
	if (period === "trưa") {
		if (hour < 3 && hour > 0) h += 12;
		else if (hour < 10 || hour > 14) return null;
	}
	if (period === "chiều") {
		if (hour >= 1 && hour <= 7) h += 12;
		else if (hour < 12 || hour > 19) return null;
	}
	if (period === "tối" || period === "đêm" || period === "khuya") {
		const earliest = { tối: 5, đêm: 7, khuya: 9 }[period];
		if (hour >= earliest && hour <= 11) h += 12;
		else if (hour < earliest + 12) return null;
	}
	if (!period && hour >= 1 && hour <= 3) return null;
	return h * 60 + minute;
}

function readSlot({ label, time }: TimeSlot): Read {
	const text = lower(time).replace(/(?<!\p{L})([ap])\.\s?m(?!\p{L})\.?/gu, "$1m");
	const found = [...text.matchAll(CLOCK)].map((m) => ({ from: m.index, to: m.index + m[0].length, hour: Number(m[2]), minute: m[5] ? 30 : Number(m[3] ?? m[4] ?? 0), period: m[6] ?? m[1] ?? "" }));
	const whole = WHOLE_DAY.test(text);
	if (!found.length) return { type: whole ? "whole-day" : "unreadable" };
	const first = found[0];
	const last = found[found.length - 1];
	const before = text.slice(0, first.from);
	const after = text.slice(last.to);
	const isRange = found.length === 2 && JOIN.test(text.slice(first.to, last.from));
	if (whole && !isRange) return { type: "whole-day" };
	// Còn số nào ngoài các giờ đã nhận (ngày tháng, "kém 15"…) thì không chắc mình hiểu đúng.
	if (/\d/.test(before + after) || /kém/u.test(text)) return { type: "unreadable" };
	if (found.length > 1 && !isRange) return { type: "several" };

	// Buổi của giờ: chữ sát giờ, rồi chữ đứng trước ("Tối thứ Bảy 7h30"), rồi nhãn. Hai buổi khác nhau thì không biết theo buổi nào.
	const ahead = periodsIn(text.slice(0, first.to)).filter((period) => period !== first.period);
	const named = periodsIn(lower(label));
	if (ahead.length > 1 || (!first.period && !ahead.length && named.length > 1)) return { type: "unreadable" };
	const labelPeriod = named.length === 1 ? named[0] : "";
	const firstPeriod = first.period || (ahead[0] ?? "");
	const at = (clock: (typeof found)[number], period: string) => minutesOf(clock.hour, clock.minute, period);
	if (first.period && ahead.some((period) => at(first, period) !== at(first, first.period))) return { type: "unreadable" };
	// Buổi nhắc ở phía sau, không sát giờ ("7h30 thứ Bảy, buổi tối"), mà cho một giờ khác thì cũng là mơ hồ.
	const contradicted = (value: number | null) => periodsIn(after).some((period) => at(last, period) !== value);

	if (!isRange) {
		const value = at(first, firstPeriod || labelPeriod);
		if (value === null || contradicted(value) || /^\s*(?:-|–|—|đến|tới)/u.test(after)) return { type: "unreadable" };
		return { type: UNTIL.test(before) || END_LABEL.test(`${before} | ${after} | ${lower(label)}`) ? "end" : "start", at: value };
	}
	if (UNTIL.test(before) || END_LABEL.test(before)) return { type: "unreadable" };
	let start: number | null;
	let end: number | null;
	if (firstPeriod && !last.period) {
		// "Tối 7h - 9h": buổi ghi một lần ở đầu là của cả hai giờ, nếu hợp lý.
		start = at(first, firstPeriod);
		const shared = at(last, firstPeriod);
		end = start !== null && shared !== null && shared > start ? shared : at(last, "");
	} else {
		// "7h - 9h tối": buổi ghi một lần ở cuối là của cả hai giờ, nếu hợp lý.
		const lastPeriod = last.period || labelPeriod;
		end = at(last, lastPeriod);
		const shared = firstPeriod ? null : at(first, lastPeriod);
		start = shared !== null && end !== null && shared < end ? shared : at(first, firstPeriod);
		// "8h - 11h khuya": 8 giờ sáng hay 8 giờ tối?
		if (!firstPeriod && shared === null && first.hour < 12 && /đêm|khuya/u.test(lastPeriod)) return { type: "unreadable" };
	}
	if (start === null || end === null || contradicted(end)) return { type: "unreadable" };
	// Qua nửa đêm (22h - 00h30) thì được; "14h - 10h" là gõ nhầm.
	if (end <= start && !(start >= 18 * 60 && end <= 6 * 60)) return { type: "unreadable" };
	return { type: "range", start, end: end <= start ? end + 1440 : end };
}

/**
 * Ô thứ hai khi nó là thời lượng ("90 phút", "1h30", "1,5 tiếng", "2 tiếng rưỡi"): số phút, hay `"unknown"` khi rõ là thời lượng mà không chắc
 * bao lâu ("60-90 phút"). `null`: ô đó không phải thời lượng.
 */
function durationOf(slot: TimeSlot): number | "unknown" | null {
	const label = lower(slot.label);
	const named = /thời lượng/u.test(label);
	const text = lower(slot.time).replace(/['’′]/gu, " phút").replace(/^khoảng /u, "");
	const minutes = /^(\d{1,3})\s*(?:phút|ph|p)$/u.exec(text);
	const hours = /^(\d{1,2})(?:[.,](\d{1,2}))?\s*(giờ|tiếng|h)(?:\s*(?:([0-5]?\d)(?:\s*(?:phút|ph|p))?|(rưỡi)))?$/u.exec(text);
	let total = minutes ? Number(minutes[1]) : 0;
	if (hours) {
		// "19 giờ", "14h30" không kèm chữ nào nói về thời lượng là một giờ khác trong ngày; dưới 4 giờ mà không nói buổi thì không phải giờ trong ngày.
		const isClock = !hours[2] && hours[3] !== "tiếng" && !named;
		if (isClock && (END_LABEL.test(label) || periodsIn(label).length || Number(hours[1]) > 3 || (label && !/phút/u.test(text)))) return null;
		total = Math.round(Number(`${hours[1]}.${hours[2] ?? 0}`) * 60) + (hours[5] ? 30 : Number(hours[4] ?? 0));
	}
	if (total > 0 && total <= 720) return total;
	// Nhãn "Thời lượng" mà ô ghi "đến 11h" hay "cả ngày" thì chữ trong ô vẫn thắng; thời lượng tính bằng ngày không thu về 90 phút được.
	if (WHOLE_DAY.test(text) || UNTIL.test(text) || END_LABEL.test(text) || /ngày/u.test(text)) return null;
	return named || (/\d\s*(?:phút|tiếng)/u.test(text) && !text.match(CLOCK)) ? "unknown" : null;
}

/** Ngày `date` cộng số phút tính từ 0 giờ (có thể sang ngày sau). */
function moment(date: string, minutes: number): Moment {
	const at = new Date(Date.parse(`${date}T00:00:00Z`) + minutes * 60_000).toISOString();
	return { date: at.slice(0, 10), clock: at.slice(11, 16) };
}

/** Giờ của một buổi lễ. `startDate`, `endDate` là ngày dương mà trang đang hiện (YYYY-MM-DD); `slots` là hai ô giờ theo đúng thứ tự. */
export function readEventTime({ startDate, endDate, slots }: { startDate: string; endDate: string; slots: TimeSlot[] }): EventTime {
	const lastDay = endDate > startDate ? endDate : startDate;
	const manyDays = lastDay > startDate;
	const allDay = (why: Extract<EventTime, { kind: "all-day" }>["why"]): EventTime => ({ kind: "all-day", startDate, endDate: lastDay, why });

	const [slot, next, ...more] = slots.filter(({ time }) => lower(time));
	if (!slot) return allDay("no-time");
	const first = readSlot(slot);
	const duration = next ? durationOf(next) : null;
	const second = next && duration === null ? readSlot(next) : null;
	if (first.type === "whole-day" || second?.type === "whole-day") return allDay("whole-day");
	if (first.type === "end") return allDay("only-end");
	if (first.type === "several" || first.type === "unreadable") return allDay(first.type);
	if (more.length) return allDay("several");

	if (first.type === "range") {
		if (manyDays) return allDay("many-days");
		if (second) return allDay("several");
		return { kind: "timed", start: moment(startDate, first.start), end: moment(startDate, first.end), endFrom: "given" };
	}
	const start = moment(startDate, first.at);
	if (second) {
		// Nhiều ngày: chỉ nhãn hoàn mãn, kết thúc mới nói về ngày cuối; "Mỗi ngày: 8h, đến 17h" không phải một sự kiện liền.
		if (manyDays && (!END_LABEL.test(lower(next.label)) || [slot, next].some(({ label, time }) => EVERY_DAY.test(`${lower(label)} | ${lower(time)}`)))) return allDay(second.type === "end" ? "many-days" : second.type === "unreadable" ? "unreadable" : "several");
		if (second.type !== "end") return allDay(second.type === "unreadable" ? "unreadable" : "several");
		if (!manyDays && second.at <= first.at) return allDay("unreadable");
		return { kind: "timed", start, end: moment(lastDay, second.at), endFrom: "given" };
	}
	if (manyDays) return allDay("many-days");
	if (typeof duration === "number") return { kind: "timed", start, end: moment(startDate, first.at + duration), endFrom: "duration" };
	if (WHOLE_DAY.test(lower(slot.label))) return allDay("whole-day");
	return { kind: "timed", start, end: moment(startDate, first.at + ASSUMED_MINUTES), endFrom: "assumed" };
}
