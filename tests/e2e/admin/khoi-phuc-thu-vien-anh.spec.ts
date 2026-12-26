import { expect, test, type Page } from "@playwright/test";
import { type AdminApi, signInOnPage, superAdminApi, superAdminLogin, unwrap } from "./helpers";

// Restoring a version of the picture gallery puts the pictures back, on the screen too, and leaves the text as it is.
// Same server as post-gallery.spec.ts.
test.skip(({ isMobile }) => isMobile, "the admin flows are checked on the desktop project");
test.setTimeout(180_000);
test.use({ actionTimeout: 20_000, navigationTimeout: 60_000 });

type Post = { id: string; version: number; title: string };
type Gallery = { version: number; items: { mediaId: string }[] };
const stamp = `kpta${Date.now().toString(36)}`;
let api: AdminApi;
let mediaId = "";

test.beforeAll(async ({ baseURL }) => {
	api = await superAdminApi(baseURL!);
	mediaId = await api.upload(`${stamp}.png`);
});
test.afterAll(async () => api?.dispose());

const block = (page: Page) => page.getByRole("region", { name: "Thư viện ảnh", exact: true });
const title = (page: Page) => page.getByLabel("Tiêu đề", { exact: true });

test("a version of the gallery comes back on the screen and can be edited on; the text stays", async ({ page }) => {
	const post = unwrap<Post>(await api.call("POST", "posts", { title: `Khôi phục ảnh ${stamp}`, section: "dong-chay-hoang-phap", summary: "Tóm tắt", contentHtml: "<p>Đoạn mở đầu.</p>" }));
	const galleryOf = async () => unwrap<Gallery>(await api.call("GET", `posts/${post.id}/gallery`));
	expect((await api.call("PUT", `posts/${post.id}/gallery`, { version: 1, items: [{ mediaId, title: "", caption: "Chú thích cũ" }] })).status).toBe(200);
	expect((await api.call("PUT", `posts/${post.id}/gallery`, { version: 2, items: [] })).status).toBe(200);
	const login = superAdminLogin();
	await signInOnPage(page, login.email, login.password);
	await page.goto(`/quan-tri/bai-viet/${post.id}`);
	await expect(block(page).getByRole("button", { name: "Lưu thư viện" })).toBeVisible({ timeout: 90_000 });
	await expect(block(page).getByLabel("Chú thích ảnh 1")).toHaveCount(0);

	// what was typed and not saved is asked about first, and staying restores nothing
	await title(page).fill(`Chưa lưu ${stamp}`);
	const version2 = page.getByRole("listitem").filter({ hasText: "Sửa thư viện ảnh (1 ảnh)" });
	await version2.getByRole("button", { name: "Khôi phục bản này" }).click();
	const confirm = page.getByRole("group", { name: "Xác nhận khôi phục bản 2" });
	await expect(confirm).toContainText("Khôi phục thư viện ảnh của bản 2");
	await confirm.getByRole("button", { name: "Khôi phục" }).click();
	await page.getByRole("button", { name: "Ở lại" }).click();
	expect((await galleryOf()).items).toHaveLength(0);

	await confirm.getByRole("button", { name: "Khôi phục" }).click();
	await page.getByRole("button", { name: "Bỏ thay đổi" }).click();
	await expect(page.getByText("Đã khôi phục thư viện ảnh (1 ảnh).")).toBeVisible();
	await expect(block(page).getByLabel("Chú thích ảnh 1")).toHaveValue("Chú thích cũ");
	await expect(title(page)).toHaveValue(`Khôi phục ảnh ${stamp}`);
	expect((await galleryOf()).items.map((item) => item.mediaId)).toEqual([mediaId]);

	// both sides go on from the restored version
	await block(page).getByLabel("Chú thích ảnh 1").fill("Chú thích mới");
	await block(page).getByRole("button", { name: "Lưu thư viện" }).click();
	await expect(block(page).getByText("Đã lưu thư viện ảnh.")).toBeVisible();
	await title(page).fill(`Sau khôi phục ${stamp}`);
	await page.getByRole("button", { name: "Lưu", exact: true }).click();
	await expect(page.getByText(/^Đã lưu \(phiên bản \d+\)\.$/)).toBeVisible();
});
