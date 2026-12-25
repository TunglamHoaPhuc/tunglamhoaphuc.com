// CK-01.4: the reminder job against a mail server on this machine, through the real worker-mailer. Nothing leaves the machine.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import { encryptSecret } from "../../../src/admin/crypto";
import { registrationReminderJob } from "../../../src/admin/registrations/jobs";
import { openWorkerMailer } from "../../../src/admin/registrations/mailSession";
import { qrMatrix, qrTable } from "../../../src/admin/registrations/qr";
import { sendReminders } from "../../../src/admin/registrations/reminder";
import { DEFAULT_BODY, DEFAULT_SUBJECT, fill, SAMPLE, templateProblem } from "../../../src/admin/registrations/template";
import { readMail, startFakeSmtp, type FakeSmtp } from "../helpers/fakeSmtp";
import { addEvent, addRegistration, registrationWorld } from "../helpers/registrationWorld";
import { count } from "../helpers/specialWorld";

const KEY = Buffer.alloc(32, 3).toString("base64");
/** 08:00 in Vietnam on 8 January: the course begins on the 10th. */
const NOW = new Date("2027-01-08T01:00:00Z");

let smtp: FakeSmtp;
beforeEach(async () => void (smtp = await startFakeSmtp()));
afterEach(async () => {
	await smtp.close();
	vi.restoreAllMocks();
});

async function ready(enabled = true) {
	const w = await registrationWorld();
	const set = w.raw.prepare("INSERT INTO setting (key, value) VALUES (?, ?)");
	set.run("mail.smtp", JSON.stringify({ host: "smtp.example.test", port: 587, secure: false, username: "thu", passwordEnc: await encryptSecret("mat-khau-gia", KEY), fromName: "Tùng Lâm Hòa Phúc", fromEmail: "thu@example.test" }));
	set.run("dang-ky.cau-hinh", JSON.stringify({ days: 90, version: 1, reminder: { enabled, subject: DEFAULT_SUBJECT, body: DEFAULT_BODY } }));
	addEvent(w.raw, "a", { title: "Khóa tu thử nghiệm", notes: "Mang theo áo ấm." });
	return w;
}
const run = (w: Awaited<ReturnType<typeof ready>>, now = NOW) => sendReminders(w.db, KEY, openWorkerMailer, now);
const rows = (w: Awaited<ReturnType<typeof ready>>) => w.raw.prepare("SELECT registration_id AS id, status, error FROM registration_reminder ORDER BY registration_id").all();

