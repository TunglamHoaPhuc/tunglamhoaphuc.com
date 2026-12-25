// The calendar file attached to the reminder. Same UID as the file the public page gives (src/lib/calendar/entry-ics.ts of the v3 branch), so a
// person who already added the event gets it brought up to date, not a second one.
import { readEventTime, type TimeSlot } from "./eventTime";

export type CourseEvent = { id: string; title: string; startDate: string; endDate: string; times: TimeSlot[]; location: string; notes: string; url: string };

const encoder = new TextEncoder();
const clean = (value: string) =>
	value
		.replace(/\r\n?|[\n\v\f\u0085\u2028\u2029]/g, "\n")
		.replace(/(?!\n)\p{Cc}/gu, "")
		.replace(/\\/g, "\\\\")
		.replace(/\n/g, "\\n")
		.replace(/([,;])/g, "\\$1");

/** One line folded at 75 octets of UTF-8, never inside a character. */
function fold(line: string): string {
	let out = "";
	let size = 0;
	for (const char of line) {
		const bytes = encoder.encode(char).length;
		if (size + bytes > 75) {
			out += "\r\n ";
			size = 1;
		}
		out += char;
		size += bytes;
	}
	return out;
}

const utc = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}/g, "");
const vietnam = (date: string, clock: string) => utc(new Date(`${date}T${clock}:00+07:00`));
const day = (date: string) => date.replace(/-/g, "");
const dayAfter = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

export function courseIcs(event: CourseEvent, now: Date): string {
	const time = readEventTime({ startDate: event.startDate, endDate: event.endDate, slots: event.times });
	const said = event.times.flatMap(({ label, time: at }) => (at?.trim() ? [[label?.trim(), at.trim()].filter(Boolean).join(": ")] : [])).join("; ");
	const description = [said && `Giờ ghi trên lịch: ${said}`, event.notes && `Lưu ý: ${event.notes}`, event.url].filter(Boolean).join("\n\n");
	const lines = [
		"BEGIN:VCALENDAR",
		"VERSION:2.0",
		"PRODID:-//Tùng Lâm Hòa Phúc//Lich tu hoc//VI",
		"CALSCALE:GREGORIAN",
		"BEGIN:VEVENT",
		`UID:lich-${clean(event.id)}@tunglamhoaphuc.com`,
		`DTSTAMP:${utc(now)}`,
		...(time.kind === "timed"
			? [`DTSTART:${vietnam(time.start.date, time.start.clock)}`, `DTEND:${vietnam(time.end.date, time.end.clock)}`]
			: [`DTSTART;VALUE=DATE:${day(time.startDate)}`, `DTEND;VALUE=DATE:${day(dayAfter(time.endDate))}`]),
		`SUMMARY:${clean(event.title)}`,
		...(event.location ? [`LOCATION:${clean(event.location)}`] : []),
		`DESCRIPTION:${clean(description)}`,
		`URL:${event.url}`,
		"BEGIN:VALARM",
		"ACTION:DISPLAY",
		`DESCRIPTION:${clean(event.title)}`,
		"TRIGGER:-PT2H",
		"END:VALARM",
		"END:VEVENT",
		"END:VCALENDAR",
	];
	return `${lines.map(fold).join("\r\n")}\r\n`;
}
