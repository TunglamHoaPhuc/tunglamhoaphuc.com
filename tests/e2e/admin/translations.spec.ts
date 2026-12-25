import { mkdirSync } from "node:fs";
import { expect as base, test, type Page } from "@playwright/test";
import { AdminApi, localDb, makeAccount, signInOnPage, superAdminApi, superAdminLogin, unwrap } from "./helpers";

// RV-13, the screens of /quan-tri/ban-dich against the REAL admin API and the LOCAL D1: a page translated beside its original, approved and
// withdrawn; the interface text loaded as a draft; Tibetan refused to its own translator; the terms. BD_SHOTS=<folder> also saves a
// picture of every screen at 1440 and 390.
test.describe.configure({ mode: "serial" });
test.skip(({ isMobile }) => isMobile, "the phone width is set by the tests themselves");
test.setTimeout(240_000);

// a dev server compiles each page and route at its first use
const expect = base.configure({ timeout: 60_000 });
const mark = Date.now().toString(36);
const PAGE = `bd-page-${mark}`;
const TITLE = `Lịch sử thử nghiệm ${mark}`;

const approved = (kind: string, ref: string, lang: string) => {
	const db = localDb();
	const row = db.prepare("SELECT approved FROM translation WHERE kind = ? AND ref_id = ? AND lang = ?").get(kind, ref, lang) as { approved: string | null } | undefined;
	db.close();
	return row?.approved ?? null;
};

/** At both widths: nothing wider than the screen; and a picture when asked for. */
async function look(page: Page, name: string, fullPage = true) {
	for (const [width, height] of [[1440, 900], [390, 844]] as const) {
		await page.setViewportSize({ width, height });
		await page.evaluate(() => window.scrollTo(0, 0));
		await page.waitForTimeout(250);
		const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
		expect(wide, `${name} at ${width}: no sideways scroll`).toBeLessThanOrEqual(0);
		if (process.env.BD_SHOTS) {
			mkdirSync(process.env.BD_SHOTS, { recursive: true });
			await page.screenshot({ path: `${process.env.BD_SHOTS}/${name}-${width}.png`, fullPage });
		}
	}
	await page.setViewportSize({ width: 1440, height: 900 });
}

test.beforeAll(() => {
	const db = localDb();
	db.prepare("INSERT INTO page (id, slug, title, subtitle, content_html, status, position, search_text) VALUES (?, ?, ?, 'Phụ đề thử', '<h2>Mục một</h2><p>Đoạn văn gốc.</p>', 'published', 999, ?)").run(PAGE, PAGE, TITLE, `lich su thu nghiem ${mark}`);
	db.prepare("INSERT INTO milestone (page_id, position, label, title, description) VALUES (?, 1, '1990', 'Khởi dựng', 'Dựng chùa')").run(PAGE);
	db.close();
});
test.afterAll(() => {
	const db = localDb();
	db.prepare("DELETE FROM translation WHERE ref_id = ? OR (kind = 'interface' AND lang = 'en')").run(PAGE);
	db.prepare("DELETE FROM milestone WHERE page_id = ?").run(PAGE);
	db.prepare("DELETE FROM page WHERE id = ?").run(PAGE);
	db.close();
});

test("a page: saved as a draft, approved, changed again, withdrawn", async ({ page, baseURL }) => {
	const admin = await superAdminApi(baseURL!);
	const { email, password } = superAdminLogin();
	await signInOnPage(page, email, password);
	await page.goto("/quan-tri/ban-dich");
	await expect(page.getByText("chưa mở: địa chỉ /en trả lời")).toBeVisible();
	await look(page, "admin-danh-sach");
	await page.getByRole("link", { name: TITLE }).click();
	await expect(page.getByRole("heading", { level: 1 })).toContainText("tiếng Anh", { ignoreCase: true });
	await expect(page.getByRole("button", { name: "Duyệt bản dịch" })).toBeDisabled();

	await page.getByLabel("Tiêu đề, tiếng Anh", { exact: true }).fill("A trial history");
	await page.getByLabel("Phụ đề, tiếng Anh").fill("Subtitle");
	await page.getByLabel("Mốc 1, thời gian, tiếng Anh").fill("1990");
	await page.getByLabel("Mốc 1, tên, tiếng Anh").fill("Founded");
	await page.getByLabel("Mốc 1, nội dung, tiếng Anh").fill("The temple was built");
	await page.getByRole("button", { name: "Chép bản gốc vào ô dịch" }).click();
	const body = page.getByRole("textbox", { name: "Nội dung tiếng Anh" });
	await expect(body).toContainText("Đoạn văn gốc.");
	await body.click();
	await page.keyboard.press("Control+a");
	await page.keyboard.type("The translated body.");
	await expect(page.getByText("Có thay đổi chưa lưu.")).toBeVisible();
	await page.getByRole("button", { name: "Lưu nháp" }).click();
	await expect(page.getByText("Đã lưu bản nháp.")).toBeVisible();
	expect(approved("page", PAGE, "en")).toBeNull();
	await look(page, "admin-bai-nhap");

	await page.getByRole("button", { name: "Duyệt bản dịch" }).click();
	await expect(page.getByText("Đã duyệt. Bản dịch hiện trên trang")).toBeVisible();
	expect(approved("page", PAGE, "en")).toContain("The translated body.");

	// the original changes under it
	const db = localDb();
	db.prepare("UPDATE page SET subtitle = 'Phụ đề mới' WHERE id = ?").run(PAGE);
	db.close();
	await page.reload();
	await expect(page.getByText("Bản gốc tiếng Việt đã đổi sau lần lưu")).toBeVisible();
	await expect(page.getByText("được dịch từ bản gốc cũ")).toBeVisible();
	await look(page, "admin-ban-goc-da-doi");

	await page.getByRole("button", { name: "Gỡ duyệt" }).click();
	await page.getByRole("alert").getByRole("button", { name: "Gỡ duyệt" }).click();
	await expect(page.getByText("Đã gỡ duyệt. Bản nháp vẫn còn")).toBeVisible();
	expect(approved("page", PAGE, "en")).toBeNull();
	await admin.dispose();
});

