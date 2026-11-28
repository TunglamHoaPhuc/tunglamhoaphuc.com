import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { makeAccount, signInOnPage, superAdminApi, superAdminLogin } from "./helpers";
import { createMock, type TriTueMock } from "./triTueMock";

// The two screens of the Trí Tuệ Phật Pháp page: /quan-tri/trang-tri-tue (a card per block, each with its own draft) and
// /quan-tri/bo-bai (series and their parts), plus the "Thuộc bộ" box of the post form.
// The routes behind them are agent 1's work (tasks/trang-tri-tue-hop-dong.md). Until they are on this branch the tests answer
// `tri-tue/**`, `series/**` and the section's post search with tests/e2e/admin/triTueMock.ts, the contract in code; the sign-in and
// the rest of the admin are real. TT_REAL_API=1 skips the stand-in. TT_SHOTS=<folder> also saves a screenshot of each screen.
test.skip(({ isMobile }) => isMobile, "the admin flows are checked on the desktop project");
test.setTimeout(180_000);

const REAL = process.env.TT_REAL_API === "1";

async function openAs(page: Page, baseURL: string): Promise<TriTueMock> {
	const mock = createMock();
	if (!REAL) await mock.install(page);
	await superAdminApi(baseURL);
	const { email, password } = superAdminLogin();
	await signInOnPage(page, email, password);
	return mock;
}

async function shot(page: Page, name: string) {
	const dir = process.env.TT_SHOTS;
	if (!dir) return;
	mkdirSync(dir, { recursive: true });
	await page.screenshot({ path: `${dir}/${name}.png`, fullPage: true });
}

const card = (page: Page, block: string) => page.locator(`section[data-block="${block}"]`);

