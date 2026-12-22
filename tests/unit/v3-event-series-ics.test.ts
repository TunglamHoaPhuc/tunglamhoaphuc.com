// RV-33: tệp lịch .ics của một kỳ theo RFC 5545.
import assert from "node:assert/strict";
import { test } from "node:test";
import { holdingIcs } from "@/lib/event-series/ics";
import { doc } from "../helpers/event-series-db";

const URL_26 = "https://www.tunglamhoaphuc.com/khoa-tu/vu-lan/vu-lan-2026";
const make = (over: Parameters<typeof doc>[2] = {}, title = "Vu Lan 2026") => holdingIcs({ id: "k1", doc: doc(title, "2026-08-27", { endDate: "2026-08-28", ...over }), url: URL_26, stamp: "2026-08-01T03:04:05.678Z" });
/** Nối lại các dòng đã gập. */
const unfold = (ics: string) => ics.replace(/\r\n /g, "").split("\r\n");
const values = (ics: string, name: string) => unfold(ics).filter((line) => line.startsWith(`${name}:`) || line.startsWith(`${name};`));
const session = (date: string, start: string, end = "", label = "") => ({ date, start, end, label });

test("mỗi buổi là một sự kiện, giờ Việt Nam (+07:00) đổi đúng sang UTC, kể cả khi lùi sang ngày hôm trước", () => {
	const ics = make({ sessions: [session("2026-08-27", "08:00", "10:30", "Lễ khai mạc"), session("2026-08-28", "05:00")] });
	assert.deepEqual(values(ics, "DTSTART"), ["DTSTART:20260827T010000Z", "DTSTART:20260827T220000Z"]);
	assert.deepEqual(values(ics, "DTEND"), ["DTEND:20260827T033000Z"], "không bịa giờ kết thúc");
	assert.deepEqual(values(ics, "SUMMARY"), ["SUMMARY:Vu Lan 2026: Lễ khai mạc", "SUMMARY:Vu Lan 2026"]);
});

test("không có buổi: sự kiện cả ngày, DTEND là ngày sau ngày cuối (loại trừ), qua cả cuối tháng và cuối năm", () => {
	assert.deepEqual([values(make(), "DTSTART"), values(make(), "DTEND")], [["DTSTART;VALUE=DATE:20260827"], ["DTEND;VALUE=DATE:20260829"]]);
	const newYear = holdingIcs({ id: "x", doc: doc("Tất niên", "2026-12-31"), url: URL_26, stamp: "2026-08-01T00:00:00Z" });
	assert.deepEqual(values(newYear, "DTEND"), ["DTEND;VALUE=DATE:20270101"]);
});

test("nhắc trước 1 ngày và 2 giờ ở mọi sự kiện", () => {
	const ics = make({ sessions: [session("2026-08-27", "08:00"), session("2026-08-28", "08:00")] });
	assert.deepEqual(values(ics, "TRIGGER"), ["TRIGGER:-P1D", "TRIGGER:-PT2H", "TRIGGER:-P1D", "TRIGGER:-PT2H"]);
	assert.equal(values(ics, "ACTION").length, 4);
	assert.equal(values(ics, "BEGIN").filter((l) => l === "BEGIN:VALARM").length, values(ics, "END").filter((l) => l === "END:VALARM").length);
});

test("khung tệp: CRLF ở mọi dòng, VERSION, PRODID, DTSTAMP theo UTC, UID ổn định khi sửa giờ và khác nhau giữa các buổi", () => {
	const ics = make({ sessions: [session("2026-08-27", "08:00"), session("2026-08-28", "08:00")] });
	assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:"));
	assert.ok(ics.endsWith("END:VCALENDAR\r\n"));
	assert.doesNotMatch(ics.replace(/\r\n/g, ""), /[\r\n]/);
	assert.deepEqual(values(ics, "DTSTAMP"), ["DTSTAMP:20260801T030405Z", "DTSTAMP:20260801T030405Z"]);
	const uids = values(ics, "UID");
	assert.equal(new Set(uids).size, 2);
	assert.deepEqual(values(make({ sessions: [session("2026-08-27", "09:00"), session("2026-08-28", "08:00")] }), "UID"), uids);
});

test("gập dòng ở 75 octet UTF-8, không cắt đôi một ký tự; nối lại ra đúng chữ", () => {
	const title = "Đại lễ Vu Lan báo hiếu, tri ân cha mẹ nhiều đời nhiều kiếp 🪷 tại Tùng Lâm Hòa Phúc năm Bính Ngọ 2026";
	const ics = make({}, title);
	for (const line of ics.split("\r\n")) {
		assert.ok(Buffer.byteLength(line, "utf8") <= 75, `${Buffer.byteLength(line, "utf8")}: ${line}`);
		assert.doesNotMatch(line, /\uFFFD/);
	}
	assert.deepEqual(values(ics, "SUMMARY"), [`SUMMARY:${title.replace(/,/g, "\\,")}`]);
});

test("thoát ký tự: gạch chéo ngược, phẩy, chấm phẩy, xuống dòng; chữ của biên tập viên không chèn được dòng lịch mới", () => {
	const ics = make({ location: "Thôn Hòa Trúc, Phú Cát; Hà Nội \\ VN", description: "Dòng một\r\nEND:VEVENT\nDòng ba" });
	assert.deepEqual(values(ics, "LOCATION"), ["LOCATION:Thôn Hòa Trúc\\, Phú Cát\\; Hà Nội \\\\ VN"]);
	assert.deepEqual(values(ics, "DESCRIPTION")[0], `DESCRIPTION:Dòng một\\nEND:VEVENT\\nDòng ba\\n\\n${URL_26}`);
	assert.equal(unfold(ics).filter((line) => line === "END:VEVENT").length, 1);
	assert.deepEqual(values(ics, "URL"), [`URL:${URL_26}`]);
});

test("ký tự điều khiển và dấu ngắt dòng lạ trong tựa không thành dòng lịch: U+2028, U+2029, U+0085 là xuống dòng, ký tự điều khiển khác bị bỏ", () => {
	const ics = make({ location: "Chánh\u0000 điện\u0007" }, "Vu Lan\u2028ATTACH:http://x.example\u2029Hai\u0085Ba\u000bBốn");
	assert.deepEqual(values(ics, "SUMMARY"), ["SUMMARY:Vu Lan\\nATTACH:http://x.example\\nHai\\nBa\\nBốn"]);
	assert.deepEqual(values(ics, "LOCATION"), ["LOCATION:Chánh điện"]);
	assert.deepEqual(values(ics, "ATTACH"), []);
	assert.doesNotMatch(ics.replace(/\r\n/g, ""), /[\u0000-\u001f\u007f\u0085\u2028\u2029]/);
});
