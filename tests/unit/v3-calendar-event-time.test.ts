// RV-07.2: đọc giờ từ ô chữ tự do. Tệp mẫu là 22 buổi và 3 khóa lễ thường kỳ mà /api/admin/schedule trả ngày 25/12/2026 (15 buổi đầu trùng
// data/snapshot; 7 buổi sau do admin thêm). Bảng đối chiếu cho chủ dự án lấy từ đúng các mong đợi ở đây.
import assert from "node:assert/strict";
import { test } from "node:test";
import { entryTime, findCalendarEntry } from "@/lib/calendar/calendar-entry";
import { readEventTime, type EventTime, type TimeSlot } from "@/lib/calendar/event-time";
import type { CalendarPayload } from "@/lib/v3-calendar";
import data from "../fixtures/lich-tu-hoc-25.json";

const payload = data as unknown as CalendarPayload;
const brief = (time: EventTime) => (time.kind === "timed" ? `${time.start.date} ${time.start.clock} > ${time.end.date} ${time.end.clock} (${time.endFrom})` : `${time.startDate} > ${time.endDate} (${time.why})`);

const REAL: Record<string, string> = {
	"evt-1791697201542": "2026-10-03 08:00 > 2026-10-03 09:30 (assumed)",
	"evt-1791697379651": "2026-10-04 > 2026-10-04 (only-end)",
	"e-2026-10-23": "2026-10-23 19:00 > 2026-10-23 20:30 (duration)",
	"e-2026-10-24": "2026-10-24 > 2026-10-24 (whole-day)",
	"e-2026-10-25-1": "2026-10-25 08:00 > 2026-10-25 09:30 (assumed)",
	"e-2026-10-25-2": "2026-10-25 19:00 > 2026-10-25 20:30 (assumed)",
	"e-2026-10-28": "2026-10-28 08:00 > 2026-10-28 17:00 (given)",
	"e-2026-11-07": "2026-11-07 07:30 > 2026-11-07 09:00 (assumed)",
	"e-2026-11-08": "2026-11-08 > 2026-11-08 (only-end)",
	"e-2026-11-09": "2026-11-09 > 2026-11-18 (several)",
	"e-2026-11-18": "2026-11-18 14:00 > 2026-11-18 16:00 (given)",
	"e-2026-11-19": "2026-11-19 07:30 > 2026-11-19 12:00 (given)",
	"e-2026-11-20": "2026-11-20 07:30 > 2026-11-20 12:00 (given)",
	"e-2026-12-05": "2026-12-05 07:30 > 2026-12-05 09:00 (assumed)",
	"e-2026-12-06": "2026-12-06 > 2026-12-06 (only-end)",
	"event-1m8wzfrkxxhacy7zgz0fr": "2026-12-09 08:00 > 2026-12-09 09:30 (assumed)",
	"event-1m8wzgds9f1ft6334jede": "2026-12-09 13:00 > 2026-12-13 21:00 (given)",
	"event-1m8wzh1hemzpjgrvsgjq4": "2026-12-22 07:30 > 2026-12-25 21:00 (given)",
	"event-1m8wzj054vdb5jrvq8673": "2026-12-25 19:00 > 2026-12-25 20:30 (assumed)",
	"event-1m8wznsd71m169db7m6zr": "2027-01-01 19:00 > 2027-01-01 20:30 (assumed)",
	"event-1m8wzk7e8dmy6qn3c60h7": "2027-01-01 08:00 > 2027-01-03 16:00 (given)",
	"event-1m8wzpaqzcjtn0m6rvep2": "2027-01-07 19:00 > 2027-01-07 20:30 (assumed)",
};

test("22 buổi đang có: đúng giờ, đúng ngày, đi qua đúng đường của trang (monthEvents)", () => {
	const read = Object.fromEntries(payload.customEvents!.map((event) => [String(event.id), brief(entryTime(findCalendarEntry(payload, event.slug!)!))]));
	assert.equal(Object.keys(read).length, 22);
	assert.deepEqual(read, REAL);
});

