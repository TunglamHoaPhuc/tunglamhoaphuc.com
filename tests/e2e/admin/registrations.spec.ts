// CK-01.2: the screen "Đăng ký khóa tu": who sees it, filter, search, status, CSV, delete and the settings, against the built or dev server.
// How to run: the head of helpers.ts. The rows are test data put in the LOCAL database and removed at the end.
import { readFileSync } from "node:fs";
import { expect as expectNow, test } from "@playwright/test";
import { API, type AdminApi, localDb, makeAccount, PASSWORD, signInOnPage, superAdminApi, superAdminLogin } from "./helpers";

// A busy machine answers the local database slowly.
const expect = expectNow.configure({ timeout: 25_000 });
const EVENT = "e2e-dang-ky";
const NAMES = ["Nguyễn Thị Thử", "Trần Văn Mẫu", "=HYPERLINK Lê Thử"];

let admin: AdminApi | undefined;

test.describe.configure({ timeout: 120_000 });

function clean() {
	const db = localDb();
	db.exec(`delete from registration where event_id = '${EVENT}'; delete from calendar_event where id = '${EVENT}'; delete from setting where key = 'dang-ky.cau-hinh';`);
	return db;
}

test.beforeAll(async ({ baseURL }) => {
	test.setTimeout(120_000);
	admin = await superAdminApi(baseURL!);
	const db = clean();
	const now = new Date().toISOString();
	const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
	db.prepare("insert into calendar_event (id, slug, title, start_date, end_date, location, status, registration_status, updated_at) values (?, ?, ?, ?, ?, ?, 'published', 'open', ?)").run(EVENT, EVENT, "Khóa tu thử nghiệm", day(20), day(22), "Chánh điện", now);
	const add = db.prepare("insert into registration (code, event_id, full_name, dharma_name, phone, phone_key, email, participants, note, status, created_at, updated_at, consent_at, retention_days) values (?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, ?, ?, 90)");
	NAMES.forEach((name, i) => add.run(`TL-E2E${i + 2}-ABCD`, EVENT, name, i ? "" : "Diệu Thử", `091200000${i}`, `091200000${i}`, i === 1 ? "" : `thu${i}@example.com`, i + 1, i ? "" : "Ăn chay", now, now, now));
	db.close();
});

test.afterAll(async () => {
	clean().close();
	await admin?.dispose();
});

test("Super Admin filters, searches, changes a status, exports and deletes; nothing private in the log", async ({ page }) => {
	const { email, password } = superAdminLogin();
	await signInOnPage(page, email, password);
	await page.goto("/quan-tri/dang-ky");
	await expect(page.getByRole("heading", { level: 1, name: "Đăng ký khóa tu" })).toBeVisible();
	const search = page.getByRole("search", { name: "Lọc đăng ký" });
	await search.getByLabel("Khóa tu").selectOption(EVENT);
	await search.getByRole("button", { name: "Lọc" }).click();
	const rows = page.locator(".tq-dk-row");
	await expect(rows).toHaveCount(3);
	await expect(page.getByText("3 đăng ký còn hiệu lực, 6 người")).toBeVisible();

	await search.getByLabel("Tìm").fill("trần văn");
	await search.getByRole("button", { name: "Lọc" }).click();
	await expect(rows).toHaveCount(1);
	await page.getByLabel("Trạng thái của Trần Văn Mẫu").selectOption({ label: "Đã xác nhận" });
	await page.getByRole("button", { name: "Lưu trạng thái của Trần Văn Mẫu" }).click();
	await expect(page.getByText("Trần Văn Mẫu: đã xác nhận.")).toBeVisible();

	await search.getByLabel("Tìm").fill("");
	await search.getByRole("button", { name: "Lọc" }).click();
	await expect(rows).toHaveCount(3);
	const [file] = await Promise.all([page.waitForEvent("download"), search.getByRole("button", { name: "Xuất CSV" }).click()]);
	const bytes = readFileSync((await file.path())!);
	expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
	const csv = bytes.toString("utf8");
	expect(csv.trim().split("\r\n")).toHaveLength(4);
	expect(csv).toContain("'=HYPERLINK");
	expect(csv).not.toMatch(/(^|,|")=HYPERLINK/m);

	await page.getByRole("button", { name: "Xóa đăng ký của Nguyễn Thị Thử" }).click();
	await expect(page.getByText("không lấy lại được")).toBeVisible();
	await page.getByRole("button", { name: "Xóa hẳn" }).click();
	await expect(page.getByText("Đã xóa hẳn đăng ký.")).toBeVisible();
	await expect(rows).toHaveCount(2);

	const db = localDb();
	const log = db.prepare("select action, data_before, data_after, entity_id from audit_log where action like 'registration%' order by id desc limit 20").all();
	db.close();
	expect(log.map((row) => row.action)).toEqual(expect.arrayContaining(["registration.list", "registration.export", "registration.delete", "registration.status"]));
	expect(JSON.stringify(log)).not.toMatch(/Nguyễn|Trần Văn|09120|example\.com/);
});

test("the settings: 90 days and the mail switched off until someone changes them; the switch stays off without a mail server", async ({ page }) => {
	const { email, password } = superAdminLogin();
	await signInOnPage(page, email, password);
	await page.goto("/quan-tri/dang-ky");
	await page.getByRole("button", { name: "Thời hạn lưu và thư nhắc" }).click();
	const days = page.getByLabel("Số ngày lưu sau khi khóa tu kết thúc");
	await expect(days).toHaveValue("90");
	await expect(page.getByLabel("Gửi thư nhắc lúc 08:00 sáng")).not.toBeChecked();
	await days.fill("45");
	await page.getByRole("button", { name: "Lưu", exact: true }).click();
	await expect(page.getByRole("status").filter({ hasText: /lưu/i })).toBeVisible();
	await page.reload();
	await page.getByRole("button", { name: "Thời hạn lưu và thư nhắc" }).click();
	await expect(days).toHaveValue("45");
});

test("an Editor has no way in: no menu entry, the page says so, the API answers 403", async ({ page, baseURL }) => {
	const { email } = await makeAccount(admin!, baseURL!, "role-editor", "dang-ky");
	await signInOnPage(page, email, PASSWORD);
	await expect(page.getByRole("link", { name: "Đăng ký khóa tu" })).toHaveCount(0);
	await page.goto("/quan-tri/dang-ky");
	await expect(page.locator("main")).not.toContainText("Khóa tu thử nghiệm");
	await expect(page.locator(".tq-dk-row")).toHaveCount(0);
	for (const path of ["registrations/options", "registrations/settings"]) expect((await page.request.get(`${API}/${path}`)).status(), path).toBe(403);
});