test("the interface text: the ready draft is loaded as a draft and its marks keep it from being approved", async ({ page }) => {
	const { email, password } = superAdminLogin();
	await signInOnPage(page, email, password);
	await page.goto("/quan-tri/ban-dich/sua?loai=interface&muc=ui&ngon-ngu=en");
	await page.getByRole("button", { name: "Nạp bản nháp có sẵn" }).click();
	await expect(page.getByText(/Đã nạp \d+ chữ bản nháp/)).toBeVisible();
	await expect(page.getByLabel("Tiếng Anh: Tìm kiếm", { exact: true })).toHaveValue("Search");
	await expect(page.getByText(/được đánh dấu "Chưa chắc"|chưa chắc/i).first()).toBeVisible();
	await expect(page.getByRole("button", { name: "Duyệt bản dịch" })).toBeDisabled();
	await look(page, "admin-chu-giao-dien", false);
	await page.getByLabel("Chỉ hiện chữ còn trống, sai hoặc chưa chắc").check();
	await expect(page.getByLabel("Tiếng Anh: Tìm kiếm", { exact: true })).toHaveCount(0);
	await look(page, "admin-chu-giao-dien-loc");
	expect(approved("interface", "ui", "en")).toBeNull();
});

test("Tibetan: the translator cannot approve alone; the outside reviewer is written down", async ({ page, baseURL }) => {
	const admin = await superAdminApi(baseURL!);
	const path = `translations/page/${PAGE}/bo`;
	const seen = unwrap<{ version: number; source: { hash: string } }>(await admin.call("GET", path));
	const doc = { title: "བོད", subtitle: "བོད", summary: "", contentHtml: "<p>བོད</p>", milestones: [{ label: "1990", title: "བོད", description: "བོད" }] };
	const saved = unwrap<{ version: number; source: { hash: string } }>(await admin.call("PUT", path, { version: seen.version, sourceHash: seen.source.hash, doc }));
	expect((await admin.call("POST", `${path}/approve`, { version: saved.version, sourceHash: saved.source.hash })).status).toBe(422);
	const { email, password } = superAdminLogin();
	await signInOnPage(page, email, password);
	await page.goto(`/quan-tri/ban-dich/sua?loai=page&muc=${PAGE}&ngon-ngu=bo`);
	const approve = page.getByRole("button", { name: "Duyệt bản dịch" });
	await expect(page.getByText("Tiếng Tạng cần một người khác đọc duyệt")).toBeVisible();
	await expect(approve).toBeDisabled();
	await page.getByLabel("Người đã đọc duyệt").fill("Người đọc duyệt thử");
	await expect(approve).toBeDisabled();
	await page.getByLabel("Tôi xác nhận người này đã đọc").check();
	await look(page, "admin-tieng-tang");
	await approve.click();
	await expect(page.getByText("theo người đọc duyệt Người đọc duyệt thử")).toBeVisible();
	await admin.dispose();
});

test("a person who may only translate sees no approval button, and the server refuses it too", async ({ page, baseURL }) => {
	const admin = await superAdminApi(baseURL!);
	const author = await makeAccount(admin, baseURL!, "role-author", "ban-dich");
	const api = await AdminApi.signIn(baseURL!, author.email, author.password);
	expect((await api.call("POST", `translations/page/${PAGE}/bo/withdraw`, { version: 2 })).status).toBe(403);
	await signInOnPage(page, author.email, author.password);
	await page.goto(`/quan-tri/ban-dich/sua?loai=page&muc=${PAGE}&ngon-ngu=ja`);
	await expect(page.getByText("được dịch nhưng không được duyệt")).toBeVisible();
	await expect(page.getByRole("button", { name: "Duyệt bản dịch" })).toHaveCount(0);
	await expect(page.getByRole("button", { name: "Lưu nháp" })).toBeVisible();
	await api.dispose();
	await admin.dispose();
});

test("the terms: added, edited, removed", async ({ page }) => {
	const { email, password } = superAdminLogin();
	await signInOnPage(page, email, password);
	await page.goto("/quan-tri/ban-dich/thuat-ngu");
	const term = `Thuật ngữ thử ${mark}`;
	await page.getByRole("button", { name: "Thêm thuật ngữ" }).click();
	await page.getByLabel("Thuật ngữ tiếng Việt").fill(term);
	await page.getByLabel("Tiếng Anh").fill("Trial term");
	await look(page, "admin-thuat-ngu");
	await page.getByRole("button", { name: "Lưu", exact: true }).click();
	await expect(page.getByText("Đã thêm thuật ngữ.")).toBeVisible();
	await page.getByRole("button", { name: `Sửa ${term}` }).click();
	await page.getByRole("button", { name: "Xóa", exact: true }).click();
	await page.getByRole("button", { name: "Xóa thuật ngữ" }).click();
	await expect(page.getByText("Đã xóa thuật ngữ.")).toBeVisible();
	await expect(page.getByText(term)).toHaveCount(0);
});
