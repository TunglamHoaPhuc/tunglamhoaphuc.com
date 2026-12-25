// CK-01.2: the screen "Đăng ký khóa tu" through the API: lists, search, status, export, removal, settings, rights and the log.
import { describe, expect, it } from "vitest";
import { purgeExpired } from "../../../src/admin/registrations/purge";
import { csvLine } from "../../../src/admin/registrations/csv";
import { encryptSecret } from "../../../src/admin/crypto";
import { addEvent, addRegistration, registrationWorld } from "../helpers/registrationWorld";
import { count } from "../helpers/specialWorld";

const logOf = (raw: Awaited<ReturnType<typeof registrationWorld>>["raw"]) => JSON.stringify(raw.prepare("SELECT * FROM audit_log WHERE action LIKE 'registration%'").all());
const SMTP = async () => JSON.stringify({ host: "smtp.example.test", port: 587, secure: false, username: "thu", passwordEnc: await encryptSecret("mat-khau-gia", Buffer.alloc(32, 3).toString("base64")), fromName: "Tùng Lâm Hòa Phúc", fromEmail: "thu@example.test" });

async function exported(w: Awaited<ReturnType<typeof registrationWorld>>, email: string, body: object) {
	const response = await (await w.as(email)).call("POST", "registrations/export", body);
	return { response, file: response.data as { filename: string; csv: string; count: number } };
}

describe("registrations: the list", () => {
	it("filters by course and status, pages, and finds by name, code, email and phone", async () => {
		const w = await registrationWorld();
		addEvent(w.raw, "a");
		addEvent(w.raw, "b");
		for (let i = 0; i < 7; i++) addRegistration(w.raw, "a");
		addRegistration(w.raw, "b", { full_name: "Đặng Thị Thử", phone: "0912345678", email: "dang-thu@example.test", code: "TL-TIMK-IEMX", status: "confirmed" });
		const admin = await w.as("admin@example.test");
		const find = async (body: object) => (await admin.call("POST", "registrations/search", body)).data;
		expect(await find({})).toMatchObject({ page: 1, pageSize: 30, total: 8 });
		const second = await find({ eventId: "a", page: 2, pageSize: 5 });
		expect([second.rows.length, second.total]).toEqual([2, 7]);
		expect((await find({ status: "confirmed" })).rows).toHaveLength(1);
		for (const q of ["đặng thị", "ĐẶNG", "Thử", "tl-timk", "dang-thu@", "0912 345", "+84912345678", "912.345.678"]) expect([q, (await find({ q, eventId: "b" })).rows.map((row: { code: string }) => row.code)]).toEqual([q, ["TL-TIMK-IEMX"]]);
		expect((await find({ q: "%" })).rows).toEqual([]);
		const options = (await admin.call("GET", "registrations/options")).data.events;
		expect(options.find((event: { id: string }) => event.id === "a")).toMatchObject({ registrations: 7, people: 7, open: true });
	});

	it("is closed to whoever has no right: Editor, Author and a visitor get nothing", async () => {
		const w = await registrationWorld();
		addEvent(w.raw, "a");
		const id = addRegistration(w.raw, "a");
		for (const who of ["editor", "author"]) {
			const c = await w.as(`${who}@example.test`);
			for (const [method, path, body] of [["GET", "registrations/options"], ["POST", "registrations/search", {}], ["POST", "registrations/export", {}], ["GET", "registrations/settings"], ["PATCH", `registrations/${id}`, { status: "confirmed", version: 1 }], ["DELETE", `registrations/${id}`]] as const)
				expect([who, method, path, (await c.call(method, path, body)).status]).toEqual([who, method, path, 403]);
		}
		expect((await w.client().call("GET", "registrations/options")).status).toBe(401);
		expect(count(w.raw, "registration")).toBe(1);
	});

	it("writes down that a list was read, and nothing of the people in it or of the words searched for", async () => {
		const w = await registrationWorld();
		addEvent(w.raw, "a");
		addRegistration(w.raw, "a", { full_name: "Người Rất Riêng", phone: "0987654321", email: "rieng@example.test", note: "ghi chú riêng" });
		const admin = await w.as("admin@example.test");
		await admin.call("POST", "registrations/search", { q: "Rất Riêng" });
		expect(count(w.raw, "audit_log", "action = 'registration.list'")).toBe(1);
		await exported(w, "admin@example.test", { q: "0987654321" });
		expect(count(w.raw, "audit_log", "action = 'registration.export'")).toBe(1);
		await admin.call("PATCH", "registrations/1", { status: "confirmed", version: 1 });
		await admin.call("DELETE", "registrations/1");
		const log = logOf(w.raw);
		for (const secret of ["Riêng", "0987654321", "rieng@", "ghi chú", "TL-"]) expect([secret, log.includes(secret)]).toEqual([secret, false]);
	});
});

