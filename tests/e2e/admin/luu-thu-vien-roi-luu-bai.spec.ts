import { expect, test, type Page } from "@playwright/test";
import { type AdminApi, signInOnPage, superAdminApi, superAdminLogin, unwrap } from "./helpers";

// PT-06: saving the picture gallery and then the text (or the other way round) on the edit screen must not say that somebody else
// changed the post; a change that somebody else did make must still be refused. Same server as post-gallery.spec.ts.
test.skip(({ isMobile }) => isMobile, "the admin flows are checked on the desktop project");
test.describe.configure({ mode: "serial" });
test.setTimeout(180_000);
test.use({ actionTimeout: 20_000, navigationTimeout: 60_000 });

type Post = { id: string; version: number; title: string; status: string };
type Gallery = { version: number; items: { mediaId: string; title: string; caption: string }[] };
const stamp = `pt06${Date.now().toString(36)}`;
let api: AdminApi;
let mediaId = "";

test.beforeAll(async ({ baseURL }) => {
	api = await superAdminApi(baseURL!);
	mediaId = await api.upload(`${stamp}.png`);
});
test.afterAll(async () => api?.dispose());

const postOf = async (id: string) => unwrap<Post>(await api.call("GET", `posts/${id}`));
const galleryOf = async (id: string) => unwrap<Gallery>(await api.call("GET", `posts/${id}/gallery`));
const block = (page: Page) => page.getByRole("region", { name: "Thư viện ảnh", exact: true });
const title = (page: Page) => page.getByLabel("Tiêu đề", { exact: true });
const caption = (page: Page) => block(page).getByLabel("Chú thích ảnh 1");
const saveText = (page: Page) => page.getByRole("button", { name: "Lưu", exact: true }).click();
const saveGallery = (page: Page) => block(page).getByRole("button", { name: "Lưu thư viện" }).click();
const textConflict = (page: Page) => page.getByText("Bài vừa được người khác lưu nên lần lưu của bạn bị từ chối.");
const galleryConflict = (page: Page) => page.getByText("Thư viện ảnh của bài này đã được người khác sửa trước khi bạn lưu.");

/** A post with one picture in its gallery, open on the edit screen. */
async function open(page: Page, name: string): Promise<string> {
	const post = unwrap<Post>(await api.call("POST", "posts", { title: `${name} ${stamp}`, section: "dong-chay-hoang-phap", summary: "Tóm tắt", contentHtml: "<p>Đoạn mở đầu.</p>" }));
	expect((await api.call("PUT", `posts/${post.id}/gallery`, { version: post.version, items: [{ mediaId, title: "", caption: "" }] })).status).toBe(200);
	const login = superAdminLogin();
	await signInOnPage(page, login.email, login.password);
	await page.goto(`/quan-tri/bai-viet/${post.id}`);
	await expect(caption(page)).toBeVisible({ timeout: 90_000 });
	return post.id;
}

test("the gallery and the text are saved in turns, many times, without a conflict", async ({ page }) => {
	const id = await open(page, "Lưu xen kẽ");
	for (const round of [1, 2, 3]) {
		await caption(page).fill(`Chú thích lần ${round}`);
		await title(page).fill(`Tiêu đề lần ${round} ${stamp}`);
		await saveGallery(page);
		await expect(block(page).getByText("Đã lưu thư viện ảnh.")).toBeVisible();
		await expect(title(page), "what was typed stays").toHaveValue(`Tiêu đề lần ${round} ${stamp}`);
		await saveText(page);
		await expect(page.getByText(/^Đã lưu \(phiên bản \d+\)\.$/)).toBeVisible();
		await expect(textConflict(page)).toHaveCount(0);
	}
	// the text twice in a row, then the gallery
	await title(page).fill(`Tiêu đề cuối ${stamp}`);
	await saveText(page);
	await expect.poll(async () => (await postOf(id)).title).toBe(`Tiêu đề cuối ${stamp}`);
	await caption(page).fill("Chú thích cuối");
	await saveGallery(page);
	await expect.poll(async () => (await galleryOf(id)).items[0].caption).toBe("Chú thích cuối");
	await expect(galleryConflict(page)).toHaveCount(0);

	// a status change goes through the same version
	await page.getByRole("button", { name: "Xuất bản ngay" }).click();
	await expect.poll(async () => (await postOf(id)).status).toBe("published");
	await caption(page).fill("Chú thích sau khi đăng");
	await saveGallery(page);
	await expect.poll(async () => (await galleryOf(id)).items[0].caption).toBe("Chú thích sau khi đăng");
	await expect(galleryConflict(page)).toHaveCount(0);
});

