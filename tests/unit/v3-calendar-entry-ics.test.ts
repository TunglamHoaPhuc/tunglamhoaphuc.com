// RV-07.3: tệp .ics và liên kết Google Calendar của một buổi trong Lịch tu học, và cổng tải tệp chạy trên D1 (SQLite) qua đường thật của Worker.
import assert from "node:assert/strict";
import { register } from "node:module";
import { test } from "node:test";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { AddToCalendar } from "@/components/public/AddToCalendar";
import { DRESS_NOTE, entryEnded, findCalendarEntry, googleCalendarUrl, hotlineOf, icsPath, type CalendarEntry } from "@/lib/calendar/calendar-entry";
import { entryIcs } from "@/lib/calendar/entry-ics";
import type { D1Like } from "@/lib/tlhp-content/sources/d1";
import type { CalendarPayload } from "@/lib/v3-calendar";
import data from "../fixtures/lich-tu-hoc-25.json";
import { calendarEvent, openEventDb } from "../helpers/event-series-db";

process.env.CONTENT_SOURCE = "d1";
const env: { DB?: D1Like } = {};
(globalThis as { lichEnv?: typeof env }).lichEnv = env;
const stub = `data:text/javascript,${encodeURIComponent("export const env = globalThis.lichEnv;")}`;
register(`data:text/javascript,${encodeURIComponent(`export const resolve = (name, context, next) => name === "cloudflare:workers" ? { url: ${JSON.stringify(stub)}, shortCircuit: true } : next(name, context);`)}`);

const payload = data as unknown as CalendarPayload;
const PLACE = { address: "Thôn Hòa Trúc, Xã Phú Cát, Hà Nội", hotline: "" };
const NOW = new Date("2026-12-25T03:04:05.678Z");
const entry = (slug: string, day = "") => findCalendarEntry(payload, slug, day)!;
const make = (over: Partial<CalendarEntry> = {}, place = PLACE) => entryIcs({ ...entry("le-quy-y-tam-bao-thang-9-binh-ngo"), ...over }, place, NOW);
const unfold = (ics: string) => ics.replace(/\r\n /g, "").split("\r\n");
const values = (ics: string, name: string) => unfold(ics).filter((line) => line.startsWith(`${name}:`) || line.startsWith(`${name};`));

test("giờ Việt Nam ghi theo UTC, đủ địa chỉ, y phục trong lời dặn, địa chỉ trang, hai lời nhắc", () => {
	const ics = make();
	assert.deepEqual(values(ics, "DTSTART"), ["DTSTART:20261025T010000Z"], "08h00 +07:00");
	assert.deepEqual(values(ics, "DTEND"), ["DTEND:20261025T023000Z"]);
	assert.deepEqual(values(ics, "DTSTAMP"), ["DTSTAMP:20261225T030405Z"]);
	assert.deepEqual(values(ics, "UID"), ["UID:lich-e-2026-10-25-1@tunglamhoaphuc.com"]);
	assert.deepEqual(values(ics, "SUMMARY"), ["SUMMARY:QUY Y TAM BẢO"]);
	assert.deepEqual(values(ics, "LOCATION"), ["LOCATION:Tùng Lâm Hòa Phúc\\, Thôn Hòa Trúc\\, Xã Phú Cát\\, Hà Nội"]);
	const [description] = values(ics, "DESCRIPTION");
	assert.match(description, /Giờ ghi trên lịch: Lễ Quy Y: 08h00/);
	assert.match(description, /áo tràng lam và cổ tràng/);
	assert.match(description, /https:\/\/www\.tunglamhoaphuc\.com\/lich-tu-hoc\/le-quy-y-tam-bao-thang-9-binh-ngo$/);
	assert.doesNotMatch(ics, /hotline/i);
	assert.deepEqual(values(ics, "TRIGGER"), ["TRIGGER:-P1D", "TRIGGER:-PT2H"]);
	assert.deepEqual(values(ics, "ACTION"), ["ACTION:DISPLAY", "ACTION:DISPLAY"]);
});