// Real sockets and a real SMTP exchange: on a busy machine five seconds are not enough, and a run cut short would go on mailing into the next test.
describe("the reminder job", { timeout: 60_000 }, () => {
	it("sends one mail each to whoever is still registered and has an address, and a second run sends none", async () => {
		const w = await ready();
		const people = Array.from({ length: 7 }, (_, i) => addRegistration(w.raw, "a", { email: `nguoi-${i}@example.test`, status: i % 2 ? "confirmed" : "new" }));
		addRegistration(w.raw, "a", { email: "da-huy@example.test", status: "cancelled" });
		addRegistration(w.raw, "a", { email: "" });
		addEvent(w.raw, "hom-khac", { start_date: "2027-01-11", end_date: "2027-01-11" });
		addRegistration(w.raw, "hom-khac", { email: "hom-khac@example.test" });
		addEvent(w.raw, "an", { status: "hidden" });
		addRegistration(w.raw, "an", { email: "khoa-an@example.test" });
		addEvent(w.raw, "xoa", { deleted_at: "2027-01-01" });
		addRegistration(w.raw, "xoa", { email: "khoa-xoa@example.test" });

		expect(await run(w)).toEqual({ sent: 7, rejected: 0, unknown: 0 });
		expect(smtp.mails.map((mail) => mail.to).sort()).toEqual(people.map((_, i) => `nguoi-${i}@example.test`));
		expect(smtp.connections()).toBe(1);
		expect(await run(w)).toEqual({ sent: 0, rejected: 0, unknown: 0 });
		await registrationReminderJob.run({ DB: w.db, ADMIN_ENC_KEY: KEY }, NOW);
		expect(smtp.mails).toHaveLength(7);
		expect(rows(w).every((row) => row.status === "sent")).toBe(true);
	});

	it("never sends one mailbox more than five for the same day, however many registrations carry it", async () => {
		const w = await ready();
		for (let i = 0; i < 9; i++) addRegistration(w.raw, "a", { email: i % 2 ? "Nan-Nhan@example.test" : "nan-nhan@example.test" });
		addRegistration(w.raw, "a", { email: "nguoi-that@example.test" });
		expect(await run(w)).toEqual({ sent: 6, rejected: 0, unknown: 0 });
		expect(smtp.mails.filter((mail) => mail.to.toLowerCase() === "nan-nhan@example.test")).toHaveLength(5);
		expect(await run(w)).toEqual({ sent: 0, rejected: 0, unknown: 0 });
	});

	it("sends one mail each when two runs overlap", async () => {
		const w = await ready();
		for (let i = 0; i < 12; i++) addRegistration(w.raw, "a", { email: `chong-${i}@example.test` });
		const [one, two] = await Promise.all([run(w), run(w)]);
		expect(one.sent + two.sent).toBe(12);
		expect(new Set(smtp.mails.map((mail) => mail.to)).size).toBe(12);
		expect(smtp.mails).toHaveLength(12);
	});

	it("does nothing while the switch is off (as it is at first) or without a mail server", async () => {
		const off = await ready(false);
		addRegistration(off.raw, "a");
		expect(await run(off)).toMatchObject({ skipped: "off", sent: 0 });
		off.raw.exec("DELETE FROM setting WHERE key = 'dang-ky.cau-hinh'");
		expect(await run(off)).toMatchObject({ skipped: "off" });
		const bare = await ready();
		addRegistration(bare.raw, "a");
		bare.raw.exec("DELETE FROM setting WHERE key = 'mail.smtp'");
		expect(await run(bare)).toMatchObject({ skipped: "smtp" });
		expect([smtp.mails.length, count(bare.raw, "registration_reminder"), count(off.raw, "registration_reminder")]).toEqual([0, 0, 0]);
	});

	it("carries the calendar file and the QR code of the registration code, and the words the owner wrote", async () => {
		const w = await ready();
		addRegistration(w.raw, "a", { full_name: "Nguyễn Thị $& <Thử>", code: "TL-7K2M-9QXD", email: "mot@example.test", participants: 2 });
		await run(w);
		const mail = readMail(smtp.mails[0].raw);
		expect(mail.subject).toBe("Nhắc lịch 10/01/2027: Khóa tu thử nghiệm");
		expect(mail.text).toContain("Kính gửi Nguyễn Thị $& <Thử>,");
		for (const part of ["Mã đăng ký: TL-7K2M-9QXD", "10/01/2027 đến 12/01/2027, Khai khóa 08h00, Hoàn mãn 16h00", "Y phục: Trang nghiêm", "Lưu ý: Mang theo áo ấm.", "https://www.tunglamhoaphuc.com/lich-tu-hoc/dia-chi-a"]) expect(mail.text).toContain(part);
		expect(mail.html).toContain("&#60;Thử&#62;");
		expect(mail.html).not.toContain("<Thử>");
		expect(mail.html).toContain(qrTable(await qrMatrix("TL-7K2M-9QXD")));
		expect(mail.files.map(({ name, type }) => `${name} ${type}`)).toEqual(["lich-khoa-tu.ics text/calendar", "ma-qr-dang-ky.png image/png"]);
		const ics = mail.files[0].bytes.toString("utf8");
		expect(ics).toContain("UID:lich-a@tunglamhoaphuc.com");
		expect(ics).toContain("DTSTART:20270110T010000Z");
		expect(ics).toContain("DTEND:20270112T090000Z");
		// The picture is a real PNG that says the code: read back with pngjs, which `qrcode` brings along.
		const require = createRequire(import.meta.url);
		const png = (createRequire(require.resolve("qrcode"))("pngjs") as { PNG: { sync: { read(bytes: Buffer): { width: number; height: number; data: Buffer } } } }).PNG.sync.read(mail.files[1].bytes);
		const matrix = await qrMatrix("TL-7K2M-9QXD");
		expect(png.width).toBe((matrix.size + 8) * 10);
		for (let row = 0; row < matrix.size; row++) for (let column = 0; column < matrix.size; column++) expect(png.data[((row + 4) * 10 + 5) * png.width * 4 + ((column + 4) * 10 + 5) * 4] === 0).toBe(matrix.dark(row, column));
	});

	it("goes on past a refused address, and never sends again a mail whose fate is not known", async () => {
		const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
		const w = await ready();
		for (const name of ["mot", "tu-choi", "dut-day", "bon"]) addRegistration(w.raw, "a", { email: `${name}@example.test` });
		addRegistration(w.raw, "a", { email: "hai@x.test>\r\nRCPT TO:<la@x.test" });
		smtp.behave.refuse = (to) => to.startsWith("tu-choi");
		smtp.behave.dropAfterData = (to) => to.startsWith("dut-day");
		expect(await run(w)).toEqual({ sent: 2, rejected: 2, unknown: 1 });
		smtp.behave.dropAfterData = undefined;
		expect(await run(w)).toEqual({ sent: 0, rejected: 0, unknown: 0 });
		expect(smtp.mails.map((mail) => mail.to)).toEqual(["mot@example.test", "dut-day@example.test", "bon@example.test"]);
		expect(rows(w).map((row) => `${row.status} ${row.error}`.trim())).toEqual(["sent", "failed refused", "unknown connection", "sent", "failed address"]);
		const said = JSON.stringify(quiet.mock.calls) + JSON.stringify(w.raw.prepare("SELECT * FROM audit_log").all());
		expect(said).not.toContain("@example.test\"");
		expect(said).not.toMatch(/tu-choi|dut-day/);
	});

	it("uses up nobody's mail when the server refuses the account: a later run still sends", async () => {
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		const w = await ready();
		addRegistration(w.raw, "a", { email: "mot@example.test" });
		smtp.behave.refuseLogin = true;
		expect(await run(w)).toMatchObject({ sent: 0, stopped: true });
		expect(count(w.raw, "registration_reminder")).toBe(0);
		smtp.behave.refuseLogin = false;
		expect(await run(w)).toMatchObject({ sent: 1 });
	});
});

describe("the words of the mail", () => {
	it("knows its placeholders and drops a line that has nothing to say", () => {
		expect(templateProblem(DEFAULT_BODY, true)).toBeNull();
		expect(templateProblem(DEFAULT_SUBJECT, false)).toBeNull();
		expect(templateProblem("{la}", false)).toContain("{la}");
		expect(fill("Lưu ý: {luu_y}\nMã: {ma_dang_ky}", { ...SAMPLE, luu_y: "" })).toBe(`Mã: ${SAMPLE.ma_dang_ky}`);
	});
});