test("3 khóa lễ thường kỳ: giờ của chương trình và thời lượng 90 phút, trên một ngày mà lịch có khóa lễ", () => {
	// 08/12/2026 = 30/10 âm (cuối tháng); 16/12 = mùng 8; 09/12 = mùng 1.
	const read = (slug: string, day: string) => brief(entryTime(findCalendarEntry(payload, slug, day)!));
	assert.equal(read("dai-sam-hoi", "2026-12-08"), "2026-12-08 19:00 > 2026-12-08 20:30 (duration)");
	assert.equal(read("tieu-sam-hoi", "2026-12-16"), "2026-12-16 19:00 > 2026-12-16 20:30 (duration)");
	assert.equal(read("cau-quoc-thai-dan-an", "2026-12-09"), "2026-12-09 08:00 > 2026-12-09 09:30 (duration)");
});

const one = (time: string, label = "", second?: TimeSlot) => brief(readEventTime({ startDate: "2027-03-10", endDate: "2027-03-10", slots: [{ label, time }, ...(second ? [second] : [])] })).replaceAll("2027-03-10 ", "");
const many = (...slots: TimeSlot[]) => brief(readEventTime({ startDate: "2027-03-10", endDate: "2027-03-12", slots }));

test("các cách ghi giờ khác nhau", () => {
	for (const text of ["8h", "08h00", "8:00", "8 giờ", "8h sáng", "sáng 8h", "Từ 08h00", "8 giờ 00 phút", "8g00"]) assert.equal(one(text), "08:00 > 09:30 (assumed)", text);
	for (const text of ["19h30", "7h30 tối", "7 giờ rưỡi tối", "Tối 7:30", "19 giờ 30 phút"]) assert.equal(one(text), "19:30 > 21:00 (assumed)", text);
	assert.equal(one("7h30", "Buổi tối"), "19:30 > 21:00 (assumed)", "buổi ghi ở nhãn");
	assert.equal(one("2h", "Thời Khóa Chiều"), "14:00 > 15:30 (assumed)");
	for (const text of ["8h - 10h30", "08h00–10h30", "từ 8h đến 10h30", "8h-10h30 sáng", "8:00 tới 10:30"]) assert.equal(one(text), "08:00 > 10:30 (given)", text);
	assert.equal(one("7h - 9h tối"), "19:00 > 21:00 (given)");
	assert.equal(one("8h sáng - 5h chiều"), "08:00 > 17:00 (given)");
	assert.equal(one("8h - 5h chiều"), "08:00 > 17:00 (given)");
	assert.equal(one("22h - 00h30"), "22:00 > 2027-03-11 00:30 (given)", "qua nửa đêm");
	assert.equal(one("23h00"), "23:00 > 2027-03-11 00:30 (assumed)");
	assert.equal(one("7h30 tối".normalize("NFD")), "19:30 > 21:00 (assumed)", "dấu tổ hợp vẫn đọc được");
	assert.match(one("08h00", "Cả ngày"), /whole-day/, "nhãn nói cả ngày thì không tạm tính 90 phút");
});

test("mơ hồ hay không đọc được thì cả ngày, không đoán", () => {
	const why = (time: string, label = "", second?: TimeSlot) => /\(([\w-]+)\)$/.exec(one(time, label, second))![1];
	assert.equal(why(""), "no-time");
	assert.equal(why("Đến 17h00"), "only-end");
	assert.equal(why("trước 7h"), "only-end");
	assert.equal(why("Cả ngày"), "whole-day");
	assert.equal(why("08h00 và 14h00"), "several");
	assert.equal(why("8h, 14h, 19h"), "several");
	for (const text of ["Sau giờ ngọ", "25h00", "8h75", "14h sáng", "2h", "8h kém 15", "8h ngày 12/3", "14h - 10h", "8h đến trưa"]) assert.equal(why(text), "unreadable", text);
	assert.equal(why("8h - 10h", "", { label: "Buổi chiều", time: "14h - 16h" }), "several");
	assert.equal(why("8h", "", { label: "Buổi chiều", time: "14h" }), "several");
});

