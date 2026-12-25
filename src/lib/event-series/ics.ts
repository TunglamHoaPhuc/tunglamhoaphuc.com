// RV-33: tệp lịch .ics (RFC 5545) của một kỳ. Mỗi buổi một VEVENT; chưa có buổi nào thì một sự kiện cả ngày. Giờ nhập ở admin là giờ Việt Nam
// (+07:00, không có giờ mùa hè) và được ghi theo UTC, nên không cần VTIMEZONE và đúng trên mọi máy.
import type { EventDoc, EventSession } from "@/lib/event-series/document";
import { SITE_NAME } from "@/lib/site-url";

export type IcsInput = { id: string; doc: EventDoc; /** Địa chỉ công khai của kỳ. */ url: string; /** Lúc xuất bản (ISO): DTSTAMP. */ stamp: string };

const enc = new TextEncoder();

// Tựa, nơi, buổi là chữ thô của biên tập viên. Mọi kiểu ngắt dòng (kể cả U+0085, U+2028, U+2029) thành \n, ký tự điều khiển khác bị bỏ, để không
// chữ nào tự thành một dòng lịch mới.
export const escape = (value: string) =>
	value
		.replace(/\r\n?|[\n\v\f\u0085\u2028\u2029]/g, "\n")
		.replace(/(?!\n)\p{Cc}/gu, "")
		.replace(/\\/g, "\\\\")
		.replace(/\n/g, "\\n")
		.replace(/([,;])/g, "\\$1");

/** Một dòng nội dung, gập ở 75 octet UTF-8 (dòng nối bắt đầu bằng một dấu cách, tính cả dấu cách đó), không cắt giữa ký tự. */
export function fold(line: string): string {
	let out = "";
	let size = 0;
	for (const char of line) {
		const bytes = enc.encode(char).length;
		if (size + bytes > 75) {
			out += "\r\n ";
			size = 1;
		}
		out += char;
		size += bytes;
	}
	return out;
}

export const utc = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}/g, "");
export const vietnam = (day: string, clock: string) => utc(new Date(`${day}T${clock}:00+07:00`));
export const dayAfter = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
export const plainDay = (day: string) => day.replace(/-/g, "");

export const alarm = (trigger: string, summary: string) => ["BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escape(summary)}`, `TRIGGER:${trigger}`, "END:VALARM"];

export function holdingIcs({ id, doc, url, stamp }: IcsInput): string {
	const time = Date.parse(stamp);
	const dtstamp = utc(new Date(Number.isNaN(time) ? Date.now() : time));
	const event = (index: number, when: string[], label = "") => {
		const summary = label.trim() ? `${doc.title}: ${label.trim()}` : doc.title;
		return [
			"BEGIN:VEVENT",
			// Theo thứ tự buổi, không theo giờ: sửa giờ rồi tải lại thì lịch cập nhật chứ không thêm bản thứ hai.
			`UID:${id}-${index}@tunglamhoaphuc.com`,
			`DTSTAMP:${dtstamp}`,
			...when,
			`SUMMARY:${escape(summary)}`,
			...(doc.location.trim() ? [`LOCATION:${escape(doc.location.trim())}`] : []),
			`DESCRIPTION:${escape([doc.description.trim(), url].filter(Boolean).join("\n\n"))}`,
			`URL:${url}`,
			...alarm("-P1D", summary),
			...alarm("-PT2H", summary),
			"END:VEVENT",
		];
	};
	const ofSession = (session: EventSession, index: number) =>
		event(index, [`DTSTART:${vietnam(session.date, session.start)}`, ...(session.end ? [`DTEND:${vietnam(session.date, session.end)}`] : [])], session.label);
	const events = doc.sessions.length ? doc.sessions.flatMap(ofSession) : event(0, [`DTSTART;VALUE=DATE:${plainDay(doc.startDate)}`, `DTEND;VALUE=DATE:${plainDay(dayAfter(doc.endDate))}`]);
	return `${["BEGIN:VCALENDAR", "VERSION:2.0", `PRODID:-//${SITE_NAME}//Khoa tu//VI`, "CALSCALE:GREGORIAN", ...events, "END:VCALENDAR"].map(fold).join("\r\n")}\r\n`;
}