test("an old version is restored right after the gallery was saved; the gallery on the screen, which that changed, is not written over it", async ({ page }) => {
	const id = await open(page, "Khôi phục");
	const first = (await postOf(id)).title;
	await title(page).fill(`Tiêu đề mới ${stamp}`);
	await saveText(page);
	await expect.poll(async () => (await postOf(id)).title).toBe(`Tiêu đề mới ${stamp}`);
	await caption(page).fill("Trước khi khôi phục");
	await saveGallery(page);
	await expect.poll(async () => (await galleryOf(id)).items[0].caption).toBe("Trước khi khôi phục");
	await page.getByRole("button", { name: "Khôi phục bản này" }).last().click(); // the first version
	await page.getByRole("group", { name: /^Xác nhận khôi phục bản/ }).getByRole("button").first().click();
	await expect.poll(async () => (await postOf(id)).title).toBe(first);
	await expect(title(page)).toHaveValue(first);
	await caption(page).fill("Sau khi khôi phục");
	await saveGallery(page);
	await expect(galleryConflict(page)).toBeVisible();
	expect((await galleryOf(id)).items, "version 1 had no gallery, and restoring brings that back").toEqual([]);
	// the text goes on from the restored version, and the gallery still does not slip through behind it
	await title(page).fill(`Sau khôi phục ${stamp}`);
	await saveText(page);
	await expect.poll(async () => (await postOf(id)).title).toBe(`Sau khôi phục ${stamp}`);
	const refused = page.waitForResponse((response) => response.request().method() === "PUT" && response.url().endsWith("/gallery"));
	await saveGallery(page);
	expect((await refused).status()).toBe(409);
	expect((await galleryOf(id)).items).toEqual([]);
});

test("saving the text while the gallery is still on its way waits for it, and typing meanwhile stays", async ({ page }) => {
	const id = await open(page, "Lưu cùng lúc");
	await page.route("**/gallery", async (route) => {
		if (route.request().method() === "PUT") await new Promise((done) => setTimeout(done, 1500));
		await route.continue();
	});
	await caption(page).fill("Chú thích gửi đi");
	await title(page).fill(`Tiêu đề gửi đi ${stamp}`);
	await saveGallery(page);
	await caption(page).fill("Chú thích gõ thêm");
	await saveText(page);
	await expect.poll(async () => (await postOf(id)).title).toBe(`Tiêu đề gửi đi ${stamp}`);
	expect((await galleryOf(id)).items[0].caption).toBe("Chú thích gửi đi");
	await expect(caption(page)).toHaveValue("Chú thích gõ thêm");
	await expect(textConflict(page)).toHaveCount(0);
	await saveGallery(page);
	await expect.poll(async () => (await galleryOf(id)).items[0].caption).toBe("Chú thích gõ thêm");
	await expect(galleryConflict(page)).toHaveCount(0);
});

test("a change that somebody else made is still refused, on both sides", async ({ page }) => {
	const id = await open(page, "Người khác sửa");
	// somebody else saves the text
	expect((await api.call("PATCH", `posts/${id}`, { version: (await postOf(id)).version, title: `Của người khác ${stamp}` })).status).toBe(200);
	await caption(page).fill("Của tôi");
	await saveGallery(page);
	await expect(galleryConflict(page)).toBeVisible();
	await title(page).fill(`Của tôi ${stamp}`);
	await saveText(page);
	await expect(textConflict(page)).toBeVisible();
	expect((await postOf(id)).title).toBe(`Của người khác ${stamp}`);

	// taking the newest gallery and saving it does not let the old text through
	await block(page).getByRole("button", { name: "Tải bản mới nhất" }).click();
	await expect(galleryConflict(page)).toHaveCount(0);
	await caption(page).fill("Của tôi, sau khi tải lại");
	await saveGallery(page);
	await expect.poll(async () => (await galleryOf(id)).items[0].caption).toBe("Của tôi, sau khi tải lại");
	const refused = page.waitForResponse((response) => response.request().method() === "PATCH" && response.url().includes(`/posts/${id}`));
	await saveText(page);
	expect((await refused).status()).toBe(409);
	expect((await postOf(id)).title).toBe(`Của người khác ${stamp}`);

	// somebody else changes the gallery between two saves of this page
	await page.reload();
	await expect(caption(page)).toBeVisible({ timeout: 90_000 });
	const other = await galleryOf(id);
	expect((await api.call("PUT", `posts/${id}/gallery`, { version: other.version, items: [{ mediaId, title: "", caption: "Ảnh của người khác" }] })).status).toBe(200);
	await caption(page).fill("Ghi đè");
	await saveGallery(page);
	await expect(galleryConflict(page)).toBeVisible();
	expect((await galleryOf(id)).items[0].caption).toBe("Ảnh của người khác");
});