test.describe("Trang Trí Tuệ Phật Pháp", () => {
	test.skip(REAL, "the cards' contents are exact to the stand-in's data");

	test("every block is a card; save a draft, preview it, publish it, drop another", async ({ page, baseURL, context }) => {
		const mock = await openAs(page, baseURL!);
		await page.goto("/quan-tri/trang-tri-tue");
		await expect(page.getByRole("heading", { name: "Trang Trí Tuệ Phật Pháp", level: 1 })).toBeVisible({ timeout: 60_000 });
		for (const label of ["Đầu trang", "Bố cục", "Nổi bật", "Sách & Ấn phẩm", "Bài viết", "Pháp âm", "Video", "Phòng đọc", "Cuối trang"]) {
			await expect(page.getByRole("heading", { name: label, level: 2 })).toBeVisible();
		}
		// the server's warning sits in the card it belongs to, the count of posts in the kind's card
		await expect(card(page, "featured").getByText("trỏ tới bài đã bị xóa hoặc ẩn")).toBeVisible();
		await expect(card(page, "audio").getByTestId("count-audio")).toHaveText("Hiện có 7 bài thuộc loại này.");
		await expect(card(page, "header")).toContainText("Đang dùng nội dung mặc định của trang");
		await shot(page, "trang-tri-tue");

		// an invalid value: the server's field error stands beside the field, and nothing is saved
		const header = card(page, "header");
		await header.getByLabel("Tiêu đề").fill("");
		await header.getByRole("button", { name: "Lưu nháp" }).click();
		await expect(header.getByText("Nhập tiêu đề.")).toBeVisible();
		await expect(header).not.toContainText("Đang có bản nháp chưa xuất bản");

		// draft: the badge and the preview button appear; the live page is untouched (no live value)
		await header.getByLabel("Tiêu đề").fill("Trí Tuệ Phật Pháp — bản thử");
		await header.getByRole("button", { name: "Lưu nháp" }).click();
		await expect(header.getByText("Đã lưu bản nháp. Trang công khai chưa đổi.")).toBeVisible();
		await expect(header).toContainText("Đang có bản nháp chưa xuất bản");
		expect(mock.last("PUT", "tri-tue/header")?.body).toMatchObject({ publish: false, value: { title: "Trí Tuệ Phật Pháp — bản thử" } });
		expect(mock.blocks.get("header")!.live).toBeNull();

		// "Xem thử bản nháp" opens the public page with the preview code in a new tab
		const opened = context.waitForEvent("page");
		await header.getByRole("button", { name: "Xem thử bản nháp" }).click();
		const tab = await opened;
		await expect.poll(() => tab.url()).toContain("/tri-tue-phat-phap?xem-thu=mau-thu");
		await tab.close();

		// publish: live now holds the value, the draft is gone
		await header.getByRole("button", { name: "Xuất bản" }).click();
		await expect(header.getByText(/Đã xuất bản\. Trang Trí Tuệ Phật Pháp sẽ đổi/)).toBeVisible();
		await expect(header.getByRole("button", { name: "Xem thử bản nháp" })).toHaveCount(0);
		expect(mock.blocks.get("header")!.live).toMatchObject({ title: "Trí Tuệ Phật Pháp — bản thử" });

		// discard: a draft made on another card, then thrown away
		const invite = card(page, "invite");
		await invite.getByLabel("Tiêu đề").fill("Một tiêu đề sẽ bị bỏ");
		await invite.getByRole("button", { name: "Lưu nháp" }).click();
		await expect(invite).toContainText("Đang có bản nháp chưa xuất bản");
		await invite.getByRole("button", { name: "Bỏ nháp" }).click();
		await expect(invite).not.toContainText("Đang có bản nháp chưa xuất bản");
		expect(mock.blocks.get("invite")!.hasDraft).toBe(false);
	});

	test("layout: move a block down and switch one off; the saved list follows", async ({ page, baseURL }) => {
		const mock = await openAs(page, baseURL!);
		await page.goto("/quan-tri/trang-tri-tue");
		const layout = card(page, "layout");
		await expect(layout).toBeVisible({ timeout: 60_000 });
		await layout.getByRole("button", { name: "Đưa Nổi bật xuống" }).click();
		await layout.getByRole("checkbox", { name: /Video đang bật/ }).uncheck();
		await layout.getByRole("button", { name: "Lưu nháp" }).click();
		await expect(layout.getByText("Đã lưu bản nháp.")).toBeVisible();
		const saved = (mock.last("PUT", "tri-tue/layout")?.body as { value: { id: string; enabled: boolean }[] }).value;
		expect(saved.slice(0, 2).map((row) => row.id)).toEqual(["book", "featured"]);
		expect(saved.find((row) => row.id === "video")?.enabled).toBe(false);
		expect(saved).toHaveLength(7);
		// the first block cannot go up, the last cannot go down
		await expect(layout.getByRole("button", { name: "Đưa Sách & Ấn phẩm lên" })).toBeDisabled();
		await expect(layout.getByRole("button", { name: "Đưa Cuối trang xuống" })).toBeDisabled();
	});

	test("pins: search a post, pin it (at most 4), reorder, remove", async ({ page, baseURL }) => {
		const mock = await openAs(page, baseURL!);
		await page.goto("/quan-tri/trang-tri-tue");
		const audio = card(page, "audio");
		await expect(audio).toBeVisible({ timeout: 60_000 });
		await audio.getByLabel("Tìm theo tên").fill("Địa Tạng");
		await audio.getByRole("button", { name: "Ghim Pháp âm Kinh Địa Tạng" }).click();
		await expect(audio.getByRole("list").first()).toContainText("Pháp âm Kinh Địa Tạng");
		await audio.getByLabel("Tìm theo tên").fill("");
		await audio.getByRole("button", { name: "Ghim Bài giảng về Bát Chánh Đạo" }).click();
		await expect(audio.getByRole("button", { name: /đã ghim$/ })).toHaveCount(2);
		await audio.getByRole("button", { name: "Đưa mục ghim 2 lên" }).click();
		await audio.getByRole("button", { name: "Lưu nháp" }).click();
		await expect(audio.getByText("Đã lưu bản nháp.")).toBeVisible();
		expect(mock.last("PUT", "tri-tue/audio")?.body).toMatchObject({ value: { pins: [{ type: "post", id: "p2" }, { type: "post", id: "p1" }] } });
		// a pin the editor did not choose in this visit is named by what the server told (pinTitles) or honestly unknown
		await audio.getByRole("button", { name: "Bỏ ghim Bài giảng về Bát Chánh Đạo" }).click();
		await expect(audio.getByRole("button", { name: "Bỏ ghim Bài giảng về Bát Chánh Đạo" })).toHaveCount(0);
		// the search reaches series too
		await audio.getByLabel("Loại mục").selectOption("series");
		await expect(audio.getByText("Không có mục nào khớp.")).toBeVisible();
	});

	test("a reader with view-only rights sees the cards but no save buttons", async ({ page, baseURL }) => {
		const mock = createMock();
		await mock.install(page);
		const admin = await superAdminApi(baseURL!);
		const author = await makeAccount(admin, baseURL!, "role-author", "tt-xem");
		await signInOnPage(page, author.email, author.password);
		await page.goto("/quan-tri/trang-tri-tue");
		await expect(card(page, "header")).toBeVisible({ timeout: 60_000 });
		await expect(page.getByRole("button", { name: "Lưu nháp" })).toHaveCount(0);
		await expect(page.getByRole("button", { name: "Xuất bản" })).toHaveCount(0);
		await expect(card(page, "header").getByLabel("Tiêu đề")).toBeDisabled();
	});
});

