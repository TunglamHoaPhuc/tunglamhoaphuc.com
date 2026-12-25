import { expect, test } from "@playwright/test";
import { localDb, signInOnPage, superAdminApi, superAdminLogin } from "./helpers";

// RV-11.3: the "Quỳnh Nhai Cam Lộ Tự" block of /quan-tri/cau-hinh, saved on its own, against the REAL admin API and the LOCAL D1 (see the
// head of helpers.ts). QN_SHOTS=<folder> also saves a screenshot at 1440 and 390 px.
test.skip(({ isMobile }) => isMobile, "the admin flows are checked on the desktop project");
test.setTimeout(100_000);
// Saving goes through three requests on a machine that may be busy.
const SLOW = { timeout: 15_000 };

const KEY = "site.quynh-nhai";
function onDb<T>(run: (db: ReturnType<typeof localDb>) => T): T {
	const db = localDb();
	try {
		return run(db);
	} finally {
		db.close();
	}
}
const clear = () => onDb((db) => db.prepare("DELETE FROM setting WHERE key = ?").run(KEY));
test.beforeEach(clear);
test.afterEach(clear);

test("the links are saved apart from the temple's details, refused when not https, and a late save is told so", async ({ page, baseURL }) => {
	const admin = await superAdminApi(baseURL!);
	const { email, password } = superAdminLogin();
	await signInOnPage(page, email, password);
	await page.goto("/quan-tri/cau-hinh");
	const form = page.getByRole("form", { name: "Quỳnh Nhai Cam Lộ Tự" });
	const save = form.getByRole("button", { name: "Lưu liên kết Quỳnh Nhai" });
	await expect(form.getByLabel("Facebook")).toHaveValue("", { timeout: 30_000 });

	await form.getByLabel("Facebook").fill("http://facebook.example.test/quynh-nhai");
	await save.click();
	await expect(form.getByText("Địa chỉ phải đầy đủ và bắt đầu bằng https://").first()).toBeVisible(SLOW);

	await form.getByLabel("Facebook").fill("https://facebook.example.test/quynh-nhai");
	await save.click();
	await expect(form.getByText("Đã lưu liên kết Quỳnh Nhai Cam Lộ Tự.")).toBeVisible(SLOW);
	expect(JSON.parse((onDb((db) => db.prepare("SELECT value FROM setting WHERE key = ?").get(KEY)) as { value: string }).value)).toEqual({ facebook: "https://facebook.example.test/quynh-nhai", website: "", version: 1 });

	if (process.env.QN_SHOTS) {
		for (const width of [1440, 390]) {
			await page.setViewportSize({ width, height: 900 });
			await form.scrollIntoViewIfNeeded();
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
			await form.screenshot({ path: `${process.env.QN_SHOTS}/sau-cau-hinh-quynh-nhai-${width}.png` });
		}
	}

	// Someone else saves in between: this page's next save is refused and changes nothing.
	expect((await admin.call("PUT", "settings/quynh-nhai", { facebook: "", website: "https://quynh-nhai.example.test", version: 1 })).status).toBe(200);
	await form.getByLabel("Trang web").fill("https://khac.example.test");
	await save.click();
	await expect(form.getByText(/Người khác vừa sửa mục này/)).toBeVisible(SLOW);
	expect((onDb((db) => db.prepare("SELECT value FROM setting WHERE key = ?").get(KEY)) as { value: string }).value).toContain("https://quynh-nhai.example.test");
});