test("cả ngày và nhiều ngày: DTEND là ngày sau ngày cuối; khóa có khai khóa và hoàn mãn thì liền một sự kiện", () => {
	const chant = entryIcs(entry("phap-hoi-luong-hoang-sam-gieo-duyen-xuat-gia-2026"), PLACE, NOW);
	assert.deepEqual([values(chant, "DTSTART"), values(chant, "DTEND")], [["DTSTART;VALUE=DATE:20261109"], ["DTEND;VALUE=DATE:20261119"]]);
	assert.match(values(chant, "DESCRIPTION")[0], /08h00 và 14h00/, "chữ gốc không mất");
	const retreat = entryIcs(entry("khoa-cong-tu-ket-tinh-huynh-de-tai-quynh-nhai-cam-lo-tu"), PLACE, NOW);
	assert.deepEqual([values(retreat, "DTSTART"), values(retreat, "DTEND")], [["DTSTART:20261209T060000Z"], ["DTEND:20261213T140000Z"]]);
	assert.deepEqual(values(retreat, "LOCATION"), ["LOCATION:Quỳnh Nhai Cam Lộ Tự"], "khóa ở chùa khác không mang địa chỉ của chùa này");
});

test("RFC 5545: mọi dòng CRLF, tối đa 75 octet, không cắt ký tự UTF-8, thoát phẩy, chấm phẩy, gạch chéo, xuống dòng", () => {
	for (const event of payload.customEvents!) {
		const ics = entryIcs(entry(event.slug!), PLACE, NOW);
		assert.ok(ics.endsWith("END:VCALENDAR\r\n"));
		assert.doesNotMatch(ics.replace(/\r\n/g, ""), /[\r\n]/);
		for (const line of ics.split("\r\n")) {
			assert.ok(Buffer.byteLength(line, "utf8") <= 75, line);
			assert.doesNotMatch(line, /\uFFFD/);
		}
		assert.equal(new TextDecoder("utf-8", { fatal: true }).decode(new TextEncoder().encode(ics)), ics);
	}
	const odd = make({ title: "Lễ 🪷 một; hai, ba \\ bốn\r\nATTACH:http://x.example", location: "" });
	assert.deepEqual(values(odd, "SUMMARY"), ["SUMMARY:Lễ 🪷 một\\; hai\\, ba \\\\ bốn\\nATTACH:http://x.example"]);
	assert.deepEqual(values(odd, "ATTACH"), []);
	assert.deepEqual(values(odd, "LOCATION"), [], "không có nơi thì không bịa");
});

test("UID không đổi khi admin sửa giờ, và khác nhau giữa các buổi, giữa các ngày của một khóa lễ thường kỳ", () => {
	assert.deepEqual(values(make({ slots: [{ time: "09h00" }] }), "UID"), values(make(), "UID"));
	const ids = [...payload.customEvents!.map((event) => entry(event.slug!)), entry("dai-sam-hoi", "2026-12-08"), entry("dai-sam-hoi", "2026-12-22")].map((item) => item.id);
	assert.equal(new Set(ids).size, 24);
});

test("hotline chỉ có khi admin ghi rõ là hotline; số riêng của người trong ban không bị đưa vào lịch", () => {
	assert.equal(hotlineOf(null), "");
	assert.equal(hotlineOf([{ role: "Thư ký", name: "Người thử", phone: "0900000001" }]), "");
	const hotline = hotlineOf([{ role: "Thư ký", name: "Người thử", phone: "0900000001" }, { role: "Hotline", name: "Nhà chùa", phone: "0900000002" }]);
	assert.equal(hotline, "0900000002");
	assert.match(values(make({}, { ...PLACE, hotline }), "DESCRIPTION")[0], /Hotline: 0900000002/);
});

test("khóa lễ thường kỳ: chỉ nhận ngày mà lịch có khóa lễ đó", () => {
	assert.equal(icsPath(entry("dai-sam-hoi", "2026-12-08")), "/lich-tu-hoc/dai-sam-hoi/lich.ics?ngay=2026-12-08");
	assert.equal(icsPath(entry("le-tri-an-quy-thay-giao-tho")), "/lich-tu-hoc/le-tri-an-quy-thay-giao-tho/lich.ics");
	for (const [slug, day] of [["dai-sam-hoi", ""], ["dai-sam-hoi", "2026-12-10"], ["dai-sam-hoi", "2026-02-31"], ["dai-sam-hoi", "9999-12-08"], ["dai-sam-hoi", "x\r\ny"], ["khong-co", ""], ["", ""], ["QUY Y TAM BẢO", ""]]) {
		assert.equal(findCalendarEntry(payload, slug, day), null, `${slug} ${day}`);
	}
	// Một sự kiện riêng lẻ trùng slug không che khóa lễ thường kỳ.
	const both = { ...payload, customEvents: [...payload.customEvents!, { id: "x", slug: "dai-sam-hoi", solarDateStr: "20.12.2026", title: "Trùng slug" }] };
	assert.equal(findCalendarEntry(both, "dai-sam-hoi", "2026-12-08")?.title, "ĐẠI SÁM HỐI");
	assert.equal(findCalendarEntry(both, "dai-sam-hoi")?.title, "Trùng slug");
});