test.describe("Bộ bài", () => {
	test.skip(REAL, "the stand-in owns the data these steps assume");

	test("create a series, add posts, reorder, remove, save; a stale version shows a block; delete", async ({ page, baseURL }) => {
		const mock = await openAs(page, baseURL!);
		await page.goto("/quan-tri/bo-bai");
		await expect(page.getByRole("heading", { name: "Bộ bài", level: 1 })).toBeVisible({ timeout: 60_000 });
		await expect(page.getByText("Chưa có bộ bài nào.")).toBeVisible();

		// create: the title is required, the server says so beside the field
		await page.getByRole("link", { name: "Tạo bộ mới" }).click();
		await page.getByRole("button", { name: "Tạo bộ" }).click();
		await expect(page.getByText("Nhập tên bộ.")).toBeVisible();
		await page.getByLabel("Tên bộ").fill("Bộ Kinh Địa Tạng");
		await page.getByRole("button", { name: "Tạo bộ" }).click();
		await expect(page).toHaveURL(/\/quan-tri\/bo-bai\/s1$/);
		expect(mock.last("POST", "series")?.body).toMatchObject({ title: "Bộ Kinh Địa Tạng", status: "published" });
		await expect(page.getByText("Bộ chưa có bài nào.")).toBeVisible();

		// parts: search, add two, move the second up, save, and the server holds that order
		await page.getByLabel("Thêm bài: tìm theo tên").fill("Địa Tạng");
		await page.getByRole("button", { name: "Thêm Pháp âm Kinh Địa Tạng vào bộ" }).click();
		await page.getByLabel("Thêm bài: tìm theo tên").fill("");
		await page.getByRole("button", { name: "Thêm Video Lễ Vu Lan vào bộ" }).click();
		await page.getByRole("button", { name: "Đưa phần 2 lên" }).click();
		await page.getByRole("button", { name: "Lưu danh sách phần" }).click();
		await expect(page.getByText("Đã lưu danh sách phần.")).toBeVisible();
		expect(mock.series.get("s1")!.parts.map((part) => part.id)).toEqual(["p3", "p1"]);
		expect(mock.last("PUT", "series/s1/parts")?.body).toMatchObject({ version: 1, postIds: ["p3", "p1"] });

		// removing a part does not delete the post: it only leaves the list (then it is saved)
		await page.getByRole("button", { name: "Gỡ Video Lễ Vu Lan khỏi bộ" }).click();
		await page.getByRole("button", { name: "Lưu danh sách phần" }).click();
		await expect(page.getByText("Đã lưu danh sách phần.")).toBeVisible();
		expect(mock.series.get("s1")!.parts.map((part) => part.id)).toEqual(["p1"]);

		// the details save with the version the page holds (it moved on with the parts' save)
		await page.getByLabel("Mô tả").fill("Các bài giảng Kinh Địa Tạng.");
		await page.getByRole("button", { name: "Lưu thông tin" }).click();
		await expect(page.getByText("Đã lưu thông tin bộ.")).toBeVisible();
		expect(mock.last("PUT", "series/s1")?.body).toMatchObject({ version: 3, description: "Các bài giảng Kinh Địa Tạng." });
		await shot(page, "bo-bai-chi-tiet");

		// someone else saved first: the page says so in a block, and nothing is overwritten
		mock.bump("s1");
		await page.getByLabel("Tên bộ").fill("Tên do tôi đổi");
		await page.getByRole("button", { name: "Lưu thông tin" }).click();
		const conflict = page.getByTestId("series-conflict");
		await expect(conflict).toContainText("vừa được người khác sửa");
		expect(mock.series.get("s1")!.title).toBe("Bộ Kinh Địa Tạng");
		await conflict.getByRole("button", { name: "Tải bản mới nhất" }).click();
		await expect(page.getByLabel("Tên bộ")).toHaveValue("Bộ Kinh Địa Tạng");
		await expect(page.getByTestId("series-conflict")).toHaveCount(0);

		// the list shows it with its part count and state
		await page.goto("/quan-tri/bo-bai");
		const row = page.getByRole("row", { name: /Bộ Kinh Địa Tạng/ });
		await expect(row).toContainText("1");
		await expect(row).toContainText("Đang hiện");
		await shot(page, "bo-bai");

		// delete asks again in the page, then goes back to the list
		await row.getByRole("link", { name: "Bộ Kinh Địa Tạng" }).click();
		await page.getByRole("button", { name: "Xóa bộ bài" }).click();
		await expect(page.getByText(/Chuyển bộ bài vào thùng rác/)).toBeVisible();
		await page.getByRole("button", { name: "Chuyển vào thùng rác" }).click();
		await expect(page).toHaveURL(/\/quan-tri\/bo-bai$/);
		await expect(page.getByText("Chưa có bộ bài nào.")).toBeVisible();
	});
});