test("ô thứ hai là thời lượng hay giờ kết thúc", () => {
	assert.equal(one("19h00", "", { time: "90 phút" }), "19:00 > 20:30 (duration)");
	assert.equal(one("19h00", "", { label: "Thời lượng", time: "2 giờ" }), "19:00 > 21:00 (duration)");
	assert.equal(one("19h00", "", { time: "1 giờ 30 phút" }), "19:00 > 20:30 (duration)");
	assert.equal(one("8h", "", { time: "1 tiếng rưỡi" }), "08:00 > 09:30 (duration)");
	assert.equal(one("8h", "", { label: "Hoàn mãn", time: "17h" }), "08:00 > 17:00 (given)");
	assert.equal(one("8h", "", { time: "đến 11h" }), "08:00 > 11:00 (given)");
});

test("nhiều ngày: có giờ khi biết cả khai khóa và hoàn mãn, còn lại cả ngày từ đầu tới cuối", () => {
	assert.equal(many({ label: "Khai khóa", time: "13h00" }, { label: "Hoàn mãn", time: "11h00" }), "2027-03-10 13:00 > 2027-03-12 11:00 (given)");
	assert.equal(many({ time: "08h00" }), "2027-03-10 > 2027-03-12 (many-days)", "90 phút sẽ làm mất các ngày sau");
	assert.equal(many({ time: "8h - 17h" }), "2027-03-10 > 2027-03-12 (many-days)");
	assert.equal(many(), "2027-03-10 > 2027-03-12 (no-time)");
});

const reason = (time: string, label = "", second?: TimeSlot) => /\(([\w-]+)\)$/.exec(one(time, label, second))![1];

test("chỉ có giờ kết thúc, dù ghi kiểu nào hay ở ô nào: cả ngày, không thành giờ bắt đầu", () => {
	for (const text of ["Đến hết 17h00", "Đến lúc 17h00", "Đến khoảng 17h", "Tới tận 17h00", "Kết thúc 17h00", "Kết thúc lúc 17h00", "Kết thúc vào buổi chiều 5h", "Hoàn mãn 17h", "17h00 hoàn mãn", "Đến chiều Chủ nhật 5h"]) assert.equal(reason(text), "only-end", text);
	for (const label of ["Hoàn mãn", "Kết thúc", "Kết khóa", "Bế mạc"]) {
		assert.equal(reason("17h00", label), "only-end", label);
		assert.equal(reason("", "Khai khóa", { label, time: "17h00" }), "only-end", `mốc 1 trống, mốc 2 ${label}`);
	}
	assert.equal(reason("Kết thúc 16h - 17h"), "unreadable");
	assert.equal(one("14h - 16h", "Lễ hoàn mãn"), "14:00 > 16:00 (given)", "có đủ hai đầu thì nhãn không đổi nghĩa");
	assert.equal(one("8h", "", { time: "Kết thúc 17h" }), "08:00 > 17:00 (given)");
	assert.equal(one("8h", "", { label: "Hoàn mãn", time: "11 giờ 30 phút" }), "08:00 > 11:30 (given)", "giờ hoàn mãn không phải thời lượng 11 tiếng rưỡi");
});

test("am/pm, khuya và từ chỉ buổi đứng trước giờ; còn mơ hồ thì cả ngày", () => {
	for (const text of ["7:00 PM", "7h00 PM", "7:00pm", "7 PM", "7:00 p.m.", "Tối thứ Bảy 7:00 PM", "Tối 7h PM", "19:00 PM", "Tối thứ Bảy 7h", "Buổi tối, lúc 7h", "Tối: 7h00", "19h tối"]) assert.equal(one(text), "19:00 > 20:30 (assumed)", text);
	assert.equal(one("Tối thứ Bảy 7h30"), "19:30 > 21:00 (assumed)");
	assert.equal(one("7h30", "Buổi Tối:"), "19:30 > 21:00 (assumed)", "dấu câu sau từ chỉ buổi ở nhãn");
	for (const text of ["8:00 AM", "8 a.m.", "Sáng Chủ nhật 8h"]) assert.equal(one(text), "08:00 > 09:30 (assumed)", text);
	assert.equal(one("12:00 PM"), "12:00 > 13:30 (assumed)");
	assert.equal(one("12:15 AM"), "00:15 > 01:45 (assumed)");
	assert.equal(one("11h khuya"), "23:00 > 2027-03-11 00:30 (assumed)");
	for (const text of ["7:00 PM - 9:00 PM", "7:00 - 9:00 PM", "Tối thứ Bảy 7h - 9h", "Tối 7h - 9h"]) assert.equal(one(text), "19:00 > 21:00 (given)", text);
	assert.equal(one("Chiều 2h - 4h"), "14:00 > 16:00 (given)");
	assert.equal(one("10:00 - 2:00 PM"), "10:00 > 14:00 (given)");
	for (const text of ["2h khuya", "12h khuya", "5h đêm", "13:00 AM", "Sáng hoặc tối 7h", "Sáng 7h tối", "7h30 thứ Bảy, buổi tối", "8h - 11h khuya", "8 gian hàng"]) assert.equal(reason(text), "unreadable", text);
	assert.equal(one("8h (tối đa hai người mỗi nhà)"), "08:00 > 09:30 (assumed)", "tối đa không phải buổi tối");
});

