// RV-07.3: tệp lịch .ics (RFC 5545) của một buổi trong Lịch tu học. Dùng chung phần thoát chữ, gập dòng và đổi giờ với tệp lịch của khóa tu
// (event-series/ics.ts): giờ Việt Nam ghi theo UTC nên không cần VTIMEZONE và đúng trên mọi máy.
import { entryLocation, entryNotes, entryTime, entryUrl, type CalendarEntry, type TemplePlace } from "@/lib/calendar/calendar-entry";
import { alarm, dayAfter, escape, fold, plainDay, utc, vietnam } from "@/lib/event-series/ics";
import { SITE_NAME } from "@/lib/site-url";

export function entryIcs(entry: CalendarEntry, place: TemplePlace, now: Date = new Date()): string {
	const time = entryTime(entry);
	const location = entryLocation(entry, place);
	const lines = [
		"BEGIN:VCALENDAR",
		"VERSION:2.0",
		`PRODID:-//${SITE_NAME}//Lich tu hoc//VI`,
		"CALSCALE:GREGORIAN",
		"BEGIN:VEVENT",
		// Theo mã buổi lễ, không theo giờ: sửa giờ rồi tải lại thì lịch cập nhật chứ không thêm bản thứ hai.
		`UID:lich-${escape(entry.id)}@tunglamhoaphuc.com`,
		`DTSTAMP:${utc(now)}`,
		...(time.kind === "timed"
			? [`DTSTART:${vietnam(time.start.date, time.start.clock)}`, `DTEND:${vietnam(time.end.date, time.end.clock)}`]
			: [`DTSTART;VALUE=DATE:${plainDay(time.startDate)}`, `DTEND;VALUE=DATE:${plainDay(dayAfter(time.endDate))}`]),
		`SUMMARY:${escape(entry.title)}`,
		...(location ? [`LOCATION:${escape(location)}`] : []),
		`DESCRIPTION:${escape(entryNotes(entry, place))}`,
		`URL:${entryUrl(entry)}`,
		...alarm("-P1D", entry.title),
		...alarm("-PT2H", entry.title),
		"END:VEVENT",
		"END:VCALENDAR",
	];
	return `${lines.map(fold).join("\r\n")}\r\n`;
}
