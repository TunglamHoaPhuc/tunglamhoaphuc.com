// RV-07.3: một buổi lễ của Lịch tu học dưới dạng một mục để thêm vào lịch của người xem. Thuần túy, dùng chung cho trình duyệt (liên kết
// Google Calendar, đường dẫn tệp lịch) và máy chủ (tệp .ics). Ngày là đúng ngày dương mà lịch đang hiện (monthEvents): khóa lễ thường kỳ
// theo âm lịch là từng ngày riêng, không có quy tắc lặp nào được suy ra ở đây.
import type { CalendarEvent } from "@/data/schedule-data";
import { readEventTime, type EventTime, type TimeSlot } from "@/lib/calendar/event-time";
import type { ContactLine } from "@/lib/contact-format";
import { dayAfter, plainDay, vietnam } from "@/lib/event-series/ics";
import { toSlug } from "@/lib/schedule-detail";
import { absoluteUrl } from "@/lib/site-url";
import { monthEvents, parseDmy, type CalendarPayload } from "@/lib/v3-calendar";

export type CalendarEntry = {
	/** Định danh ổn định của buổi lễ (của từng ngày, với khóa lễ thường kỳ). */
	id: string;
	slug: string;
	title: string;
	subtitle: string;
	/** Ngày dương YYYY-MM-DD, cả hai đầu đều tính. */
	startDate: string;
	endDate: string;
	slots: TimeSlot[];
	location: string;
	description: string;
	notes: string;
	/** Khóa lễ thường kỳ: một địa chỉ dùng cho nhiều ngày, nên đường dẫn tệp lịch phải nói ngày nào. */
	recurring: boolean;
};

/** Những gì cấu hình trang (`site.info` của admin) góp vào; rỗng khi admin chưa nhập. */
export type TemplePlace = { address: string; hotline: string };

const iso = (dmy: string | undefined): string | null => {
	const day = parseDmy(dmy);
	return day === null ? null : new Date(day * 86_400_000).toISOString().slice(0, 10);
};

/** Mục lịch của một buổi đang hiện trên bảng lịch; `null` khi ngày không đọc được. */
export function entryOfEvent(event: CalendarEvent, recurring = false): CalendarEntry | null {
	const startDate = iso(event.multiDayInfo?.startDateStr ?? event.solarDateStr);
	if (!startDate) return null;
	const endDate = iso(event.multiDayInfo?.endDateStr) ?? startDate;
	return {
		id: String(event.id ?? `${event.slug || toSlug(event.title)}-${startDate}`),
		slug: event.slug || toSlug(event.title),
		title: event.title.trim(),
		subtitle: (event.subtitle ?? "").trim(),
		startDate,
		endDate: endDate < startDate ? startDate : endDate,
		slots: [
			{ label: event.timeSlot1Label, time: event.timeSlot1Time },
			{ label: event.timeSlot2Label, time: event.timeSlot2Time },
		],
		location: event.location.trim(),
		description: event.description.trim(),
		notes: (event.notes ?? "").trim(),
		recurring,
	};
}

/** Sự kiện riêng lẻ của D1 thì có dòng trong `customEvents`; còn lại (thường kỳ, dự phòng) là ngày do lịch sinh ra. */
export const isRecurring = (event: CalendarEvent, data: CalendarPayload | null | undefined) => !(data?.customEvents ?? []).some((record) => String(record.id) === String(event.id));

/**
 * Buổi lễ mà `key` (slug hoặc mã) chỉ tới, đúng như bảng lịch đang hiện. Khóa lễ thường kỳ phải có `day` (YYYY-MM-DD) và ngày đó phải thật sự
 * có khóa lễ; sự kiện riêng lẻ không cần. `null`: không có buổi nào như vậy đang hiển thị công khai.
 */
export function findCalendarEntry(data: CalendarPayload, key: string, day = ""): CalendarEntry | null {
	const wanted = key.trim();
	if (!wanted) return null;
	const events = data.customEvents ?? [];
	const record = day ? undefined : (events.find((item) => item.slug === wanted) ?? events.find((item) => String(item.id) === wanted));
	const date = day || iso(record?.solarDateStr);
	// Chỉ các năm 20xx: bảng lịch không cần xa hơn, và địa chỉ lạ không bắt máy chủ đổi âm lịch của năm nào khác.
	if (!date || !/^20\d\d-\d\d-\d\d$/.test(date) || iso(date.split("-").reverse().join(".")) !== date) return null;
	const [year, month, dayOfMonth] = date.split("-").map(Number);
	const here = monthEvents(data, year, month - 1).byDay[dayOfMonth] ?? [];
	const named = here.filter((item) => (record ? String(item.id) === String(record.id) : item.slug === wanted));
	// Có ngày trong địa chỉ là đang hỏi khóa lễ thường kỳ: nó đứng trước một sự kiện riêng lẻ trùng slug.
	const event = named.find((item) => isRecurring(item, data)) ?? named[0];
	return event ? entryOfEvent(event, isRecurring(event, data)) : null;
}