describe("registrations: changing", () => {
	it("changes a status once per version, and refuses to bring back a row whose phone signed up again", async () => {
		const w = await registrationWorld();
		addEvent(w.raw, "a");
		const first = addRegistration(w.raw, "a", { phone: "0900000009" });
		const admin = await w.as("admin@example.test");
		const change = (id: number, status: string, version: number) => admin.call("PATCH", `registrations/${id}`, { status, version });
		expect((await change(first, "cancelled", 1)).data).toMatchObject({ status: "cancelled", version: 2 });
		expect((await change(first, "confirmed", 1)).status).toBe(409);
		addRegistration(w.raw, "a", { phone: "0900000009" });
		const back = await change(first, "new", 2);
		expect([back.status, back.error.code]).toEqual([409, "duplicate"]);
		expect((await change(999, "new", 1)).status).toBe(404);
		expect((await admin.call("PATCH", "registrations/x' OR 1=1", { status: "new", version: 1 })).status).toBe(404);
		expect((await admin.call("PATCH", `registrations/${first}`, { status: "la", version: 2 })).status).toBe(400);
		expect(count(w.raw, "audit_log", "action = 'registration.status'")).toBe(1);
	});

	it("removes a row for good, with its reminder", async () => {
		const w = await registrationWorld();
		addEvent(w.raw, "a");
		const id = addRegistration(w.raw, "a");
		w.raw.prepare("INSERT INTO registration_reminder (registration_id, event_date, claimed_at) VALUES (?, '2027-01-10', '2027')").run(id);
		const admin = await w.as("admin@example.test");
		expect((await admin.call("DELETE", `registrations/${id}`)).status).toBe(200);
		expect([count(w.raw, "registration"), count(w.raw, "registration_reminder")]).toEqual([0, 0]);
		expect((await admin.call("DELETE", `registrations/${id}`)).status).toBe(404);
	});
});

