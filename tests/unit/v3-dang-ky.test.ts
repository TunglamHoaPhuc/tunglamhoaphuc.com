// CK-01.1: đăng ký khóa tu trên trang công khai. Chạy đúng mã của route (submitRegistration) trên SQLite, lần lượt với bản chép schema và với chính
// các migration của www. Điều được giữ: hợp lệ thì đúng một dòng, gửi lặp và gửi cùng lúc không thành hai, khóa đóng/đầy/đã qua bị từ chối ở máy chủ,
// máy gửi rác bị chặn, địa chỉ mạng và thông tin người gửi không lọt ra đâu, và chưa có bảng thì trang vẫn chạy.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";
import { courseDays, courseTimes } from "@/lib/dang-ky/format";
import { counterKey, isConfirmCode, issueToken, MIN_FILL_MS, readToken, registrationCode, vietnamDay } from "@/lib/dang-ky/protect";
import { CONFIG_KEY, DEFAULT_DAYS, keepNote, MAX_DAYS, phoneKey, readRegistration } from "@/lib/dang-ky/rules";
import { keepDays, openCourses, readConfirmation, saltOf, saltOfToday } from "@/lib/dang-ky/store";
import { DUPLICATES_PER_HOUR, PER_HOUR, submitRegistration, type Reply } from "@/lib/dang-ky/submit";
import { createFakeD1 } from "../helpers/d1";
import { registrationDb, SKIP_WWW, wwwDb, type RegistrationDb } from "../helpers/registration-db";

const NOW = new Date("2026-12-25T03:00:00.000Z");
const later = (ms: number, from = NOW) => new Date(from.getTime() + ms);
const PERSON = { eventId: "ev-1", fullName: "Nguyễn Thị Thử", dharmaName: "Diệu Thử", phone: "0912 345 678", email: "thu@example.com", participants: "2", note: "Ăn chay", consent: true };

/** Mỗi lần gửi một phút khác nhau khi không nói rõ, để phanh theo phút (dùng chung trong tiến trình) không lẫn giữa các ca. */
let network = 0;
const newIp = () => `10.1.${Math.floor(++network / 250)}.${network % 250}`;

const tokenFrom = async (db: RegistrationDb, at = NOW) => issueToken(await saltOfToday(db.d1, at), await keepDays(db.d1), at);

function request(body: unknown, { ip = newIp(), origin = "https://chua.test", type = "application/json" }: { ip?: string; origin?: string | null; type?: string } = {}) {
	return new Request("https://chua.test/api/dang-ky", {
		method: "POST",
		headers: { host: "chua.test", "content-type": type, "cf-connecting-ip": ip, ...(origin ? { origin } : {}) },
		body: typeof body === "string" ? body : JSON.stringify(body),
	});
}

async function send(db: RegistrationDb, body: Record<string, unknown>, options: Parameters<typeof request>[1] & { at?: Date } = {}) {
	const response = await submitRegistration(request(body, options), db.d1, options.at ?? later(10_000));
	return { status: response.status, headers: response.headers, reply: (await response.json()) as Reply & { [key: string]: unknown } };
}

const count = async (db: RegistrationDb) => Number((await db.rows("select count(*) as n from registration"))[0].n);