test("chữ cả ngày kèm giờ bắt đầu vẫn là cả ngày; có đủ hai đầu thì theo giờ", () => {
	for (const text of ["Cả ngày, từ 08h00", "Trọn ngày từ 7h30", "Cả ngày (đến 17h)", "Suốt ngày"]) assert.equal(reason(text), "whole-day", text);
	assert.equal(reason("08h00", "Trọn ngày"), "whole-day");
	assert.equal(one("Cả ngày: 08h00 - 17h00"), "08:00 > 17:00 (given)");
});

test("thời lượng: đọc được các cách ghi thường gặp; không đọc được thì giữ giờ bắt đầu và tạm tính 90 phút", () => {
	for (const time of ["1h30", "90'", "90’", "1,5 tiếng", "1.5 giờ", "1h30'", "90p", "1 tiếng 30 phút"]) {
		assert.equal(one("19h00", "", { time }), "19:00 > 20:30 (duration)", time);
		assert.equal(one("19h00", "", { label: "Thời lượng", time }), "19:00 > 20:30 (duration)", `Thời lượng ${time}`);
	}
	assert.equal(one("19h00", "", { time: "2 tiếng rưỡi" }), "19:00 > 21:30 (duration)");
	for (const time of ["60-90 phút", "tầm 90 phút", "1-2 tiếng"]) assert.equal(one("19h00", "", { time }), "19:00 > 20:30 (assumed)", time);
	assert.equal(one("19h00", "", { label: "Thời lượng", time: "tùy duyên" }), "19:00 > 20:30 (assumed)");
	assert.equal(one("8h", "", { label: "Thời lượng", time: "đến 11h" }), "08:00 > 11:00 (given)");
	assert.equal(reason("8h", "", { label: "Thời lượng", time: "Cả ngày" }), "whole-day");
	assert.equal(reason("8h", "", { label: "Thời lượng", time: "2 ngày" }), "unreadable", "không thu hai ngày thành 90 phút");
	assert.equal(reason("8h", "", { label: "Buổi chiều", time: "2h30" }), "several", "giờ của thời khóa thứ hai, không phải thời lượng");
});

test("nhiều ngày: giờ của mỗi ngày không nối thành một sự kiện liền", () => {
	for (const slots of [
		[{ label: "Khai khóa", time: "8h" }, { label: "Mỗi ngày", time: "đến 17h" }],
		[{ time: "8h" }, { time: "đến 17h" }],
		[{ time: "8h" }, { label: "Mỗi ngày", time: "Kết thúc 17h" }],
		[{ time: "8h" }, { label: "Kết thúc mỗi ngày", time: "17h" }],
		[{ label: "Hằng ngày", time: "8h" }, { label: "Kết thúc", time: "17h" }],
	]) assert.equal(many(...slots), "2027-03-10 > 2027-03-12 (many-days)", JSON.stringify(slots));
	assert.equal(many({ time: "8h" }, { label: "Kết thúc", time: "đến 17h" }), "2027-03-10 08:00 > 2027-03-12 17:00 (given)");
});