describe("registrations: the CSV", () => {
	it("opens in Excel: UTF-8 mark, CRLF, quoted cells, a phone that keeps its zero, and no live formula", async () => {
		const w = await registrationWorld();
		addEvent(w.raw, "a", { title: 'Khóa "Tĩnh, lặng"' });
		addRegistration(w.raw, "a", { full_name: '=HYPERLINK("http://xau.test")', dharma_name: "@SUM(1)", note: "+1\nhai dòng", phone: "0912345678", email: "-a@example.test", participants: 3 });
		const { response, file } = await exported(w, "admin@example.test", { eventId: "a" });
		expect(response.status).toBe(200);
		expect(file.filename).toMatch(/^dang-ky-khoa-tu-\d{4}-\d\d-\d\d\.csv$/);
		// What the browser writes to the disk: Blob keeps the mark, so Excel reads the file as UTF-8.
		expect([...new Uint8Array(await new Blob([file.csv]).arrayBuffer()).slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
		const { csv } = file;
		expect(csv).toContain('"Khóa ""Tĩnh, lặng"""');
		expect(csv).toContain(`"'=HYPERLINK(""http://xau.test"")","'@SUM(1)","0912 345 678","'-a@example.test","3","'+1\nhai dòng"`);
		expect(csv.endsWith("\r\n")).toBe(true);
		expect(csv.split("\r\n")).toHaveLength(3);
	});

	it("disarms every way a cell can start a formula", () => {
		for (const start of ["=", "+", "-", "@", "\t=", "\r=", "\n=", " =", "\u00a0=", "＝", "\ufeff="]) expect([start, csvLine([`${start}1`])[1]]).toEqual([start, "'"]);
		expect(csvLine(["Nguyễn Văn A", 2])).toBe('"Nguyễn Văn A","2"\r\n');
	});

	it("exports more than one page of rows", async () => {
		const w = await registrationWorld();
		addEvent(w.raw, "a");
		for (let i = 0; i < 503; i++) addRegistration(w.raw, "a");
		const { file } = await exported(w, "admin@example.test", {});
		expect(file.count).toBe(503);
		expect(file.csv.trimEnd().split("\r\n")).toHaveLength(504);
	});
});

describe("registrations: settings and keeping time", () => {
	const mail = { enabled: false, subject: "Nhắc lịch {ngay}", body: "Kính gửi {ho_ten}, mã {ma_dang_ky}" };

	it("starts with 90 days and the mail off, and checks what is typed", async () => {
		const w = await registrationWorld();
		const admin = await w.as("admin@example.test");
		const start = (await admin.call("GET", "registrations/settings")).data;
		expect(start).toMatchObject({ days: 90, version: 0, smtpReady: false, reminder: { enabled: false } });
		const put = (patch: object) => admin.call("PUT", "registrations/settings", { days: 60, reminder: mail, version: 0, ...patch });
		expect((await put({ days: 0 })).error.fields.days).toBeTruthy();
		expect((await put({ days: 1.5 })).status).toBe(400);
		expect((await put({ reminder: { ...mail, body: "không có mã" } })).error.fields["reminder.body"]).toContain("{ma_dang_ky}");
		expect((await put({ reminder: { ...mail, subject: "{ten_la}" } })).error.fields["reminder.subject"]).toContain("{ten_la}");
		expect((await put({ reminder: { ...mail, enabled: true } })).error.fields["reminder.enabled"]).toContain("máy chủ thư");
		expect((await put({})).data).toMatchObject({ days: 60, version: 1 });
		expect((await put({ days: 30 })).status).toBe(409);
		w.raw.prepare("INSERT INTO setting (key, value) VALUES ('mail.smtp', ?)").run(await SMTP());
		expect((await put({ version: 1, reminder: { ...mail, enabled: true } })).data).toMatchObject({ version: 2, smtpReady: true, reminder: { enabled: true } });
		expect(count(w.raw, "audit_log", "action = 'registration.config'")).toBe(2);
	});

	it("removes what is past its time: the days promised, or fewer when the setting is now lower", async () => {
		const w = await registrationWorld();
		addEvent(w.raw, "cu", { start_date: "2026-09-01", end_date: "2026-09-03" });
		addEvent(w.raw, "thung-rac", { start_date: "2026-09-01", end_date: "2026-09-03", deleted_at: "2026-10-01" });
		addEvent(w.raw, "moi");
		const keep = [addRegistration(w.raw, "moi")];
		addRegistration(w.raw, "cu", { retention_days: 90 });
		addRegistration(w.raw, "thung-rac", { retention_days: 90 });
		w.raw.exec("INSERT INTO registration_salt VALUES ('2026-11-30', 'x', ''), ('2026-12-02', 'y', ''); INSERT INTO registration_throttle VALUES ('k1', '2026-11-30', 1), ('k2', '2026-12-02', 1)");
		// 3 September + 90 days = 2 December: kept that day, gone the day after.
		expect(await purgeExpired(w.db, new Date("2026-12-02T10:00:00+07:00"))).toEqual({ removed: 0 });
		expect(await purgeExpired(w.db, new Date("2026-12-03T02:00:00+07:00"))).toEqual({ removed: 2 });
		expect(w.raw.prepare("SELECT id FROM registration").all()).toEqual(keep.map((id) => ({ id })));
		expect(w.raw.prepare("SELECT day FROM registration_salt").all()).toEqual([{ day: "2026-12-02" }]);
		expect(count(w.raw, "registration_throttle")).toBe(1);
		expect(count(w.raw, "audit_log", "action = 'registration.expire' AND user_id IS NULL")).toBe(1);
		// The setting goes down to 10 days: the promise of 90 does not keep the row longer.
		addEvent(w.raw, "gan", { start_date: "2026-11-01", end_date: "2026-11-01" });
		addRegistration(w.raw, "gan", { retention_days: 90 });
		w.raw.prepare("INSERT INTO setting (key, value) VALUES ('dang-ky.cau-hinh', '{\"days\":10}')").run();
		expect(await purgeExpired(w.db, new Date("2026-12-03T02:00:00+07:00"))).toEqual({ removed: 1 });
		// And up to 400: the 90 days promised still hold.
		w.raw.prepare("UPDATE setting SET value = '{\"days\":400}' WHERE key = 'dang-ky.cau-hinh'").run();
		addRegistration(w.raw, "cu", { retention_days: 90 });
		expect(await purgeExpired(w.db, new Date("2026-12-03T02:00:00+07:00"))).toEqual({ removed: 1 });
	});

	it("leaves registrations out of the backup file, like the table itself", async () => {
		const { EXCLUDED_TABLES } = await import("../../../src/admin/ops/backup");
		for (const table of ["registration", "registration_reminder", "registration_salt", "registration_throttle"]) expect(EXCLUDED_TABLES).toContain(table);
	});
});