function flow(make: () => RegistrationDb) {
	test("gửi hợp lệ: đúng một dòng, số điện thoại chuẩn hóa, lưu lúc đồng ý và số ngày đã hứa", async () => {
		const db = make();
		db.event();
		db.exec(`insert into setting (key, value${(await db.rows("select name from pragma_table_info('setting') where name = 'updated_at'")).length ? ", updated_at" : ""}) values ('${CONFIG_KEY}', '{"days":30}'${(await db.rows("select name from pragma_table_info('setting') where name = 'updated_at'")).length ? ", ''" : ""})`);
		const { status, headers, reply } = await send(db, { ...PERSON, the: await tokenFrom(db) });
		assert.equal(status, 200);
		assert.match(headers.get("cache-control") ?? "", /no-store/);
		assert.ok(reply.ok && /^\/dang-ky\/xac-nhan\/[\w-]{43}$/.test(reply.den));
		const [row, ...more] = await db.rows("select * from registration");
		assert.equal(more.length, 0);
		assert.deepEqual([row.event_id, row.full_name, row.dharma_name, row.phone, row.phone_key, row.email, row.participants, row.note, row.status, row.retention_days, row.consent_at], ["ev-1", "Nguyễn Thị Thử", "Diệu Thử", "0912345678", "0912345678", "thu@example.com", 2, "Ăn chay", "new", 30, later(10_000).toISOString()]);
		assert.match(String(row.code), /^TL-[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/);
		assert.doesNotMatch(String(row.confirm_hash), new RegExp(reply.den.split("/").at(-1)!), "mã xác nhận gốc không nằm trong D1");
	});

	test("trang xác nhận: chỉ mã, trạng thái và buổi tu; mã khác hay mã hỏng thì không có gì", async () => {
		const db = make();
		db.event();
		const { reply } = await send(db, { ...PERSON, the: await tokenFrom(db) });
		assert.ok(reply.ok);
		const code = reply.den.split("/").at(-1)!;
		assert.ok(isConfirmCode(code));
		const found = await readConfirmation(db.d1, code);
		assert.deepEqual(Object.keys(found ?? {}).sort(), ["code", "course", "live", "status"]);
		assert.equal(found?.course.title, "Khóa tu thử");
		assert.equal(found?.live, true);
		assert.doesNotMatch(JSON.stringify(found), /Nguyễn|Diệu|0912|example\.com|Ăn chay/);
		assert.equal(await readConfirmation(db.d1, `${code.slice(0, -1)}${code.endsWith("A") ? "B" : "A"}`), null);
		assert.equal(isConfirmCode("TL-ABCD-2345"), false, "mã đăng ký không mở được trang");
		db.exec("update calendar_event set status = 'draft'");
		assert.equal((await readConfirmation(db.d1, code))?.live, false);
	});

	test("gửi lại cùng biểu mẫu: vẫn một dòng, về đúng trang xác nhận cũ, kể cả khi khóa vừa đóng", async () => {
		const db = make();
		db.event();
		const the = await tokenFrom(db);
		const first = await send(db, { ...PERSON, the });
		const again = await send(db, { ...PERSON, the });
		db.exec("update calendar_event set registration_status = 'closed'");
		const closed = await send(db, { ...PERSON, the });
		assert.deepEqual([again.reply, closed.reply], [first.reply, first.reply]);
		assert.equal(await count(db), 1);
	});

	test("cùng số điện thoại, biểu mẫu khác: không thêm dòng, không lộ mã hay thông tin của đăng ký cũ", async () => {
		const db = make();
		db.event();
		const first = await send(db, { ...PERSON, the: await tokenFrom(db) });
		const [{ code }] = await db.rows("select code from registration");
		const other = await send(db, { ...PERSON, fullName: "Người Khác", phone: "+84 912.345.678", email: "", the: await tokenFrom(db) });
		assert.equal(other.status, 409);
		assert.equal(await count(db), 1);
		const words = JSON.stringify(other.reply);
		assert.ok(first.reply.ok);
		for (const secret of [String(code), first.reply.den, "Nguyễn", "Diệu", "example.com", "0912"]) assert.ok(!words.includes(secret), `lộ ${secret}`);
		assert.equal("den" in other.reply, false);
	});

	test("đăng ký đã hủy thì số đó đăng ký lại được; số khác và khóa khác không bị chặn", async () => {
		const db = make();
		db.event();
		db.event({ id: "ev-2", slug: "khoa-hai" });
		await send(db, { ...PERSON, the: await tokenFrom(db) });
		db.exec("update registration set status = 'cancelled'");
		assert.equal((await send(db, { ...PERSON, the: await tokenFrom(db) })).status, 200);
		assert.equal((await send(db, { ...PERSON, phone: "0987654321", the: await tokenFrom(db) })).status, 200);
		assert.equal((await send(db, { ...PERSON, eventId: "ev-2", the: await tokenFrom(db) })).status, 200);
		assert.equal(await count(db), 4);
	});

	test("hai mươi lượt gửi cùng lúc với một số điện thoại: đúng một dòng", async () => {
		const db = make();
		db.event();
		const same = await tokenFrom(db);
		const tokens = await Promise.all(Array.from({ length: 20 }, (_, i) => (i % 2 ? same : tokenFrom(db))));
		const answers = await Promise.all(tokens.map((the) => send(db, { ...PERSON, the })));
		assert.equal(await count(db), 1);
		assert.ok(answers.every(({ status }) => status === 200 || status === 409));
		assert.ok(answers.some(({ status }) => status === 200));
	});

	for (const [name, change] of [
		["đóng", { registration_status: "closed" }],
		["đầy", { registration_status: "full" }],
		["nháp", { status: "draft" }],
		["trong thùng rác", { deleted_at: "2026-12-20T00:00:00.000Z" }],
		["đã qua", { start_date: "2026-12-20", end_date: "2026-12-21" }],
	] as const)
		test(`khóa ${name}: máy chủ từ chối, không ghi dòng nào, không nằm trong danh sách đang mở`, async () => {
			const db = make();
			db.event(change);
			const { status, reply } = await send(db, { ...PERSON, the: await tokenFrom(db) });
			assert.equal(status, 409);
			assert.equal(!reply.ok && reply.ma, "dong");
			assert.equal(await count(db), 0);
			assert.deepEqual(await openCourses(db.d1, NOW), []);
		});

	test("khóa hôm nay: còn nhận tới giờ kết thúc, sau đó thì thôi", async () => {
		const db = make();
		db.event({ start_date: "2026-12-25", end_date: "2026-12-25", times: '[{"label":"","time":"14:00 - 17:00"}]' });
		const before = new Date("2026-12-25T09:59:00.000Z"); // 16:59 giờ Việt Nam, xong lúc 17:00
		const past = new Date("2026-12-25T10:00:00.000Z");
		assert.equal((await openCourses(db.d1, before)).length, 1);
		assert.deepEqual(await openCourses(db.d1, past), []);
		assert.equal((await send(db, { ...PERSON, the: await tokenFrom(db, new Date("2026-12-25T09:50:00.000Z")) }, { at: past })).status, 409);
		assert.equal(await count(db), 0);
	});
}

describe("trên bản chép schema", () => flow(registrationDb));
describe("trên chính các migration của www", { skip: SKIP_WWW }, () => flow(wwwDb));

test("chặn ở cửa: Origin lạ hoặc thiếu, không phải JSON, quá dài, ô bẫy, thẻ giả, gửi quá nhanh, chưa đồng ý", async () => {
	const db = registrationDb();
	db.event();
	const the = await tokenFrom(db);
	const good = { ...PERSON, the };
	const status = async (...args: Parameters<typeof send> extends [unknown, ...infer Rest] ? Rest : never) => (await send(db, ...args)).status;
	assert.equal(await status(good, { origin: "https://xau.test" }), 403);
	assert.equal(await status(good, { origin: null }), 403);
	assert.equal(await status(good, { origin: "null" }), 403);
	assert.equal(await status(good, { type: "application/x-www-form-urlencoded" }), 400);
	assert.equal(await status({ ...good, note: "a".repeat(9000) }), 400);
	assert.equal(await status({ ...good, website: "https://spam.test" }), 400);
	assert.equal(await status({ ...good, the: "" }), 400);
	assert.equal(await status({ ...good, the: `${the.slice(0, -2)}zz` }), 409, "thẻ sai chữ ký: phải lấy thẻ mới");
	assert.equal(await status(good, { at: later(MIN_FILL_MS - 1) }), 400);
	assert.equal(await status({ ...good, consent: false }), 422);
	assert.equal(await status({ ...good, consent: "true" }), 422);
	assert.equal(await count(db), 0);
	assert.equal(await status(good), 200);
});

test("số ngày trên thẻ không sửa được, và là số đã hiện trên biểu mẫu dù admin đổi giữa chừng", async () => {
	const db = registrationDb();
	db.event();
	const the = await tokenFrom(db);
	const forged = the.replace(".90.", ".700.");
	assert.notEqual(forged, the);
	assert.equal((await send(db, { ...PERSON, the: forged })).status, 409);
	db.exec(`insert into setting values ('${CONFIG_KEY}', '{"days":400}')`);
	assert.equal((await send(db, { ...PERSON, the })).status, 200);
	assert.equal((await db.rows("select retention_days from registration"))[0].retention_days, 90);
});

test("biểu mẫu mở trước nửa đêm vẫn gửi được; mở từ hôm kia thì nhận thẻ mới và gửi lại được", async () => {
	const db = registrationDb();
	db.event();
	const night = new Date("2026-12-24T16:59:00.000Z"); // 23:59 ngày 24 giờ Việt Nam
	const the = await tokenFrom(db, night);
	assert.equal((await send(db, { ...PERSON, the }, { at: later(120_000, night) })).status, 200);
	const old = await send(db, { ...PERSON, phone: "0987654321", the }, { at: later(2 * 86_400_000, night) });
	assert.equal(old.status, 409);
	assert.ok(!old.reply.ok && old.reply.ma === "het-han" && old.reply.the);
	assert.equal((await send(db, { ...PERSON, phone: "0987654321", the: old.reply.the }, { at: later(2 * 86_400_000 + 5_000, night) })).status, 200);
});

test("giới hạn theo giờ cho mỗi mạng: tổng lượt gửi và lượt dò số đã đăng ký; mạng khác không bị vạ lây", async () => {
	const db = registrationDb();
	db.event();
	await send(db, { ...PERSON, the: await tokenFrom(db) });
	const ip = "10.9.0.1";
	const probe = async (at: Date) => (await send(db, { ...PERSON, the: await tokenFrom(db) }, { ip, at })).status;
	// Mỗi lượt cách nhau 5 giây để không chạm phanh theo phút.
	for (let i = 0; i < DUPLICATES_PER_HOUR; i++) assert.equal(await probe(later(10_000 + i * 5_000)), 409);
	assert.equal(await probe(later(80_000)), 429);
	// Số chưa đăng ký cũng nhận đúng câu đó, không thì hai câu trả lời khác nhau vẫn cho biết ai đã đăng ký.
	assert.equal((await send(db, { ...PERSON, phone: "0987654329", the: await tokenFrom(db) }, { ip, at: later(85_000) })).status, 429);
	assert.equal((await send(db, { ...PERSON, phone: "0987654321", the: await tokenFrom(db) }, { ip: "10.9.0.2" })).status, 200);

	const busy = "10.9.0.3";
	const key = await counterKey(await saltOfToday(db.d1, NOW), "gui", busy, NOW);
	db.exec(`insert into registration_throttle values ('${key}', '${vietnamDay(NOW)}', ${PER_HOUR})`);
	assert.equal((await send(db, { ...PERSON, phone: "0987654322", the: await tokenFrom(db) }, { ip: busy })).status, 429);
	assert.equal((await send(db, { ...PERSON, phone: "0987654322", the: await tokenFrom(db) }, { ip: busy, at: later(3_600_000) })).status, 200, "giờ sau thì được");
});

test("không lưu địa chỉ mạng: bảng đếm chỉ có HMAC, muối và số đếm cũ hơn hôm qua bị xóa", async () => {
	const db = registrationDb();
	db.event();
	const ip = "203.0.113.77";
	await send(db, { ...PERSON, the: await tokenFrom(db) }, { ip });
	const dump = JSON.stringify([await db.rows("select * from registration_throttle"), await db.rows("select * from registration"), await db.rows("select * from registration_salt")]);
	assert.doesNotMatch(dump, /203\.0\.113/);
	const [first] = await db.rows("select salt from registration_salt");
	await saltOfToday(db.d1, later(2 * 86_400_000));
	assert.equal((await db.rows("select * from registration_throttle")).length, 0);
	const salts = await db.rows("select day, salt from registration_salt");
	assert.equal(salts.length, 1);
	assert.notEqual(salts[0].salt, first.salt);
});

test("D1 hỏng giữa chừng: báo lỗi lịch sự, nhật ký không có thông tin người gửi", async (t) => {
	const db = registrationDb();
	db.event();
	const the = await tokenFrom(db);
	db.exec("drop table registration");
	const lines: unknown[] = [];
	t.mock.method(console, "error", (...args: unknown[]) => void lines.push(args));
	const { status, reply } = await send(db, { ...PERSON, the });
	assert.equal(status, 500);
	assert.equal(reply.ok, false);
	assert.equal(lines.length, 1);
	assert.doesNotMatch(JSON.stringify([lines, reply]), /Nguyễn|0912|example|registration/);
});

test("chưa có bảng của phần đăng ký (trước migration), hoặc không có D1: không khóa nào mở, không trang nào hỏng", async () => {
	const old = createFakeD1();
	assert.deepEqual(await openCourses(old, NOW), []);
	old.exec("alter table calendar_event add registration_status text default 'closed'");
	old.insert("calendar_event", { id: "a", slug: "a", title: "A", start_date: "2027-01-01", end_date: "2027-01-01", registration_status: "open" });
	assert.deepEqual(await openCourses(old, NOW), [], "cột đã có từ trước nhưng bảng của biểu mẫu thì chưa");
	assert.equal(await keepDays(old), DEFAULT_DAYS);
	assert.equal(await readConfirmation(old, "A".repeat(43)), null);
	assert.deepEqual(await openCourses(null), []);
	assert.equal(await readConfirmation(null, "A".repeat(43)), null);
	assert.equal((await submitRegistration(request(PERSON), null)).status, 503);
});

test("số điện thoại: nhiều cách viết một số, số nước ngoài có mã nước, chữ lạ bị từ chối", () => {
	for (const typed of ["0912345678", "0912 345 678", "0912.345.678", "+84912345678", "84 912-345-678", "0084912345678", "(+84) 912 345 678"]) assert.equal(phoneKey(typed), "0912345678", typed);
	assert.equal(phoneKey("024 3933 1234"), "02439331234");
	assert.equal(phoneKey("+1 415 555 0100"), "+14155550100");
	for (const typed of ["", "123", "0112345678", "091234567", "09123456789", "+84112345678", "abc", "0912345678x", "+0912345678", null, 912345678]) assert.equal(phoneKey(typed), "", String(typed));
});

test("kiểm từng ô: báo đúng ô sai, cắt ký tự ẩn, số người và ghi chú có giới hạn", () => {
	const bad = readRegistration({ eventId: "", fullName: " 1 ", phone: "12", email: "a@b", participants: "0", note: "x".repeat(501), consent: false });
	assert.deepEqual(Object.keys(bad.errors ?? {}).sort(), ["consent", "email", "eventId", "fullName", "note", "participants", "phone"]);
	assert.ok(readRegistration({ ...PERSON, fullName: "Mua ngay https://spam.test" }).errors?.fullName);
	assert.ok(readRegistration({ ...PERSON, fullName: "Xem ngay tai ten-mien-xau.com de nhan qua" }).errors?.fullName);
	for (const fullName of ["Ng.Văn An", "Nguyễn T.Tâm", "Anh/Chị Lê Vân"]) assert.equal(readRegistration({ ...PERSON, fullName }).errors?.fullName, undefined, fullName);
	for (const participants of ["1.5", "-1", "51", "", "1e1"]) assert.ok(readRegistration({ ...PERSON, participants }).errors?.participants, participants);
	const ok = readRegistration({ ...PERSON, fullName: "  Nguyễn\u202e  Thị\u0000 Thử ", email: "", dharmaName: undefined, note: "a\r\n\r\n\r\n\r\nb" });
	assert.equal(ok.errors, null);
	assert.deepEqual([ok.value?.fullName, ok.value?.email, ok.value?.dharmaName, ok.value?.note], ["Nguyễn Thị Thử", "", "", "a\n\nb"]);
});

test("thẻ và mã: muối khác không đọc được, muối hết hạn không tìm ra, mã đăng ký không trùng", async () => {
	const db = registrationDb();
	const salt = await saltOfToday(db.d1, NOW);
	const token = await issueToken(salt, 90, NOW);
	assert.equal((await readToken(token, salt))?.days, 90);
	assert.equal(await readToken(token, { ...salt, salt: "khac" }), null);
	assert.equal(await saltOf(db.d1, "2026-12-20", NOW), null);
	assert.equal(new Set(Array.from({ length: 5000 }, registrationCode)).size, 5000);
});

test("chữ trên trang: ngày, giờ, và câu về thời hạn lưu theo số admin đặt", () => {
	assert.equal(courseDays({ startDate: "2027-01-10", endDate: "2027-01-10" }), "10/01/2027");
	assert.equal(courseDays({ startDate: "2027-01-10", endDate: "2027-01-12" }), "10/01/2027 – 12/01/2027");
	assert.equal(courseTimes({ times: [{ label: "Sáng", time: "08:00 - 11:00" }, { label: "", time: "" }, { label: "", time: "14:00" }] }), "Sáng 08:00 - 11:00, 14:00");
	assert.match(keepNote(45), /sau 45 ngày kể từ khi khóa tu kết thúc/);
});

test("trang và API không vào bộ đệm; trang xác nhận noindex và không lặp lại địa chỉ của mình", () => {
	const config = readFileSync("next.config.ts", "utf8");
	for (const source of ["/dang-ky", "/dang-ky/xac-nhan/:ma"]) assert.match(config, new RegExp(`source: '${source}', headers: \\[\\{ key: 'Cache-Control', value: 'private, no-store' \\}`));
	const page = readFileSync("src/app/(public)/dang-ky/xac-nhan/[ma]/page.tsx", "utf8");
	assert.match(page, /robots: \{ index: false, follow: false \}/);
	assert.match(page, /canonical: canonicalUrl\("\/dang-ky"\)/);
	assert.doesNotMatch(page, /pageMetadata/);
	for (const file of ["src/app/(public)/dang-ky/page.tsx", "src/app/(public)/dang-ky/xac-nhan/[ma]/page.tsx", "src/app/api/dang-ky/route.ts"]) assert.match(readFileSync(file, "utf8"), /export const dynamic = "force-dynamic"/, file);
});

const WWW = process.env.TLHP_WWW_SRC ? path.join(process.env.TLHP_WWW_SRC, "admin/registrations") : "";
test("khớp với admin: khóa cấu hình, số ngày mặc định và lớn nhất, cách đọc giờ, lưu ý trang phục", { skip: WWW && existsSync(WWW) ? false : "TLHP_WWW_SRC chưa đặt, hoặc www chưa có phần đăng ký" }, () => {
	const config = readFileSync(path.join(WWW, "config.ts"), "utf8");
	assert.ok(config.includes(`CONFIG_KEY = "${CONFIG_KEY}"`) && config.includes(`DEFAULT_DAYS = ${DEFAULT_DAYS};`) && config.includes(`MAX_DAYS = ${MAX_DAYS};`));
	const body = (text: string) => text.replace(/\r\n/g, "\n");
	assert.ok(body(readFileSync(path.join(WWW, "eventTime.ts"), "utf8")).endsWith(body(readFileSync("src/lib/calendar/event-time.ts", "utf8"))), "eventTime.ts của admin là bản chép của event-time.ts");
	const dress = /DRESS_NOTE\s*=\s*("[^"]+")/;
	assert.equal(dress.exec(readFileSync(path.join(WWW, "template.ts"), "utf8"))?.[1], dress.exec(readFileSync("src/lib/calendar/calendar-entry.ts", "utf8"))?.[1]);
});

test("thẻ mới trao khi trang mở quá lâu gửi lại được ngay, không bắt người dùng đợi như vừa mở trang", async () => {
	const db = registrationDb();
	db.event();
	const the = await tokenFrom(db, later(-3 * 86_400_000));
	const old = await send(db, { ...PERSON, the });
	assert.ok(!old.reply.ok && old.reply.ma === "het-han" && old.reply.the);
	assert.equal((await send(db, { ...PERSON, the: old.reply.the }, { at: later(10_500) })).status, 200);
	assert.equal(await count(db), 1);
});