test("Google Calendar: đúng giờ, đúng ngày loại trừ, múi giờ Việt Nam, địa chỉ không quá dài", () => {
	const query = (item: CalendarEntry) => new URL(googleCalendarUrl(item, PLACE)).searchParams;
	const timed = query(entry("le-tri-an-quy-thay-giao-tho"));
	assert.equal(timed.get("dates"), "20270107T120000Z/20270107T133000Z");
	assert.equal(timed.get("ctz"), "Asia/Ho_Chi_Minh");
	assert.equal(timed.get("text"), "Lễ Tri Ân Quý Thầy Giáo Thọ");
	assert.match(timed.get("location")!, /Đại Giảng Đường Tùng Lâm Hòa Phúc, Thôn Hòa Trúc/);
	assert.equal(query(entry("phap-hoi-niem-phat-04102026")).get("dates"), "20261004/20261005");
	const long = googleCalendarUrl({ ...entry("le-tri-an-quy-thay-giao-tho"), description: "Đạo tràng ".repeat(2000) }, PLACE);
	assert.ok(long.length < 8000, String(long.length));
	assert.match(new URL(long).searchParams.get("details")!, /lich-tu-hoc\/le-tri-an-quy-thay-giao-tho$/, "cắt mô tả chứ không cắt địa chỉ trang");
});

test("cổng lich.ics: đúng kiểu tệp; nháp, tạm ẩn, thùng rác, mã lạ là 404; chữ từ địa chỉ không vào tiêu đề HTTP", async () => {
	const t = openEventDb();
	calendarEvent(t, "co", { times: JSON.stringify([{ label: "Khai lễ", time: "08h00" }]), location: "Tùng Lâm Hòa Phúc" });
	calendarEvent(t, "nhap", { status: "draft", title: "NHAPKIN" });
	calendarEvent(t, "tam-an", { status: "hidden", title: "NHAPKIN" });
	calendarEvent(t, "xoa", { deleted_at: "2026-01-01T00:00:00Z", title: "NHAPKIN" });
	t.insert("featured_program", { id: "p1", title: "ĐẠI SÁM HỐI", summary: "ngày 14 và cuối tháng", time: "19h00", duration: "90 phút", position: 0 });
	t.insert("setting", { key: "site.info", value: JSON.stringify({ address: "Thôn Hòa Trúc", phones: [{ role: "Thư ký", name: "Người thử", phone: "0900000001" }] }) });
	env.DB = t.db;
	const { GET } = await import("@/app/(public)/lich-tu-hoc/[slug]/lich.ics/route");
	const get = (slug: string, query = "") => GET(new Request(`https://www.tunglamhoaphuc.com/lich-tu-hoc/x/lich.ics${query}`), { params: Promise.resolve({ slug }) });
	const ok = await get("lich-co");
	assert.equal(ok.status, 200);
	assert.equal(ok.headers.get("Content-Type"), "text/calendar; charset=utf-8");
	assert.equal(ok.headers.get("Content-Disposition"), 'inline; filename="lich-co.ics"');
	assert.equal(ok.headers.get("Cache-Control"), "no-store");
	const body = await ok.text();
	assert.deepEqual(values(body, "DTSTART"), ["DTSTART:20260827T010000Z"]);
	assert.deepEqual(values(body, "LOCATION"), ["LOCATION:Tùng Lâm Hòa Phúc\\, Thôn Hòa Trúc"]);
	assert.doesNotMatch(body, /0900000001/);
	const regular = await get("dai-sam-hoi", "?ngay=2026-12-08");
	assert.equal(regular.headers.get("Content-Disposition"), 'inline; filename="dai-sam-hoi.ics"');
	assert.deepEqual(values(await regular.text(), "DTSTART"), ["DTSTART:20261208T120000Z"]);
	for (const missing of [await get("lich-nhap"), await get("lich-tam-an"), await get("lich-xoa"), await get("khong-co"), await get("a%0d%0aX-Bad:1"), await get("%E0%A4%A"), await get("dai-sam-hoi"), await get("dai-sam-hoi", "?ngay=2026-12-09")]) {
		assert.equal(missing.status, 404);
		assert.equal(missing.headers.get("X-Bad"), null);
		assert.equal(missing.headers.get("Content-Disposition"), null);
		assert.equal(await missing.text(), "Không có buổi lễ này.");
	}
});