export const entryTime = (entry: CalendarEntry): EventTime => readEventTime(entry);

/** Buổi lễ đã kết thúc, so theo giờ Việt Nam (+07:00); buổi cả ngày tính hết ngày cuối. */
export function entryEnded(entry: CalendarEntry, now: number = Date.now()): boolean {
	const time = entryTime(entry);
	return now >= Date.parse(time.kind === "timed" ? `${time.end.date}T${time.end.clock}:00+07:00` : `${dayAfter(time.endDate)}T00:00:00+07:00`);
}

const pagePath = (entry: CalendarEntry) => `/lich-tu-hoc/${encodeURIComponent(entry.slug)}`;
export const entryUrl = (entry: CalendarEntry) => absoluteUrl(pagePath(entry));
/** Đường dẫn tải tệp lịch của buổi này. */
export const icsPath = (entry: CalendarEntry) => `${pagePath(entry)}/lich.ics${entry.recurring ? `?ngay=${entry.startDate}` : ""}`;

/** Nơi diễn ra, kèm địa chỉ chùa khi buổi lễ ở chính chùa (khóa tu ở chùa khác không mang địa chỉ này). */
export function entryLocation({ location }: CalendarEntry, { address }: TemplePlace): string {
	const atTemple = toSlug(location).includes("tung-lam-hoa-phuc");
	return atTemple && address && !location.includes(address) ? `${location}, ${address}` : location;
}

/** Câu về trang phục mà trang chi tiết lịch tu học hiện cho mọi buổi lễ; tệp lịch dùng lại đúng câu này. */
export const DRESS_NOTE = "Trang nghiêm, kín đáo. Khuyến khích mặc áo tràng lam hoặc áo tràng nâu Phật tử khi bước vào chánh điện.";
const SAYS_DRESS = /(?:y|trang|pháp|lễ) phục|áo (?:tràng|lam)/iu;

/**
 * Phần mô tả: tiêu đề phụ, giờ đúng như chữ trên web, nội dung, lời dặn, y phục (khi lời dặn chưa nói), hotline nếu có, và địa chỉ trang.
 * `limit` là số ký tự tối đa của phần nội dung; các phần khác không bao giờ bị cắt.
 */
export function entryNotes(entry: CalendarEntry, { hotline }: TemplePlace, limit = Infinity): string {
	const times = entry.slots.flatMap(({ label, time }) => (time?.trim() ? [[label?.trim(), time.trim()].filter(Boolean).join(": ")] : [])).join("; ");
	const chars = [...entry.description];
	const description = chars.length > limit ? `${chars.slice(0, limit).join("").trimEnd()}…` : entry.description;
	return [
		entry.subtitle,
		times && `Giờ ghi trên lịch: ${times}`,
		description,
		entry.notes && `Lưu ý: ${entry.notes}`,
		!SAYS_DRESS.test(entry.notes.normalize("NFC")) && `Trang phục: ${DRESS_NOTE}`,
		hotline && `Hotline: ${hotline}`,
		entryUrl(entry),
	].filter(Boolean).join("\n\n");
}

/**
 * Số hotline trong cấu hình trang: chỉ dòng liên hệ mà admin ghi rõ là hotline hay đường dây nóng. Số riêng của từng người trong ban không
 * phải hotline nên không tự đưa vào lịch của người xem.
 */
export const hotlineOf = (contacts: ContactLine[] | null | undefined): string => contacts?.find(({ role, name }) => /hotline|đường dây nóng/iu.test(`${role} ${name}`.normalize("NFC")))?.phone ?? "";

/** Liên kết mở sẵn sự kiện trong Google Calendar. Google không nhận lời nhắc qua liên kết: lời nhắc theo cài đặt của người dùng. */
export function googleCalendarUrl(entry: CalendarEntry, place: TemplePlace): string {
	const time = entryTime(entry);
	const dates = time.kind === "timed" ? [vietnam(time.start.date, time.start.clock), vietnam(time.end.date, time.end.clock)] : [plainDay(time.startDate), plainDay(dayAfter(time.endDate))];
	const query = new URLSearchParams({ action: "TEMPLATE", text: entry.title, dates: dates.join("/"), ctz: "Asia/Ho_Chi_Minh", details: entryNotes(entry, place, 600) });
	const location = entryLocation(entry, place);
	if (location) query.set("location", location);
	return `https://calendar.google.com/calendar/render?${query}`;
}
