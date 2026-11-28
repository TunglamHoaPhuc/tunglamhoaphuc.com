import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { bare } from "../../../src/libs/content/normalize";
import { localDb, makeAccount, signInOnPage, superAdminApi, superAdminLogin, unwrap, type AdminApi } from "./helpers";

// The two screens of the Trí Tuệ Phật Pháp page: /quan-tri/trang-tri-tue (a card per block, each with its own draft) and
// /quan-tri/bo-bai (series and their parts), plus the "Thuộc bộ" box of the post form. Everything runs against the REAL admin API and the
// LOCAL D1 (see the head of helpers.ts); the posts and series the steps need are made through the API, with the little the API cannot
// set (the category, the sound or YouTube fields, the published state) written to the local database. Titles carry a stamp, so the
// steps do not depend on what earlier runs left behind. TT_SHOTS=<folder> also saves a screenshot of each screen.
test.skip(({ isMobile }) => isMobile, "the admin flows are checked on the desktop project");
test.setTimeout(100_000);

const SECTION = "tri-tue-phat-phap";
const stamp = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

async function openAsAdmin(page: Page, baseURL: string): Promise<AdminApi> {
	const admin = await superAdminApi(baseURL);
	const { email, password } = superAdminLogin();
	await signInOnPage(page, email, password);
	return admin;
}

/** A published post of the section: made by the API, then given its category and kind fields in the local database. */
async function seedPost(admin: AdminApi, title: string, category: string, extra: object = {}, status = "published"): Promise<string> {
	const created = await admin.call("POST", "posts", { title, section: SECTION, summary: "Tóm tắt", contentHtml: "<p>Nội dung</p>" });
	expect(created.status, JSON.stringify(created.json)).toBe(200);
	const { id } = unwrap<{ id: string }>(created);
	const db = localDb();
	try {
		const categoryId = `post:${SECTION}:${category}`;
		db.prepare("INSERT OR IGNORE INTO category (id, kind, section, slug, name, position) VALUES (?, 'post', ?, ?, ?, 0)").run(categoryId, SECTION, category, category);
		db.prepare("UPDATE post SET category_id = ?, extra = ?, status = ?, published_date = '2026-05-01', search_text = ? WHERE id = ?").run(categoryId, JSON.stringify(extra), status, bare(title), id);
	} finally {
		db.close();
	}
	return id;
}

const audioExtra = { audioUrl: "https://example.test/a.mp3" };

function storedSetting(key: string): unknown {
	const db = localDb();
	try {
		const row = db.prepare("SELECT value FROM setting WHERE key = ?").get(key) as { value: string } | undefined;
		return row ? JSON.parse(row.value) : undefined;
	} finally {
		db.close();
	}
}

/** The page's settings back to "nothing saved" (local database only), so a step that starts from the defaults can be run again. */
function clearPageSettings() {
	const db = localDb();
	try {
		db.prepare("DELETE FROM setting WHERE key LIKE 'page.tri-tue.%'").run();
	} finally {
		db.close();
	}
}

async function shot(page: Page, name: string) {
	const dir = process.env.TT_SHOTS;
	if (!dir) return;
	mkdirSync(dir, { recursive: true });
	await page.screenshot({ path: `${dir}/${name}.png`, fullPage: true });
}

const card = (page: Page, block: string) => page.locator(`section[data-block="${block}"]`);

