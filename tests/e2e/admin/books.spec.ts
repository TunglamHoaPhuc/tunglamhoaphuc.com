import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { localDb, signInOnPage, superAdminApi, superAdminLogin, unwrap, type AdminApi } from "./helpers";

// RV-24.3, the screens of /quan-tri/sach against the REAL admin API and the LOCAL D1 (see the head of helpers.ts): a book with two volumes
// and three chapters, written with the editor, a real PDF, saved as a draft, published, changed, sent to the trash and brought back. Every
// text says that it is a test. SACH_SHOTS=<folder> also saves a picture of every screen at 1440 and 375; SACH_KEEP=1 leaves the book
// published at the end, to look at it on the public site.
test.describe.configure({ mode: "serial" });
test.skip(({ isMobile }) => isMobile, "the phone width is set by the test itself");
test.setTimeout(600_000);

const mark = Date.now().toString(36);
const TITLE = `Sách thử ${mark}`;
let admin: AdminApi;
let bookId = "";
test.beforeAll(async ({ baseURL }) => {
	test.setTimeout(120_000);
	admin = await superAdminApi(baseURL!);
});
test.afterAll(async () => {
	await admin?.dispose();
});

/** The smallest file a PDF reader opens: one empty page. */
function pdf(): Buffer {
	const objects = ["<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Kids[3 0 R]/Count 1>>", "<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Resources<</Font<</F1 5 0 R>>>>/Contents 4 0 R>>", "", "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"];
	const stream = "BT /F1 18 Tf 40 100 Td (Tep PDF thu nghiem) Tj ET";
	objects[3] = `<</Length ${stream.length}>>\nstream\n${stream}\nendstream`;
	let out = "%PDF-1.4\n";
	const starts = objects.map((object, index) => {
		const at = out.length;
		out += `${index + 1} 0 obj\n${object}\nendobj\n`;
		return at;
	});
	const xref = out.length;
	out += `xref\n0 6\n0000000000 65535 f \n${starts.map((at) => `${String(at).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
	return Buffer.from(out, "latin1");
}

async function look(page: Page, name: string) {
	for (const [width, height] of [[1440, 900], [375, 812]] as const) {
		await page.setViewportSize({ width, height });
		await page.evaluate(() => window.scrollTo(0, 0));
		await page.waitForTimeout(250);
		const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
		expect(wide, `${name} at ${width}: no sideways scroll`).toBeLessThanOrEqual(0);
		if (process.env.SACH_SHOTS) {
			mkdirSync(process.env.SACH_SHOTS, { recursive: true });
			await page.screenshot({ path: `${process.env.SACH_SHOTS}/${name}-${width}.png`, fullPage: true });
		}
	}
	await page.setViewportSize({ width: 1440, height: 900 });
}
const outline = (page: Page) => page.getByRole("region", { name: "Mục lục" });
const openBook = async (page: Page) => {
	await page.goto(`/quan-tri/sach/${bookId}`);
	await expect(page.getByRole("heading", { level: 1, name: TITLE })).toBeVisible({ timeout: 60_000 });
};
async function chapter(page: Page, volume: string, title: string, text: string) {
	await openBook(page);
	const box = outline(page).getByRole("group", { name: volume, exact: true });
	await box.getByLabel(`Chương mới của ${volume}`).fill(title);
	await box.getByRole("button", { name: "Thêm chương" }).click();
	await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible({ timeout: 60_000 });
	await page.getByRole("textbox", { name: "Nội dung chương" }).fill(text);
	await page.getByRole("button", { name: "Lưu nháp chương" }).click();
	await expect(page.getByText("Đã lưu nháp. Trang công khai đổi sau khi xuất bản sách.")).toBeVisible({ timeout: 30_000 });
}

test("a book is written, published, changed, thrown away and brought back", async ({ page }) => {
	const { email, password } = superAdminLogin();
	await signInOnPage(page, email, password);

	await page.goto("/quan-tri/sach");
	await page.getByRole("button", { name: "Thêm sách" }).click();
	await page.getByRole("button", { name: "Tạo sách" }).click();
	await expect(page.getByText("Nhập tên sách.")).toBeVisible();
	await page.getByLabel("Tên sách").fill(TITLE);
	await page.getByRole("button", { name: "Tạo sách" }).click();
	await expect(page.getByRole("heading", { level: 1, name: TITLE })).toBeVisible({ timeout: 60_000 });
	bookId = decodeURIComponent(page.url().split("/").pop()!);

	// nothing to publish yet: said on the page, not on the site
	await page.getByRole("button", { name: "Xuất bản sách" }).click();
	await expect(page.locator('[data-focus="sach-ket-qua"]')).toContainText("chương", { timeout: 30_000 });

	await outline(page).getByLabel("Quyển mới").fill("Quyển Hạ");
	await outline(page).getByRole("button", { name: "Thêm quyển" }).click();
	await expect(outline(page).getByRole("group", { name: "Quyển Hạ" })).toBeVisible({ timeout: 30_000 });
	await chapter(page, "Quyển 1", "Mở đầu", "Đây là nội dung thử nghiệm của chương mở đầu.");
	await chapter(page, "Quyển 1", "Phát tâm Bồ đề", "Nội dung thử nghiệm: phát tâm Bồ đề là gốc của mọi hạnh lành.");
	await chapter(page, "Quyển Hạ", "Lời kết", "Nội dung thử nghiệm của lời kết.");
	await look(page, "admin-chuong");

	await openBook(page);
	const one = outline(page).getByRole("group", { name: "Quyển 1", exact: true });
	await one.getByRole("button", { name: "Đưa Phát tâm Bồ đề lên" }).click();
	await expect(one.getByRole("listitem").first()).toContainText("1. Phát tâm Bồ đề", { timeout: 30_000 });
	await one.getByRole("button", { name: "Đưa Mở đầu lên" }).click();
	await expect(one.getByRole("listitem").first()).toContainText("1. Mở đầu", { timeout: 30_000 });

	await page.getByLabel("Tác giả").fill("Người soạn thử");
	await page.getByLabel("Giới thiệu").fill("Sách thử nghiệm, không phải ấn phẩm của chùa.");
	await page.getByRole("checkbox", { name: "Người trẻ" }).check();
	const allow = page.getByRole("checkbox", { name: /^Cho tải PDF/ });
	await expect(allow).not.toBeChecked();
	await expect(allow).toBeDisabled();
	await page.getByLabel("Chọn tệp PDF").setInputFiles({ name: "không phải.pdf", mimeType: "application/pdf", buffer: Buffer.from("chỉ là chữ") });
	await expect(page.getByRole("group", { name: "Tệp PDF" }).getByRole("alert")).toBeVisible({ timeout: 30_000 });
	await page.getByLabel("Chọn tệp PDF").setInputFiles({ name: "Bản in thử.pdf", mimeType: "application/pdf", buffer: pdf() });
	await expect(page.getByText(/^Bản in thử\.pdf \(/)).toBeVisible({ timeout: 30_000 });
	await allow.check();
	await page.getByRole("button", { name: "Lưu nháp thông tin sách" }).click();
	await expect(page.getByText("Đã lưu nháp. Trang công khai đổi sau khi xuất bản.")).toBeVisible({ timeout: 30_000 });

	await page.getByRole("button", { name: "Xuất bản sách" }).click();
	await expect(page.getByText(/^Đã xuất bản\./)).toBeVisible({ timeout: 30_000 });
	await expect(page.getByText("Đang hiện trên trang").first()).toBeVisible();
	await look(page, "admin-sach");
	const db = localDb();
	const live = JSON.parse((db.prepare("SELECT published_json AS doc FROM book WHERE id = ?").get(bookId) as { doc: string }).doc);
	db.close();
	expect(live).toMatchObject({ title: TITLE, pdfAllowed: true, audiences: ["nguoi-tre"] });
	expect(live.volumes.map((volume: { title: string; chapters: { slug: string }[] }) => [volume.title, volume.chapters.map((item) => item.slug)])).toEqual([["Quyển 1", ["mo-dau", "phat-tam-bo-de"]], ["Quyển Hạ", ["loi-ket"]]]);

	await page.goto("/quan-tri/sach");
	await expect(page.getByRole("link", { name: TITLE })).toBeVisible({ timeout: 60_000 });
	await page.getByText("Nhóm độc giả của năm sách đang có sẵn trên trang").click();
	await expect(page.getByRole("group", { name: "Lời Dạy Của Đức Phật" })).toBeVisible({ timeout: 30_000 });
	await look(page, "admin-danh-sach");
	if (process.env.SACH_KEEP) return;

	await openBook(page);
	await page.getByRole("button", { name: "Xóa sách" }).click();
	await page.getByRole("button", { name: "Chuyển vào thùng rác" }).click();
	await page.waitForURL("**/quan-tri/sach", { timeout: 60_000 });
	await expect(page.getByRole("link", { name: TITLE })).toHaveCount(0);
	unwrap(await admin.call("POST", `trash/book/${bookId}/restore`));
	await openBook(page);
	await expect(outline(page).getByRole("listitem")).toHaveCount(3);
});
