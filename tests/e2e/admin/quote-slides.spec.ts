import { expect, test, type Page } from "@playwright/test";
import { AdminApi, localDb, makeAccount, signInOnPage, superAdminApi, superAdminLogin, unwrap } from "./helpers";

// /quan-tri/lich-tu-hoc/slide: the pictures of the schedule's poster slide (table quote_image). Runs against the REAL admin API and the
// LOCAL D1 (see the head of helpers.ts). The pictures are library rows written to the local database; the slide's own rows are cleared first
// (local database only), so every step starts from an empty slide.
test.skip(({ isMobile }) => isMobile, "the admin flows are checked on the desktop project");
test.setTimeout(100_000);

const stamp = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

function seedMedia(mark: string, names: string[]): string[] {
	const db = localDb();
	try {
		db.prepare("DELETE FROM media_usage WHERE entity_type = 'quote_image'").run();
		db.prepare("DELETE FROM quote_image").run();
		return names.map((name, index) => {
			const id = `qs-${mark}-${index}`;
			db.prepare("INSERT INTO media (id, r2_key, filename, mime, created_at) VALUES (?, ?, ?, 'image/png', '2026-01-01')").run(id, `cms/${id}/v1/${name}.png`, `${name}.png`);
			return id;
		});
	} finally {
		db.close();
	}
}

function slideRows(): { id: string; title: string; media_id: string; position: number }[] {
	const db = localDb();
	try {
		return db.prepare("SELECT id, title, media_id, position FROM quote_image ORDER BY position, id").all() as never;
	} finally {
		db.close();
	}
}

async function openAsAdmin(page: Page, baseURL: string): Promise<AdminApi> {
	const admin = await superAdminApi(baseURL);
	const { email, password } = superAdminLogin();
	await signInOnPage(page, email, password);
	return admin;
}

const cardOf = (page: Page, index: number) => page.getByRole("list", { name: "Các ảnh của slide, theo thứ tự" }).getByRole("listitem").nth(index);

