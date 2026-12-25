import { expect as baseExpect, test } from "@playwright/test";
import { AdminApi, localDb, makeAccount, signInOnPage, superAdminApi, superAdminLogin, unwrap } from "./helpers";

const expect = baseExpect.configure({ timeout: 60_000 }); // a dev server compiles as it goes

// RV-20 on the screen, without asking YouTube for anything: the switch, the settings and their errors, and a suggestion picked for a draft.
// The runs themselves (drafts, no double, the lock, a dead network) are in tests/unit/admin/youtube-sync.test.ts.
test.describe.configure({ mode: "serial" });
test.skip(({ isMobile }) => isMobile, "the admin flows are checked on the desktop project");
test.setTimeout(900_000);

const stamp = Date.now().toString(36);
const VIDEO = `e2e${stamp}xxxxxxxxxxx`.slice(0, 11);
const TITLE = `Bài giảng thử ${stamp} (Phần 3)`;
const SERIES = `Bộ thử đồng bộ ${stamp}`;
let admin: AdminApi;
let post: { id: string };

/** The switch back on, the hourly run off, whatever an earlier run left. */
async function reset() {
	const { config } = unwrap<{ config: { version: number } }>(await admin.call("GET", "youtube-sync"));
	expect((await admin.call("PUT", "youtube-sync/config", { version: config.version, enabled: true, auto: false, shorts: false, playlists: [] })).status).toBe(200);
}

test.beforeAll(async ({ baseURL }) => {
	test.setTimeout(300_000);
	admin = await superAdminApi(baseURL!);
	await reset();
	post = unwrap<{ id: string }>(await admin.call("POST", "posts", { title: TITLE, section: "tri-tue-phat-phap", summary: "s" }));
	expect((await admin.call("POST", "series", { title: SERIES })).status).toBeLessThan(300);
	const db = localDb();
	const now = new Date().toISOString();
	db.prepare("INSERT INTO youtube_video (video_id, title, published_at, status, post_id, hashtags, playlists, created_at, updated_at) VALUES (?, ?, ?, 'draft', ?, ?, ?, ?, ?)").run(VIDEO, TITLE, now, post.id, `["thu${stamp}"]`, JSON.stringify([{ id: "PLx", title: SERIES }]), now, now);
	db.close();
});
test.afterAll(async () => {
	test.setTimeout(120_000);
	const db = localDb();
	db.prepare("DELETE FROM youtube_video WHERE video_id = ?").run(VIDEO);
	db.close();
	await reset();
	await admin.dispose();
});

test("off is off, the settings are checked, and a suggestion goes on the draft only once it is picked", async ({ page }) => {
	const { email, password } = superAdminLogin();
	await signInOnPage(page, email, password);
	await page.goto("/quan-tri/dong-bo-youtube");
	await expect(page.getByRole("heading", { name: "Đồng bộ YouTube", level: 1 })).toBeVisible({ timeout: 120_000 });

	const run = page.getByRole("button", { name: "Đồng bộ ngay" });
	await expect(run).toBeEnabled();
	await page.getByRole("button", { name: "Tắt đồng bộ" }).click();
	await expect(page.getByText("Đồng bộ đang tắt: không chạy tự động")).toBeVisible();
	await expect(run).toBeDisabled();
	expect((await admin.call("POST", "youtube-sync/run", { start: true })).status).toBe(409);
	await page.getByRole("button", { name: "Bật lại đồng bộ" }).click();
	await expect(run).toBeEnabled();

	await expect(page.getByLabel("Tự động đồng bộ mỗi giờ")).not.toBeChecked();
	await expect(page.getByLabel("Lấy cả video ngắn (Shorts)")).not.toBeChecked();
	const playlists = page.getByLabel("Playlist dùng để gợi ý bộ bài (không bắt buộc)");
	await playlists.fill("https://example.test/abc");
	await page.getByRole("button", { name: "Lưu cấu hình" }).click();
	await expect(page.getByText("Không đọc được playlist")).toBeVisible();
	await expect(playlists).toHaveAttribute("aria-invalid", "true");

	const row = page.getByRole("listitem").filter({ hasText: TITLE });
	const pick = row.getByRole("checkbox", { name: SERIES });
	await expect(pick).not.toBeChecked();
	await expect(row.getByRole("button", { name: "Gắn mục đã chọn" })).toBeDisabled();
	await pick.check();
	await expect(row.getByLabel("Phần số")).toHaveValue("3");
	await row.getByRole("button", { name: "Gắn mục đã chọn" }).click();
	await expect(page.getByText(`Đã gắn vào bài “${TITLE}”.`)).toBeVisible();
	await expect(row.getByText(`Bộ bài: ${SERIES}, phần 3.`)).toBeVisible();
	expect(unwrap<{ status: string; seriesPosition: number }>(await admin.call("GET", `posts/${post.id}`))).toMatchObject({ status: "draft", seriesPosition: 3 });

	await page.setViewportSize({ width: 360, height: 800 });
	// Polled: the page is laid out for the new width a moment after the call answers.
	const targets = page.locator(".tq-yt button, .tq-yt a, .tq-yt .tq-input, .tq-yt .tq-check");
	await expect.poll(() => targets.evaluateAll((nodes) => Math.min(...nodes.map((node) => node.getBoundingClientRect().height)))).toBeGreaterThanOrEqual(43.9);
	expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test("an Author looks at it and has no button to run or change anything", async ({ page, baseURL }) => {
	const author = await makeAccount(admin, baseURL!, "role-author", "yt-author");
	await signInOnPage(page, author.email, author.password);
	await page.goto("/quan-tri/dong-bo-youtube");
	await expect(page.getByRole("heading", { name: "Trạng thái" })).toBeVisible({ timeout: 120_000 });
	for (const name of ["Đồng bộ ngay", "Tắt đồng bộ", "Lưu cấu hình"]) await expect(page.getByRole("button", { name })).toHaveCount(0);
	await expect(page.getByLabel("Mã kênh YouTube")).toBeDisabled();
});
