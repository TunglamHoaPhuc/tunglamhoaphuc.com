import { expect, test } from "@playwright/test";
import { localDb, makeAccount, signInOnPage, superAdminApi, superAdminLogin } from "./helpers";

// /quan-tri/tro-ly-ai (RV-03.5): bật, tắt và đặt trần cho trợ lý hỏi đáp. Chạy với API admin thật và D1 CỤC BỘ (đầu tệp helpers.ts).
test.skip(({ isMobile }) => isMobile, "the admin flows are checked on the desktop project");
test.setTimeout(120_000);

const KEY = "tro-ly-ai.cau-hinh";
function resetTo(asked: number) {
	const db = localDb();
	try {
		db.prepare("DELETE FROM setting WHERE key = ?").run(KEY);
		db.prepare("INSERT INTO assistant_usage (day, asked) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET asked = excluded.asked").run(new Date().toISOString().slice(0, 10), asked);
	} finally {
		db.close();
	}
}

test("mặc định tắt; bật và đặt trần, sai số thì báo ngay ở ô, hai người cùng sửa thì người sau được báo", async ({ page, baseURL }) => {
	const admin = await superAdminApi(baseURL!);
	resetTo(12);
	const { email, password } = superAdminLogin();
	await signInOnPage(page, email, password);
	await page.getByRole("link", { name: "Trợ lý hỏi đáp" }).click();
	await expect(page.getByRole("heading", { level: 1, name: "Trợ lý hỏi đáp" })).toBeVisible();
	const on = page.getByLabel("Bật trợ lý hỏi đáp trên trang công khai");
	const cap = page.getByLabel("Số câu trả lời tối đa mỗi ngày");
	const save = page.getByRole("button", { name: "Lưu", exact: true });
	await expect(on).not.toBeChecked();
	await expect(cap).toHaveValue("100");
	await expect(page.getByText("Hôm nay đã trả lời 12 trên 100 câu.")).toBeVisible();

	await cap.fill("301");
	await save.click();
	await expect(page.locator(".tq-field-error")).toHaveText("Nhập số nguyên từ 1 đến 300.");

	await cap.fill("50");
	await on.check();
	await save.click();
	await expect(page.getByText("Trợ lý đang bật", { exact: false })).toBeVisible();
	await expect(page.getByText("Hôm nay đã trả lời 12 trên 50 câu.")).toBeVisible();

	expect((await admin.call("PUT", "assistant/settings", { on: false, dailyCap: 20, version: 1 })).status).toBe(200);
	await cap.fill("60");
	await save.click();
	await expect(page.getByText("Người khác vừa sửa cấu hình này", { exact: false })).toBeVisible();
	await page.reload();
	await expect(cap).toHaveValue("20");
	await expect(on).not.toBeChecked();
	if (process.env.ANH) await page.screenshot({ path: `${process.env.ANH}/admin-tro-ly-ai-1440.png`, fullPage: true });
	await page.setViewportSize({ width: 390, height: 844 });
	if (process.env.ANH) await page.screenshot({ path: `${process.env.ANH}/admin-tro-ly-ai-390.png`, fullPage: true });
	expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test("Biên tập viên không thấy mục trong menu và không mở được trang", async ({ page, baseURL }) => {
	const admin = await superAdminApi(baseURL!);
	const editor = await makeAccount(admin, baseURL!, "role-editor", "tro-ly");
	await signInOnPage(page, editor.email, editor.password);
	await expect(page.getByRole("link", { name: "Trợ lý hỏi đáp" })).toHaveCount(0);
	await page.goto("/quan-tri/tro-ly-ai");
	await expect(page.getByText("Không có quyền truy cập")).toBeVisible();
});