test.describe("Trang Trí Tuệ Phật Pháp", () => {
	test("every block is a card; save a draft, preview it, publish it, drop another", async ({ page, baseURL, context }) => {
		const admin = await openAsAdmin(page, baseURL!);
		clearPageSettings();
		const gone = await seedPost(admin, `Bài ghim chưa xuất bản ${stamp()}`, "bai-viet", {}, "draft");
		await seedPost(admin, `Pháp âm đếm ${stamp()}`, "phap-am", audioExtra);
		// a pin to a post that is not published: the server's warning must appear in the card it belongs to
		const pinned = await admin.call("PUT", "tri-tue/featured", { value: { mode: "pinned", pins: [{ type: "post", id: gone }] }, publish: true });
		expect(pinned.status, JSON.stringify(pinned.json)).toBe(200);

		await page.goto("/quan-tri/trang-tri-tue");

		// the groups start closed except the first (the page is long): open them all

		await page.getByRole("button", { name: "Mở tất cả" }).click();
		await expect(page.getByRole("heading", { name: "Trang Trí Tuệ Phật Pháp", level: 1 })).toBeVisible({ timeout: 60_000 });
		for (const label of ["Đầu trang", "Bố cục", "Nổi bật", "Sách & Ấn phẩm", "Bài viết", "Pháp âm", "Video", "Phòng đọc", "Cuối trang"]) {
			await expect(page.getByRole("heading", { name: label, level: 2 })).toBeVisible();
		}
		await expect(card(page, "featured").getByText(/chưa xuất bản hoặc đang ẩn/)).toBeVisible();
		await expect(card(page, "audio").getByTestId("count-audio")).toHaveText(/Hiện có [1-9]\d* bài thuộc loại này\./);
		await expect(card(page, "header")).toContainText("Đang dùng nội dung mặc định của trang");
		await shot(page, "trang-tri-tue");

		// an invalid value: the server's field error stands beside the field, and nothing is saved
		const header = card(page, "header");
		await header.getByLabel("Tiêu đề").fill("");
		await header.getByRole("button", { name: "Lưu nháp" }).click();
		await expect(header.getByText("Nhập tiêu đề.")).toBeVisible();
		await expect(header).not.toContainText("Đang có bản nháp chưa xuất bản");
		expect(storedSetting("page.tri-tue.header.draft")).toBeUndefined();

		// draft: the badge and the preview button appear; the live page is untouched (no live value)
		await header.getByLabel("Tiêu đề").fill("Trí Tuệ Phật Pháp — bản thử");
		await header.getByRole("button", { name: "Lưu nháp" }).click();
		await expect(header.getByText("Đã lưu bản nháp. Trang công khai chưa đổi.")).toBeVisible();
		await expect(header).toContainText("Đang có bản nháp chưa xuất bản");
		expect(storedSetting("page.tri-tue.header.draft")).toMatchObject({ title: "Trí Tuệ Phật Pháp — bản thử" });
		expect(storedSetting("page.tri-tue.header")).toBeUndefined();

		// "Xem thử bản nháp" opens the public page (an absolute address on the public preview origin, not the admin's) with the preview
		// code in a new tab; the public site itself is not called from the test.
		await context.route("https://v3.tunglamhoaphuc.com/**", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<title>xem thử</title>" }));
		const opened = context.waitForEvent("page");
		await header.getByRole("button", { name: "Xem thử bản nháp" }).click();
		const tab = await opened;
		await expect.poll(() => tab.url()).toMatch(/^https:\/\/v3\.tunglamhoaphuc\.com\/tri-tue-phat-phap\?xem-thu=[\w.-]+$/);
		expect(new URL(tab.url()).origin).not.toBe(new URL(baseURL!).origin);
		await tab.close();

		// publish: live now holds the value, the draft is gone
		await header.getByRole("button", { name: "Xuất bản" }).click();
		await expect(header.getByText(/Đã xuất bản\. Trang Trí Tuệ Phật Pháp sẽ đổi/)).toBeVisible();
		await expect(header.getByRole("button", { name: "Xem thử bản nháp" })).toHaveCount(0);
		expect(storedSetting("page.tri-tue.header")).toMatchObject({ title: "Trí Tuệ Phật Pháp — bản thử" });
		expect(storedSetting("page.tri-tue.header.draft")).toBeUndefined();

		// discard: a draft made on another card, then thrown away
		const invite = card(page, "invite");
		await invite.getByLabel("Tiêu đề").fill("Một tiêu đề sẽ bị bỏ");
		await invite.getByRole("button", { name: "Lưu nháp" }).click();
		await expect(invite).toContainText("Đang có bản nháp chưa xuất bản");
		await invite.getByRole("button", { name: "Bỏ nháp" }).click();
		await expect(invite).not.toContainText("Đang có bản nháp chưa xuất bản");
		expect(storedSetting("page.tri-tue.invite.draft")).toBeUndefined();
	});

	test("layout: move a block down and switch one off; the saved list follows", async ({ page, baseURL }) => {
		await openAsAdmin(page, baseURL!);
		await page.goto("/quan-tri/trang-tri-tue");
		// the groups start closed except the first (the page is long): open them all
		await page.getByRole("button", { name: "Mở tất cả" }).click();
		const layout = card(page, "layout");
		await expect(layout).toBeVisible({ timeout: 60_000 });
		await layout.getByRole("button", { name: "Đưa Nổi bật xuống" }).click();
		await layout.getByRole("checkbox", { name: /Video đang bật/ }).uncheck();
		await layout.getByRole("button", { name: "Lưu nháp" }).click();
		await expect(layout.getByText("Đã lưu bản nháp.")).toBeVisible();
		const saved = storedSetting("page.tri-tue.layout.draft") as { id: string; enabled: boolean }[];
		expect(saved.slice(0, 2).map((row) => row.id)).toEqual(["book", "featured"]);
		expect(saved.find((row) => row.id === "video")?.enabled).toBe(false);
		expect(saved).toHaveLength(7);
		// the first block cannot go up, the last cannot go down
		await expect(layout.getByRole("button", { name: "Đưa Sách & Ấn phẩm lên" })).toBeDisabled();
		await expect(layout.getByRole("button", { name: "Đưa Cuối trang xuống" })).toBeDisabled();
		await layout.getByRole("button", { name: "Bỏ nháp" }).click();
		await expect(layout).not.toContainText("Đang có bản nháp chưa xuất bản");
	});

	test("pins: search a post, pin it (at most 4), reorder, remove; a reload names the pins by pinTitles", async ({ page, baseURL }) => {
		const admin = await openAsAdmin(page, baseURL!);
		const mark = stamp();
		const first = `Pháp âm Kinh Địa Tạng ${mark}`;
		const second = `Pháp âm Bát Chánh Đạo ${mark}`;
		const idFirst = await seedPost(admin, first, "phap-am", audioExtra);
		const idSecond = await seedPost(admin, second, "phap-am", audioExtra);
		const seriesTitle = `Bộ Pháp âm ${mark}`;
		const series = unwrap<{ id: string }>(await admin.call("POST", "series", { title: seriesTitle }));
		await admin.call("PUT", `series/${series.id}/parts`, { version: 1, postIds: [idFirst] });

		await page.goto("/quan-tri/trang-tri-tue");

		// the groups start closed except the first (the page is long): open them all

		await page.getByRole("button", { name: "Mở tất cả" }).click();
		const audio = card(page, "audio");
		await expect(audio).toBeVisible({ timeout: 60_000 });
		await audio.getByLabel("Tìm theo tên").fill(`Địa Tạng ${mark}`);
		await audio.getByRole("button", { name: `Ghim ${first}` }).click();
		await expect(audio.getByRole("list").first()).toContainText(first);
		await audio.getByLabel("Tìm theo tên").fill(`Bát Chánh ${mark}`);
		await audio.getByRole("button", { name: `Ghim ${second}` }).click();
		await audio.getByLabel("Tìm theo tên").fill("");
		await audio.getByRole("button", { name: "Đưa mục ghim 2 lên" }).click();
		await audio.getByRole("button", { name: "Lưu nháp" }).click();
		await expect(audio.getByText("Đã lưu bản nháp.")).toBeVisible();
		expect((storedSetting("page.tri-tue.audio.draft") as { pins: unknown[] }).pins).toEqual([
			{ type: "post", id: idSecond },
			{ type: "post", id: idFirst },
		]);

		// a pin the editor did not choose in this visit is named by what the server told (pinTitles)
		await page.reload();
		// the groups start closed except the first (the page is long): open them all
		await page.getByRole("button", { name: "Mở tất cả" }).click();
		await expect(audio).toBeVisible({ timeout: 60_000 });
		await expect(audio.getByRole("button", { name: `Bỏ ghim ${second}` })).toBeVisible();
		await expect(audio.getByRole("button", { name: `Bỏ ghim ${first}` })).toBeVisible();
		await expect(audio).not.toContainText("chưa rõ tên");
		await audio.getByRole("button", { name: `Bỏ ghim ${second}` }).click();
		await expect(audio.getByRole("button", { name: `Bỏ ghim ${second}` })).toHaveCount(0);

		// the search reaches series too
		await audio.getByLabel("Loại mục").selectOption("series");
		await audio.getByLabel("Tìm theo tên").fill(mark);
		await expect(audio.getByRole("button", { name: `Ghim ${seriesTitle}` })).toBeVisible();
		await audio.getByRole("button", { name: "Bỏ nháp" }).click();
		await expect(audio).not.toContainText("Đang có bản nháp chưa xuất bản");
	});

	test("a reader with view-only rights sees the cards but no save buttons", async ({ page, baseURL }) => {
		const admin = await superAdminApi(baseURL!);
		const author = await makeAccount(admin, baseURL!, "role-author", "tt-xem");
		await signInOnPage(page, author.email, author.password);
		await page.goto("/quan-tri/trang-tri-tue");
		// the groups start closed except the first (the page is long): open them all
		await page.getByRole("button", { name: "Mở tất cả" }).click();
		await expect(card(page, "header")).toBeVisible({ timeout: 60_000 });
		await expect(page.getByRole("button", { name: "Lưu nháp" })).toHaveCount(0);
		await expect(page.getByRole("button", { name: "Xuất bản", exact: true })).toHaveCount(0);
		await expect(card(page, "header").getByLabel("Tiêu đề")).toBeDisabled();
	});
});

test.describe("Bộ bài", () => {
	test("parts: a post of another series is named and warned about, unsaved parts ask before leaving, and a save takes the server's answer (no second GET)", async ({ page, baseURL }) => {
		const admin = await openAsAdmin(page, baseURL!);
		const mark = stamp();
		const post = await seedPost(admin, `Bài đang ở bộ khác ${mark}`, "phap-am", audioExtra);
		const free = await seedPost(admin, `Bài chưa vào bộ ${mark}`, "phap-am", audioExtra);
		const owner = unwrap<{ id: string; version: number }>(await admin.call("POST", "series", { title: `Bộ chủ cũ ${mark}` }));
		expect((await admin.call("PUT", `series/${owner.id}/parts`, { version: owner.version, postIds: [post] })).status).toBe(200);
		const target = unwrap<{ id: string }>(await admin.call("POST", "series", { title: `Bộ nhận ${mark}` }));

		await page.goto(`/quan-tri/bo-bai/${target.id}`);
		await expect(page.getByLabel("Tên bộ")).toHaveValue(`Bộ nhận ${mark}`, { timeout: 60_000 });
		await page.getByLabel("Thêm bài: tìm theo tên").fill(`Bài đang ở bộ khác ${mark}`);
		const result = page.getByRole("list", { name: "Kết quả tìm bài" }).getByRole("listitem").filter({ hasText: `Bài đang ở bộ khác ${mark}` });
		await expect(result).toContainText(`Đang thuộc bộ “Bộ chủ cũ ${mark}”`);
		await result.getByRole("button", { name: /Thêm .* vào bộ/ }).click();
		await expect(page.getByText(`đang thuộc bộ “Bộ chủ cũ ${mark}”. Khi bạn lưu danh sách phần`)).toBeVisible();

		// an unsaved list asks before the page is left, in the page itself
		await page.getByRole("link", { name: "← Về danh sách bộ" }).click();
		await expect(page.getByText("Còn thay đổi chưa lưu.")).toBeVisible();
		await page.getByRole("button", { name: "Ở lại" }).click();
		await expect(page.getByText("Còn thay đổi chưa lưu.")).toHaveCount(0);
		await expect(page).toHaveURL(new RegExp(`/quan-tri/bo-bai/${target.id}$`));

		// the save: one PUT, and no GET of the series after it; the warning goes, the post is now in this series only
		const seen: string[] = [];
		page.on("request", (request) => {
			if (request.url().includes(`/series/${target.id}`)) seen.push(`${request.method()} ${new URL(request.url()).pathname.split("/v1/")[1]}`);
		});
		await page.getByLabel("Thêm bài: tìm theo tên").fill(`Bài chưa vào bộ ${mark}`);
		await page.getByRole("button", { name: `Thêm Bài chưa vào bộ ${mark} vào bộ` }).click();
		await page.getByRole("button", { name: "Lưu danh sách phần" }).click();
		await expect(page.getByText("Đã lưu danh sách phần.")).toBeVisible();
		await expect(page.getByText("Khi bạn lưu danh sách phần")).toHaveCount(0);
		expect(seen).toEqual([`PUT series/${target.id}/parts`]);
		const held = unwrap<{ posts: { id: string }[] }>(await admin.call("GET", `series/${target.id}`));
		expect(held.posts.map((part) => part.id)).toEqual([post, free]);
		// saved: leaving no longer asks; and the details save with the version the parts' answer gave
		await page.getByLabel("Mô tả").fill("Mô tả sau khi lưu phần.");
		await page.getByRole("button", { name: "Lưu thông tin" }).click();
		await expect(page.getByText("Đã lưu thông tin bộ.")).toBeVisible();
		expect(seen).toEqual([`PUT series/${target.id}/parts`, `PUT series/${target.id}`]);
		await page.getByRole("link", { name: "← Về danh sách bộ" }).click();
		await expect(page).toHaveURL(/\/quan-tri\/bo-bai$/);
	});

	test("create a series, add posts, reorder, remove, save; a stale version shows a block; delete", async ({ page, baseURL }) => {
		const admin = await openAsAdmin(page, baseURL!);
		const mark = stamp();
		const name = `Bộ Kinh Địa Tạng ${mark}`;
		const first = `Pháp âm Kinh Địa Tạng ${mark}`;
		const second = `Video Lễ Vu Lan ${mark}`;
		const idFirst = await seedPost(admin, first, "phap-am", audioExtra);
		const idSecond = await seedPost(admin, second, "video", { youtubeId: "abcdefghijk" });

		await page.goto("/quan-tri/bo-bai");
		await expect(page.getByRole("heading", { name: "Bộ bài", level: 1 })).toBeVisible({ timeout: 60_000 });

		// create: the title is required, the server says so beside the field
		await page.getByRole("link", { name: "Tạo bộ mới" }).click();
		await page.getByRole("button", { name: "Tạo bộ" }).click();
		await expect(page.getByText("Nhập tên bộ.")).toBeVisible();
		await page.getByLabel("Tên bộ").fill(name);
		await page.getByRole("button", { name: "Tạo bộ" }).click();
		await expect(page).toHaveURL(/\/quan-tri\/bo-bai\/(?!moi$)[\w-]+$/);
		const id = page.url().split("/").pop()!;
		await expect(page.getByText("Bộ chưa có bài nào.")).toBeVisible();

		// parts: search, add two, move the second up, save, and the server holds that order
		await page.getByLabel("Thêm bài: tìm theo tên").fill(`Địa Tạng ${mark}`);
		await page.getByRole("button", { name: `Thêm ${first} vào bộ` }).click();
		await page.getByLabel("Thêm bài: tìm theo tên").fill(`Vu Lan ${mark}`);
		await page.getByRole("button", { name: `Thêm ${second} vào bộ` }).click();
		await page.getByRole("button", { name: "Đưa phần 2 lên" }).click();
		await page.getByRole("button", { name: "Lưu danh sách phần" }).click();
		await expect(page.getByText("Đã lưu danh sách phần.")).toBeVisible();
		let detail = unwrap<{ version: number; posts: { id: string }[] }>(await admin.call("GET", `series/${id}`));
		expect(detail.posts.map((part) => part.id)).toEqual([idSecond, idFirst]);

		// removing a part does not delete the post: it only leaves the list (then it is saved)
		await page.getByRole("button", { name: `Gỡ ${second} khỏi bộ` }).click();
		await page.getByRole("button", { name: "Lưu danh sách phần" }).click();
		await expect(page.getByText("Đã lưu danh sách phần.")).toBeVisible();
		detail = unwrap(await admin.call("GET", `series/${id}`));
		expect(detail.posts.map((part) => part.id)).toEqual([idFirst]);

		// the details save with the version the page holds (it moved on with the parts' save)
		await page.getByLabel("Mô tả").fill("Các bài giảng Kinh Địa Tạng.");
		await page.getByRole("button", { name: "Lưu thông tin" }).click();
		await expect(page.getByText("Đã lưu thông tin bộ.")).toBeVisible();
		await shot(page, "bo-bai-chi-tiet");

		// someone else saved first: the page says so in a block, and nothing is overwritten
		detail = unwrap(await admin.call("GET", `series/${id}`));
		const bumped = await admin.call("PUT", `series/${id}`, { version: detail.version, description: "Do người khác sửa." });
		expect(bumped.status, JSON.stringify(bumped.json)).toBe(200);
		await page.getByLabel("Tên bộ").fill("Tên do tôi đổi");
		await page.getByRole("button", { name: "Lưu thông tin" }).click();
		const conflict = page.getByTestId("series-conflict");
		await expect(conflict).toContainText("vừa được người khác sửa");
		expect(unwrap<{ title: string }>(await admin.call("GET", `series/${id}`)).title).toBe(name);
		await conflict.getByRole("button", { name: "Tải bản mới nhất" }).click();
		await expect(page.getByLabel("Tên bộ")).toHaveValue(name);
		await expect(page.getByTestId("series-conflict")).toHaveCount(0);

		// the list shows it with its part count and state
		await page.goto("/quan-tri/bo-bai");
		const row = page.getByRole("row", { name: new RegExp(name) });
		await expect(row).toContainText("1");
		await expect(row).toContainText("Đang hiện");
		await shot(page, "bo-bai");

		// delete asks again in the page, then goes back to the list
		await row.getByRole("link", { name }).click();
		await page.getByRole("button", { name: "Xóa bộ bài" }).click();
		await expect(page.getByText(/Chuyển bộ bài vào thùng rác/)).toBeVisible();
		await page.getByRole("button", { name: "Chuyển vào thùng rác" }).click();
		await expect(page).toHaveURL(/\/quan-tri\/bo-bai$/);
		await expect(page.getByRole("row", { name: new RegExp(name) })).toHaveCount(0);
		// the post that was in the series is still there, no longer in any series
		const left = unwrap<{ seriesId: string | null }>(await admin.call("GET", `posts/${idFirst}`));
		expect(left.seriesId ?? null).toBeNull();
	});
});

test.describe("Biểu mẫu bài viết", () => {
	test("the Thuộc bộ box is only for Trí Tuệ Phật Pháp; left empty the save carries no series field; a chosen series is saved", async ({ page, baseURL }) => {
		const admin = await openAsAdmin(page, baseURL!);
		const mark = stamp();
		const created = await admin.call("POST", "posts", { title: `Bài thử bộ ${mark}`, section: SECTION, summary: "Tóm tắt", contentHtml: "<p>Nội dung</p>" });
		expect(created.status).toBe(200);
		const post = unwrap<{ id: string }>(created);
		const other = await admin.call("POST", "posts", { title: `Bài ngoài bộ ${mark}`, section: "dong-chay-hoang-phap", summary: "Tóm tắt", contentHtml: "<p>Nội dung</p>" });
		const outside = unwrap<{ id: string }>(other);
		const seriesTitle = `Bộ chọn từ bài ${mark}`;
		const series = unwrap<{ id: string }>(await admin.call("POST", "series", { title: seriesTitle }));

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
		await page.getByRole("textbox", { name: "Tác giả" }).fill("Người viết");
		await page.keyboard.press("Control+s");
		await expect.poll(() => requests.length).toBe(1);
		expect(requests[0]).not.toHaveProperty("seriesId");
		expect(requests[0]).not.toHaveProperty("seriesPosition");
		await expect(page.getByText(/Đã lưu \(phiên bản \d+\)/)).toBeVisible();

		// choosing a series shows "Phần số" and sends both fields; the server holds them
		await page.reload();
		await expect(page.locator(".ProseMirror")).toBeVisible({ timeout: 90_000 });
		// (the box lists only 20 series, and earlier runs left more than that: it is found by name)
		await page.getByLabel("Tìm bộ").fill(mark);
		await expect(page.getByLabel("Thuộc bộ").locator("option", { hasText: seriesTitle })).toHaveCount(1);
		await page.getByLabel("Thuộc bộ").selectOption({ label: seriesTitle });
		await page.getByLabel("Phần số").fill("2");
		await page.getByRole("textbox", { name: "Tác giả" }).fill("Người viết hai");
		await page.keyboard.press("Control+s");
		await expect.poll(() => requests.length).toBe(2);
		expect(requests[1]).toMatchObject({ seriesId: series.id, seriesPosition: 2 });
		await expect(page.getByText(/Đã lưu \(phiên bản \d+\)/)).toBeVisible();
		const saved = unwrap<{ seriesId: string; seriesPosition: number }>(await admin.call("GET", `posts/${post.id}`));
		expect(saved).toMatchObject({ seriesId: series.id, seriesPosition: 2 });
	});
	test("with more than 20 series the box finds one by name and a reload still names the post's series", async ({ page, baseURL }) => {
		const admin = await openAsAdmin(page, baseURL!);
		const mark = stamp();
		const created = await admin.call("POST", "posts", { title: `Bài bộ dài ${mark}`, section: SECTION, summary: "Tóm tắt", contentHtml: "<p>Nội dung</p>" });
		const post = unwrap<{ id: string }>(created);
		for (let n = 1; n <= 22; n++) expect((await admin.call("POST", "series", { title: `Bộ dài ${mark} ${String(n).padStart(2, "0")}` })).status).toBe(200);
		const wanted = `Bộ dài ${mark} 22`;

		await page.goto(`/quan-tri/bai-viet/${post.id}`);
		await expect(page.locator(".ProseMirror")).toBeVisible({ timeout: 90_000 });
		// the box lists 20 of them; the 22nd is found by typing its name
		await expect(page.getByLabel("Thuộc bộ").locator("option", { hasText: wanted })).toHaveCount(0);
		await page.getByLabel("Tìm bộ").fill(`${mark} 22`);
		await expect(page.getByLabel("Thuộc bộ").locator("option", { hasText: wanted })).toHaveCount(1);
		await page.getByLabel("Thuộc bộ").selectOption({ label: wanted });
		// clearing the search does not lose the chosen series' name
		await page.getByLabel("Tìm bộ").fill("");
		await expect(page.getByLabel("Thuộc bộ").locator("option:checked")).toHaveText(wanted);
		await page.keyboard.press("Control+s");
		await expect(page.getByText(/Đã lưu \(phiên bản \d+\)/)).toBeVisible();

		// after a reload the series is outside the first 20 of the list, and its name is still the one shown
		await page.reload();
		await expect(page.locator(".ProseMirror")).toBeVisible({ timeout: 90_000 });
		await expect(page.getByLabel("Thuộc bộ").locator("option:checked")).toHaveText(wanted);
	});
});