test.describe("Biểu mẫu bài viết", () => {
	test("the Thuộc bộ box is only for Trí Tuệ Phật Pháp; left empty the save carries no series field", async ({ page, baseURL }) => {
		const mock = await openAs(page, baseURL!);
		const admin = await superAdminApi(baseURL!);
		const stamp = Date.now().toString(36);
		const created = await admin.call("POST", "posts", { title: `Bài thử bộ ${stamp}`, section: "tri-tue-phat-phap", summary: "Tóm tắt", contentHtml: "<p>Nội dung</p>" });
		expect(created.status).toBe(200);
		const post = (created.json as { data: { id: string } }).data;
		const other = await admin.call("POST", "posts", { title: `Bài ngoài bộ ${stamp}`, section: "dong-chay-hoang-phap", summary: "Tóm tắt", contentHtml: "<p>Nội dung</p>" });
		const outside = (other.json as { data: { id: string } }).data;

		// a post of another section has no such box (the form behaves as before)
		await page.goto(`/quan-tri/bai-viet/${outside.id}`);
		await expect(page.locator(".ProseMirror")).toBeVisible({ timeout: 90_000 });
		await expect(page.getByLabel("Thuộc bộ")).toHaveCount(0);

		await page.goto(`/quan-tri/bai-viet/${post.id}`);
		await expect(page.locator(".ProseMirror")).toBeVisible({ timeout: 90_000 });
		await expect(page.getByLabel("Thuộc bộ")).toBeVisible();
		await expect(page.getByLabel("Phần số")).toHaveCount(0);

		// an edit that leaves the box alone: the request has no series field
		const requests: Record<string, unknown>[] = [];
		page.on("request", (request) => {
			if (request.method() === "PATCH" && request.url().includes(`/posts/${post.id}`)) requests.push(request.postDataJSON() as Record<string, unknown>);
		});
		await page.getByLabel("Tác giả").fill("Người viết");
		await page.keyboard.press("Control+s");
		await expect.poll(() => requests.length).toBe(1);
		expect(requests[0]).not.toHaveProperty("seriesId");
		expect(requests[0]).not.toHaveProperty("seriesPosition");
		await expect(page.getByText(/Đã lưu \(phiên bản \d+\)/)).toBeVisible();

		// choosing a series shows "Phần số" and sends both fields (with the stand-in the series exists; the post save itself is the real one)
		if (!REAL) {
			mock.series.set("s9", { id: "s9", slug: "bo-thu", title: "Bộ thử", description: "", coverMediaId: null, status: "published", version: 1, parts: [] });
			await page.reload();
			await expect(page.locator(".ProseMirror")).toBeVisible({ timeout: 90_000 });
			await page.getByLabel("Thuộc bộ").selectOption("s9");
			await page.getByLabel("Phần số").fill("2");
			await page.getByLabel("Tác giả").fill("Người viết hai");
			await page.keyboard.press("Control+s");
			await expect.poll(() => requests.length).toBe(2);
			expect(requests[1]).toMatchObject({ seriesId: "s9", seriesPosition: 2 });
		}
	});
});
