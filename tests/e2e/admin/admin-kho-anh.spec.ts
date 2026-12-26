import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { localDb, makeAccount, signInOnPage, superAdminApi, superAdminLogin } from "./helpers";

// /quan-tri/trang-kho-anh: the header and the mốc of the Kho Ảnh Tư Liệu page, each with its own draft. It runs against the
// REAL admin API and the LOCAL D1 (see the head of helpers.ts). KA_SHOTS=<folder> also saves a screenshot of the screen.
test.skip(({ isMobile }) => isMobile, "the admin flows are checked on the desktop project");
test.setTimeout(100_000);

function storedSetting(key: string): unknown {
	const db = localDb();
	try {
		const row = db.prepare("SELECT value FROM setting WHERE key = ?").get(key) as { value: string } | undefined;
		return row ? JSON.parse(row.value) : undefined;
	} finally {
		db.close();
	}
}

function clearPageSettings() {
	const db = localDb();
	try {
		db.prepare("DELETE FROM setting WHERE key LIKE 'page.kho-anh.%'").run();
	} finally {
		db.close();
	}
}

async function shot(page: Page, name: string) {
	const dir = process.env.KA_SHOTS;
	if (!dir) return;
	mkdirSync(dir, { recursive: true });
	await page.screenshot({ path: `${dir}/${name}.png`, fullPage: true });
}

const card = (page: Page, block: string) => page.locator(`section[data-block="${block}"]`);

test.describe("Trang Kho Ảnh Tư Liệu", () => {
	test("save a draft, publish it, add and drop mốc", async ({ page, baseURL }) => {
		const admin = await superAdminApi(baseURL!);
		await admin.dispose();
		clearPageSettings();
		const { email, password } = superAdminLogin();
		await signInOnPage(page, email, password);
		await page.goto("/quan-tri/trang-kho-anh");
		await expect(page.getByRole("heading", { name: "Trang Kho Ảnh Tư Liệu", level: 1 })).toBeVisible({ timeout: 60_000 });
		const header = card(page, "header");
		const moc = card(page, "moc");
		await expect(header).toContainText("Đang dùng nội dung mặc định của trang");
		await expect(header.getByLabel("Tiêu đề trang")).toHaveValue("Kho Ảnh Tư Liệu");
		await expect(moc).toContainText("Chưa có mốc nào.");

		// a mốc typed but not saved stays when the other card is saved
		await moc.getByRole("button", { name: "Thêm mốc" }).click();
		const first = moc.getByRole("group", { name: "Mốc mới" });
		await expect(first.getByLabel("Năm")).toBeFocused();
		await first.getByLabel("Nhãn").fill("Khai sơn");
		await header.getByLabel("Tiêu đề trang").fill("Kho Ảnh bản thử");
		await header.getByRole("button", { name: "Lưu nháp" }).click();
		await expect(header).toContainText("Đã lưu bản nháp. Trang công khai chưa đổi.");
		await expect(header).toContainText("Đang có bản nháp chưa xuất bản");
		expect(storedSetting("page.kho-anh.header.draft")).toMatchObject({ title: "Kho Ảnh bản thử" });
		expect(storedSetting("page.kho-anh.header")).toBeUndefined();
		await expect(moc.getByLabel("Nhãn")).toHaveValue("Khai sơn");

		// a mốc with no year is refused beside its own field, and nothing is saved
		await moc.getByRole("button", { name: "Lưu nháp" }).click();
		await expect(moc.getByText("Nhập năm từ 1900 đến 2100.")).toBeVisible();
		await expect(moc.getByLabel("Năm")).toBeFocused();
		expect(storedSetting("page.kho-anh.moc.draft")).toBeUndefined();

		await moc.getByLabel("Năm").fill("2024");
		await moc.getByRole("button", { name: "Thêm mốc" }).click();
		const added = moc.getByRole("group", { name: "Mốc mới" });
		await added.getByLabel("Năm").fill("2015");
		await moc.getByRole("group", { name: "Mốc 2015" }).getByLabel("Mô tả").fill("Những ngày đầu");
		await expect(moc.getByRole("group", { name: "Mốc 2015" })).toContainText("Đang có 3 chữ.");
		await moc.getByRole("group", { name: "Mốc 2015" }).getByLabel("Đang bật").uncheck();
		await moc.getByRole("button", { name: "Xuất bản" }).click();
		await expect(moc).toContainText("Đã xuất bản. Trang Kho Ảnh Tư Liệu sẽ đổi trong vòng vài phút.");
		expect(storedSetting("page.kho-anh.moc")).toEqual([
			{ year: 2015, label: "", text: "Những ngày đầu", imageMediaId: null, enabled: false },
			{ year: 2024, label: "Khai sơn", text: "", imageMediaId: null, enabled: true },
		]);
		await shot(page, "trang-kho-anh");

		await header.getByRole("button", { name: "Bỏ nháp" }).click();
		await expect(header).toContainText("Đã bỏ bản nháp.");
		await expect(header.getByLabel("Tiêu đề trang")).toHaveValue("Kho Ảnh Tư Liệu");
		expect(storedSetting("page.kho-anh.header.draft")).toBeUndefined();

		// leaving with something typed asks first
		await moc.getByRole("button", { name: "Bỏ mốc 2015" }).click();
		await moc.getByRole("button", { name: "Hoàn tác" }).click();
		await expect(moc.getByRole("group", { name: "Mốc 2015" }).getByLabel("Mô tả")).toHaveValue("Những ngày đầu");
		await moc.getByRole("button", { name: "Bỏ mốc 2015" }).click();
		await page.getByRole("link", { name: "Trang chủ", exact: true }).first().click();
		await expect(page.getByText("Còn thay đổi chưa lưu.")).toBeVisible();
		await page.getByRole("button", { name: "Ở lại" }).click();
		await expect(page).toHaveURL(/\/quan-tri\/trang-kho-anh$/);

		// narrow screen: no sideways scroll
		await page.setViewportSize({ width: 390, height: 800 });
		expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
		await shot(page, "trang-kho-anh-390");
		clearPageSettings();
	});

	test("an author sees the page and cannot change it", async ({ page, baseURL }) => {
		const admin = await superAdminApi(baseURL!);
		const author = await makeAccount(admin, baseURL!, "role-author", "kho-anh");
		await admin.dispose();
		await signInOnPage(page, author.email, author.password);
		await page.goto("/quan-tri/trang-kho-anh");
		await expect(card(page, "header").getByLabel("Tiêu đề trang")).toBeDisabled({ timeout: 60_000 });
		await expect(card(page, "moc").getByRole("button", { name: "Thêm mốc" })).toHaveCount(0);
		await expect(page.getByRole("button", { name: /Lưu nháp|Xuất bản/ })).toHaveCount(0);
		await expect(card(page, "header")).toContainText("Bạn chỉ có quyền xem khối này.");
	});
});