test.describe("Slide ảnh Lịch tu học", () => {
	test("the page explains the slide, adds from the library, edits a title, moves, asks before it deletes", async ({ page, baseURL }) => {
		const admin = await openAsAdmin(page, baseURL!);
		const mark = stamp();
		const [m1, m2, m3] = seedMedia(mark, [`dung-bo-cuoc-${mark}`, `an-nhien-${mark}`, `tu-bi-${mark}`]);
		expect((await admin.call("POST", "quote-images", { mediaId: m1, title: "Đừng bỏ cuộc" })).status).toBe(200);
		expect((await admin.call("POST", "quote-images", { mediaId: m2, title: "An nhiên" })).status).toBe(200);

		// the schedule page links to it
		await page.goto("/quan-tri/lich-tu-hoc");
		await page.getByRole("link", { name: "Slide ảnh Lịch tu học" }).click();
		await expect(page).toHaveURL(/\/quan-tri\/lich-tu-hoc\/slide$/);
		await expect(page.getByRole("heading", { name: "Slide ảnh Lịch tu học" })).toBeVisible({ timeout: 60_000 });
		await expect(page.getByText("Trang đầu của slide là tranh của chủ đề tháng đang xem")).toBeVisible();
		await expect(page.getByText("ảnh trùng sẽ chỉ hiện một lần")).toBeVisible();
		await expect(page.getByRole("link", { name: "Chủ đề tháng" })).toHaveAttribute("href", "/quan-tri/lich-tu-hoc/chu-de");
		await expect(page.getByLabel("Tiêu đề ảnh 1")).toHaveValue("Đừng bỏ cuộc");
		await expect(page.getByLabel("Tiêu đề ảnh 2")).toHaveValue("An nhiên");

		// add a picture from the library: it goes to the end
		await page.getByRole("button", { name: "Thêm ảnh" }).click();
		await page.getByLabel("Tìm ảnh").fill(`tu-bi-${mark}`);
		await page.getByRole("button", { name: new RegExp(`tu-bi-${mark}`) }).click();
		await expect(page.getByText("Đã thêm ảnh vào cuối slide.")).toBeVisible();
		await expect(page.getByLabel("Tiêu đề ảnh 3")).toBeVisible();
		expect(slideRows().map((row) => row.media_id)).toEqual([m1, m2, m3]);

		// the same picture twice is refused with a block in the page
		await page.getByRole("button", { name: "Thêm ảnh" }).click();
		await page.getByLabel("Tìm ảnh").fill(`tu-bi-${mark}`);
		await page.getByRole("button", { name: new RegExp(`tu-bi-${mark}`) }).click();
		await expect(page.getByText("Ảnh này đã có trong slide.")).toBeVisible();
		expect(slideRows()).toHaveLength(3);

		// edit a title: the save button shows only for a changed title
		await expect(page.getByRole("button", { name: "Lưu tiêu đề ảnh 3" })).toHaveCount(0);
		await page.getByLabel("Tiêu đề ảnh 3").fill("Từ bi");
		await page.getByRole("button", { name: "Lưu tiêu đề ảnh 3" }).click();
		await expect(page.getByText("Đã lưu tiêu đề.")).toBeVisible();
		expect(slideRows()[2].title).toBe("Từ bi");

		// move: the third to the top, then the first down
		await page.getByRole("button", { name: "Đưa ảnh 3 lên đầu" }).click();
		await expect(page.getByText("Đã đổi thứ tự ảnh.")).toBeVisible();
		await expect(cardOf(page, 0).getByLabel("Tiêu đề ảnh 1")).toHaveValue("Từ bi");
		expect(slideRows().map((row) => row.media_id)).toEqual([m3, m1, m2]);
		await page.getByRole("button", { name: "Đưa ảnh 1 xuống" }).click();
		await expect(cardOf(page, 1).getByLabel("Tiêu đề ảnh 2")).toHaveValue("Từ bi");
		expect(slideRows().map((row) => row.media_id)).toEqual([m1, m3, m2]);
		expect(slideRows().map((row) => row.position)).toEqual([0, 1, 2]);

		// delete asks inside the page first; "Không xóa" leaves everything as it is
		let dialogs = 0;
		page.on("dialog", () => dialogs++);
		await page.getByRole("button", { name: "Xóa ảnh 2" }).click();
		await expect(page.getByText("Xóa ảnh 2 khỏi slide?")).toBeVisible();
		await page.getByRole("button", { name: "Không xóa" }).click();
		expect(slideRows()).toHaveLength(3);
		await page.getByRole("button", { name: "Xóa ảnh 2" }).click();
		await page.getByRole("button", { name: "Xóa khỏi slide" }).click();
		await expect(page.getByText("Đã xóa ảnh khỏi slide.")).toBeVisible();
		expect(slideRows().map((row) => row.media_id)).toEqual([m1, m2]);
		expect(dialogs).toBe(0);
	});

	test("more than 24 pictures are paged", async ({ page, baseURL }) => {
		await openAsAdmin(page, baseURL!);
		const mark = stamp();
		const ids = seedMedia(mark, Array.from({ length: 26 }, (_, n) => `p${n}-${mark}`));
		const db = localDb();
		try {
			ids.forEach((id, n) => db.prepare("INSERT INTO quote_image (id, title, media_id, position) VALUES (?, ?, ?, ?)").run(`qs-row-${mark}-${n}`, `Ảnh ${n + 1}`, id, n));
		} finally {
			db.close();
		}
		await page.goto("/quan-tri/lich-tu-hoc/slide");
		await expect(page.getByLabel("Tiêu đề ảnh 1", { exact: true })).toHaveValue("Ảnh 1", { timeout: 60_000 });
		await expect(page.getByRole("list", { name: "Các ảnh của slide, theo thứ tự" }).getByRole("listitem")).toHaveCount(24);
		await expect(page.getByText("26/60 ảnh")).toBeVisible();
		await page.getByRole("button", { name: "Trang sau" }).click();
		await expect(page.getByRole("list", { name: "Các ảnh của slide, theo thứ tự" }).getByRole("listitem")).toHaveCount(2);
		await expect(page.getByLabel("Tiêu đề ảnh 25")).toHaveValue("Ảnh 25");
	});

	test("an author sees the list without any button that changes it, and the server refuses a write", async ({ page, baseURL }) => {
		const admin = await superAdminApi(baseURL!);
		const mark = stamp();
		const [m1] = seedMedia(mark, [`chi-xem-${mark}`]);
		const made = unwrap<{ id: string }>(await admin.call("POST", "quote-images", { mediaId: m1, title: "Chỉ xem" }));
		const author = await makeAccount(admin, baseURL!, "role-author", "qs-author");
		await signInOnPage(page, author.email, author.password);
		await page.goto("/quan-tri/lich-tu-hoc/slide");
		await expect(page.getByLabel("Tiêu đề ảnh 1")).toHaveValue("Chỉ xem", { timeout: 60_000 });
		await expect(page.getByLabel("Tiêu đề ảnh 1")).toBeDisabled();
		await expect(page.getByRole("button", { name: "Thêm ảnh" })).toHaveCount(0);
		await expect(page.getByRole("button", { name: /^Xóa ảnh/ })).toHaveCount(0);
		await expect(page.getByRole("button", { name: /Đưa ảnh 1/ })).toHaveCount(0);
		const authorApi = await AdminApi.signIn(baseURL!, author.email, author.password);
		expect((await authorApi.call("DELETE", `quote-images/${made.id}`)).status).toBe(403);
		expect(slideRows()).toHaveLength(1);
		await authorApi.dispose();
	});
});