test("y phục: theo lời dặn của buổi lễ; lời dặn không nói thì dùng đúng câu trang phục của trang chi tiết", () => {
	const described = (slug: string) => values(entryIcs(entry(slug), PLACE, NOW), "DESCRIPTION")[0].replace(/\\([,;])/g, "$1");
	const said = payload.customEvents!.filter((event) => !described(event.slug!).includes(DRESS_NOTE)).map((event) => event.id);
	assert.deepEqual(said, ["evt-1791697201542", "e-2026-10-23", "e-2026-10-25-1", "e-2026-11-07"], "chỉ 4 buổi có y phục trong lời dặn");
	assert.match(described("le-tri-an-quy-thay-giao-tho"), /Trang phục: Trang nghiêm, kín đáo\. Khuyến khích mặc áo tràng lam hoặc áo tràng nâu Phật tử khi bước vào chánh điện\./);
	assert.match(values(entryIcs(entry("dai-sam-hoi", "2026-12-08"), PLACE, NOW), "DESCRIPTION")[0], /Trang phục: /);
});

test("Google Calendar chỉ cắt phần nội dung: giờ, lời dặn, y phục, địa chỉ trang còn nguyên", () => {
	const notes = `Lời dặn ${"giữ tâm thanh tịnh ".repeat(40)}hết lời dặn`;
	const details = new URL(googleCalendarUrl({ ...entry("le-tri-an-quy-thay-giao-tho"), description: "Đạo tràng ".repeat(2000), notes }, PLACE)).searchParams.get("details")!;
	assert.match(details, /Giờ ghi trên lịch: Khai lễ: 19h00/);
	assert.ok(details.includes(notes));
	assert.ok(details.includes(DRESS_NOTE));
	assert.match(details, /Đạo tràng…\n\n/);
	assert.match(details, /le-tri-an-quy-thay-giao-tho$/);
});

test("đã kết thúc hay chưa: theo giờ Việt Nam, buổi cả ngày tính hết ngày cuối", () => {
	const at = (slug: string, time: string, day = "") => entryEnded(entry(slug, day), Date.parse(time));
	assert.equal(at("le-tri-an-quy-thay-giao-tho", "2027-01-07T20:29:59+07:00"), false);
	assert.equal(at("le-tri-an-quy-thay-giao-tho", "2027-01-07T20:30:00+07:00"), true);
	assert.equal(at("phap-hoi-niem-phat-04102026", "2026-10-04T23:59:59+07:00"), false, "cả ngày");
	assert.equal(at("phap-hoi-niem-phat-04102026", "2026-10-05T00:00:00+07:00"), true, "17h UTC ngày 04 đã là ngày 05 ở Việt Nam");
	assert.equal(at("phap-hoi-luong-hoang-sam-gieo-duyen-xuat-gia-2026", "2026-11-18T23:59:00+07:00"), false, "nhiều ngày");
	assert.equal(at("phap-hoi-luong-hoang-sam-gieo-duyen-xuat-gia-2026", "2026-11-19T00:00:00+07:00"), true);
	assert.equal(at("dai-sam-hoi", "2026-12-08T20:30:00+07:00", "2026-12-08"), true);
});

test("nút Thêm vào lịch: bản máy chủ theo `ended` lúc dựng trang, không theo đồng hồ lúc hydrat", () => {
	const html = (slug: string, ended: boolean) => renderToString(createElement(AddToCalendar, { entry: entry(slug), className: "", ended }));
	assert.match(html("le-quy-y-tam-bao-thang-9-binh-ngo", false), /Thêm vào lịch/);
	assert.equal(html("le-quy-y-tam-bao-thang-9-binh-ngo", true), "");
});
