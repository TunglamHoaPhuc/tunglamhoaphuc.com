import { expect, test, type Locator, type Page } from "@playwright/test";
import { type AdminApi, makeAccount, signInOnPage, superAdminApi, superAdminLogin, unwrap } from "./helpers";

// Picking several pictures at once (RV-19.3 to 19.6): the library picker with tick boxes, the article body, the post's picture gallery and
// the gallery on the "new post" screen. Same server as post-gallery.spec.ts (a build that reads D1).
test.skip(({ isMobile }) => isMobile, "the admin flows are checked on the desktop project");
test.describe.configure({ mode: "serial" });
test.setTimeout(240_000);
test.use({ actionTimeout: 20_000, navigationTimeout: 60_000 });

type Post = { id: string; slug: string; version: number; title: string; contentHtml: string };
type Gallery = { version: number; items: { mediaId: string; title: string; caption: string }[] };

const stamp = `cna${Date.now().toString(36)}`;
const PICTURES = 27; // the picker shows 24 a page
const nameOf = (n: number) => `${stamp}-${String(n).padStart(2, "0")}.png`;
let api: AdminApi;
/** Library ids by picture number, 1 to PICTURES. */
const ids: string[] = [];

test.beforeAll(async ({ baseURL }) => {
	api = await superAdminApi(baseURL!);
	for (let n = 1; n <= PICTURES; n++) {
		ids[n] = await api.upload(nameOf(n));
		expect((await api.call("PATCH", `media/${ids[n]}`, { caption: `Chú thích ${nameOf(n)}` })).status).toBe(200);
	}
});
test.afterAll(async () => api?.dispose());

async function signIn(page: Page) {
	const login = superAdminLogin();
	await signInOnPage(page, login.email, login.password);
}
async function newPost(title: string): Promise<Post> {
	const made = await api.call("POST", "posts", { title, section: "dong-chay-hoang-phap", summary: "Tóm tắt", contentHtml: "<p>Đoạn mở đầu.</p>" });
	expect(made.status).toBe(200);
	return unwrap<Post>(made);
}
const galleryOf = async (id: string) => unwrap<Gallery>(await api.call("GET", `posts/${id}/gallery`));
const mediaIds = async (id: string) => (await galleryOf(id)).items.map((item) => item.mediaId);
/** How many posts have this word in the title: proves that no second post was made. */
async function postsWith(word: string): Promise<{ id: string }[]> {
	return unwrap<{ id: string }[]>(await api.call("GET", `posts?q=${encodeURIComponent(word)}&pageSize=50`));
}
const pickerIn = (scope: Page | Locator) => scope.getByRole("region", { name: "Chọn ảnh từ thư viện" });
const boxOf = (picker: Locator, n: number) => picker.getByRole("checkbox", { name: new RegExp(`^Chọn ảnh ${nameOf(n).replace(".", "\\.")}`) });
async function search(picker: Locator, text = stamp) {
	// the answer to this search, not the unfiltered list that is on screen until it comes
	const answered = picker.page().waitForResponse((response) => response.url().includes(`q=${text}`));
	await picker.getByLabel("Tìm ảnh").fill(text);
	await answered;
	await expect(picker.getByRole("checkbox", { name: new RegExp(`^Chọn ảnh ${text}`) }).first()).toBeVisible();
	await expect(picker.locator('[aria-busy="true"]')).toHaveCount(0);
}
const galleryBlock = (page: Page) => page.getByRole("region", { name: "Thư viện ảnh", exact: true });
/** Opens the gallery's picker, ticks the pictures in this order and puts them in the list. */
async function addToGallery(page: Page, numbers: number[]) {
	const block = galleryBlock(page);
	await block.getByRole("button", { name: "Chọn nhiều ảnh từ kho Media" }).click();
	const picker = pickerIn(block);
	await search(picker);
	let shown = 1;
	for (const n of numbers) {
		const on = n > PICTURES - 24 ? 1 : 2; // newest first: pictures 1 to 3 are on page 2
		if (on !== shown) await picker.getByRole("button", { name: on === 2 ? "Trang sau" : "Trang trước" }).click();
		shown = on;
		await boxOf(picker, n).check();
	}
	await picker.getByRole("button", { name: `Chèn ${numbers.length} ảnh đã chọn` }).click();
	await expect(picker).toHaveCount(0);
}
async function openEditor(page: Page, path: string) {
	await page.goto(path);
	await expect(page.locator(".ProseMirror")).toBeVisible({ timeout: 90_000 });
}

test("RV-19.3 and 19.4: three pictures of page 1 and two of page 2 go into the body in the order they were ticked; one undo takes out all five", async ({ page }) => {
	const post = await newPost(`Chèn nhiều ảnh ${stamp}`);
	await signIn(page);
	await openEditor(page, `/quan-tri/bai-viet/${post.id}`);
	const body = page.locator(".ProseMirror");
	await body.click();
	await page.keyboard.press("Control+End");

	await page.getByRole("button", { name: "Chèn ảnh từ thư viện" }).click();
	const picker = pickerIn(page);
	// picking one stays the default: a click on a picture opens its form
	await expect(picker.getByText("Chọn một ảnh để dùng.")).toBeVisible();
	await expect(picker.getByRole("checkbox")).toHaveCount(0);
	await page.getByRole("button", { name: "Chọn nhiều ảnh", exact: true }).click();
	await search(picker);

	const requests: string[] = [];
	page.on("request", (request) => {
		if (request.url().includes("/api/quan-tri/")) requests.push(request.url());
	});
	const insert = picker.getByRole("button", { name: /^Chèn \d+ ảnh đã chọn$/ });
	await expect(insert).toBeDisabled();
	// page 1 holds pictures 27 to 4; ticked by keyboard and by mouse, out of the list's order
	await boxOf(picker, 20).focus();
	await page.keyboard.press("Space");
	await expect(boxOf(picker, 20)).toBeChecked();
	await boxOf(picker, 26).check();
	await boxOf(picker, 9).check();
	await expect(picker.getByText("Đã chọn 3 ảnh.")).toBeVisible();
	expect(requests, "ticking asks the server nothing").toEqual([]);
	await picker.getByRole("button", { name: "Trang sau" }).click();
	await boxOf(picker, 1).check();
	await boxOf(picker, 3).check();
	await expect(picker.getByText("Đã chọn 5 ảnh.")).toBeVisible();
	// back on page 1 and through a search and a folder, the ticks are still there
	await picker.getByRole("button", { name: "Trang trước" }).click();
	await expect(boxOf(picker, 26)).toBeChecked();
	await search(picker, nameOf(9).slice(0, -4));
	await expect(boxOf(picker, 9)).toBeChecked();
	await picker.getByLabel("Thư mục").selectOption("none");
	await expect(picker.getByText("Đã chọn 5 ảnh.")).toBeVisible();

	// words typed right before the insertion are not part of what one undo takes back
	await body.click();
	await page.keyboard.press("Control+End");
	await page.keyboard.type(" Chữ gõ ngay trước.");
	await insert.click();
	const want = [20, 26, 9, 1, 3].map((n) => ids[n]);
	const inBody = () => body.locator("figure img").evaluateAll((images) => images.map((image) => image.getAttribute("data-media-id")));
	expect(await inBody()).toEqual(want);
	await page.keyboard.press("Control+z");
	expect(await inBody()).toEqual([]);
	await expect(body).toContainText("Chữ gõ ngay trước.");
	await page.keyboard.press("Control+y");
	expect(await inBody()).toEqual(want);

	await page.getByRole("button", { name: "Lưu", exact: true }).click();
	await expect(page.getByText(/Đã lưu \(phiên bản \d+\)/)).toBeVisible();
	await openEditor(page, `/quan-tri/bai-viet/${post.id}`);
	expect(await inBody()).toEqual(want);
	await expect(body.locator("figure").first().locator("figcaption")).toHaveText(`Chú thích ${nameOf(20)}`);
	await expect(body.locator("figure img").first()).toHaveAttribute("alt", nameOf(20));

	// a second lot goes after the picture that is selected, it does not replace it
	await body.locator("figure img").last().click();
	await page.getByRole("button", { name: "Chèn ảnh từ thư viện" }).click();
	await page.getByRole("button", { name: "Chọn nhiều ảnh", exact: true }).click();
	const again = page.locator('[aria-label="Chọn ảnh từ thư viện"]').first();
	await search(again);
	await boxOf(again, 5).check();
	await again.getByRole("button", { name: "Chèn 1 ảnh đã chọn" }).click();
	expect(await inBody()).toEqual([...want, ids[5]]);
});

test("RV-19.4: one picture still goes through its form with the description and the caption", async ({ page }) => {
	const post = await newPost(`Chèn một ảnh ${stamp}`);
	await signIn(page);
	await openEditor(page, `/quan-tri/bai-viet/${post.id}`);
	await page.locator(".ProseMirror").click();
	await page.getByRole("button", { name: "Chèn ảnh từ thư viện" }).click();
	const picker = pickerIn(page);
	await picker.getByLabel("Tìm ảnh").fill(nameOf(7).slice(0, -4));
	await picker.getByRole("button", { name: nameOf(7) }).click();
	await expect(page.getByLabel("Mô tả ảnh (cho người khiếm thị)")).toHaveValue(nameOf(7));
	await expect(page.getByLabel("Chú thích dưới ảnh")).toHaveValue(`Chú thích ${nameOf(7)}`);
	await page.getByLabel("Chú thích dưới ảnh").fill("Chú thích riêng");
	await page.getByRole("button", { name: "Chèn ảnh", exact: true }).click();
	await expect(page.locator(".ProseMirror figcaption")).toHaveText("Chú thích riêng");
});

test("RV-19.5: the gallery takes several pictures from the library, leaves out repeated ones and says how many", async ({ page }) => {
	const post = await newPost(`Thư viện nhiều ảnh ${stamp}`);
	await signIn(page);
	await openEditor(page, `/quan-tri/bai-viet/${post.id}`);
	const block = galleryBlock(page);
	await addToGallery(page, [12, 4, 8]);
	await expect(block.getByText("Đã thêm 3 ảnh vào danh sách.")).toBeVisible();
	await addToGallery(page, [8, 15, 12]);
	await expect(block.getByText("Đã thêm 1 ảnh vào danh sách. 2 ảnh đã có trong bài nên được bỏ qua.")).toBeVisible();
	await block.getByRole("button", { name: "Lưu thư viện" }).click();
	await expect(block.getByText("Đã lưu thư viện ảnh.")).toBeVisible();
	expect(await mediaIds(post.id)).toEqual([12, 4, 8, 15].map((n) => ids[n]));
});

test("RV-19.5: past 300 pictures the rest is left out and counted", async ({ page }) => {
	const post = await newPost(`Thư viện gần đầy ${stamp}`);
	await signIn(page);
	// a gallery of 299 answered by the test: making 299 pictures would only slow it down
	await page.route(`**/posts/${post.id}/gallery`, async (route) => {
		const items = Array.from({ length: 299 }, (_, i) => ({ mediaId: `gia-${i}`, title: "", caption: "", url: "/brand/x.png", thumbUrl: "/brand/x.png", width: 1, height: 1, sizeBytes: 1 }));
		await route.fulfill({ json: { data: { postId: post.id, albumId: "gia", version: 1, items, canUpdate: true } } });
	});
	await openEditor(page, `/quan-tri/bai-viet/${post.id}`);
	await addToGallery(page, [2, 6, 10]);
	const block = galleryBlock(page);
	await expect(block.getByText("Đã thêm 1 ảnh vào danh sách. 2 ảnh bị bỏ vì thư viện chứa tối đa 300 ảnh.")).toBeVisible();
	await expect(block.getByRole("list", { name: "Ảnh trong thư viện của bài" }).getByRole("listitem")).toHaveCount(300);
	await expect(block.getByRole("button", { name: "Chọn nhiều ảnh từ kho Media" })).toBeDisabled();
});

// ------------------------------------------------------------------ RV-19.6: the gallery on the "Thêm bài" screen

const NEW = "/quan-tri/bai-viet/moi";
const editUrl = /\/quan-tri\/bai-viet\/post-[a-z0-9]+$/;
const createButton = (page: Page) => page.getByRole("button", { name: "Tạo bản nháp" });
const saveButton = (page: Page) => page.getByRole("button", { name: "Lưu", exact: true });
const failure = (page: Page) => page.getByText("ảnh chưa được ghi vào thư viện ảnh của bài.");
/** Counts the writes the page sends. */
function writes(page: Page): { posts: number; puts: number; patches: number } {
	const count = { posts: 0, puts: 0, patches: 0 };
	page.on("request", (request) => {
		const path = new URL(request.url()).pathname;
		if (request.method() === "POST" && path.endsWith("/v1/posts")) count.posts++;
		if (request.method() === "PUT" && path.endsWith("/gallery")) count.puts++;
		if (request.method() === "PATCH") count.patches++;
	});
	return count;
}
async function startNew(page: Page, word: string, numbers: number[]) {
	await openEditor(page, NEW);
	await page.getByLabel("Tiêu đề", { exact: true }).fill(`Bài mới ${word}`);
	if (numbers.length) await addToGallery(page, numbers);
}

test("RV-19.6: a new post and its pictures are saved with one press; nothing is written before; the public page shows the album", async ({ page, baseURL }) => {
	const word = `${stamp}a`;
	await signIn(page);
	const count = writes(page);
	await startNew(page, word, [3, 21, 14]);
	await expect(galleryBlock(page).getByRole("button", { name: "Lưu thư viện" })).toHaveCount(0);
	await galleryBlock(page).getByLabel("Chú thích ảnh 1").fill(`Chú thích mới ${word}`);
	expect(count).toEqual({ posts: 0, puts: 0, patches: 0 });
	expect(await postsWith(word)).toHaveLength(0);
	// leaving now would lose the pictures: the page asks
	await page.getByRole("link", { name: "← Bài viết" }).click();
	await expect(page.getByText("Còn thay đổi chưa lưu.")).toBeVisible();
	await page.getByRole("button", { name: "Ở lại" }).click();

	await createButton(page).dblclick();
	await page.waitForURL(editUrl);
	await expect(galleryBlock(page).getByLabel("Chú thích ảnh 1")).toHaveValue(`Chú thích mới ${word}`);
	const made = await postsWith(word);
	expect(made).toHaveLength(1);
	expect(count).toEqual({ posts: 1, puts: 1, patches: 0 });
	expect(await mediaIds(made[0].id)).toEqual([3, 21, 14].map((n) => ids[n]));

	expect((await api.call("POST", `posts/${made[0].id}/publish`, {})).status).toBe(200);
	const slug = unwrap<Post>(await api.call("GET", `posts/${made[0].id}`)).slug;
	await expect(async () => {
		const html = await (await fetch(`${baseURL}/dong-chay-hoang-phap/${slug}?t=${Date.now()}`)).text();
		expect(html).toContain("Album ảnh tư liệu");
		expect(html.match(/class="tlhp-gallery-item"/g) ?? []).toHaveLength(3);
		expect(html).toContain(`Chú thích mới ${word}`);
	}).toPass({ timeout: 60_000 });
});

test("RV-19.6: only pictures chosen, nothing typed: leaving still asks", async ({ page }) => {
	await signIn(page);
	await openEditor(page, NEW);
	await addToGallery(page, [2]);
	await page.getByRole("link", { name: "← Bài viết" }).click();
	await expect(page.getByText("Còn thay đổi chưa lưu.")).toBeVisible();
	await page.getByRole("button", { name: "Bỏ thay đổi" }).click();
	await page.waitForURL(/\/quan-tri\/bai-viet$/);
});

test("RV-19.6: without pictures a new post is made as before", async ({ page }) => {
	const word = `${stamp}b`;
	await signIn(page);
	const count = writes(page);
	await startNew(page, word, []);
	await createButton(page).dblclick();
	await page.waitForURL(editUrl);
	expect(count).toEqual({ posts: 1, puts: 0, patches: 0 });
	expect(await postsWith(word)).toHaveLength(1);
});

test("RV-19.6: the pictures fail to be written: the retry writes only them, saving again never makes a second post, later typing stays", async ({ page }) => {
	const word = `${stamp}c`;
	await signIn(page);
	const count = writes(page);
	await startNew(page, word, [5, 6]);
	await page.route("**/gallery", (route) => (route.request().method() === "PUT" ? route.fulfill({ status: 500, json: { error: { code: "server_error", message: "Lỗi giả." } } }) : route.continue()));
	await createButton(page).click();
	await expect(failure(page)).toBeVisible();
	expect(await postsWith(word)).toHaveLength(1);
	const [{ id }] = await postsWith(word);

	// typed after the failure, saved with the button and with Ctrl+S: the same post takes it
	await page.locator(".ProseMirror").click();
	await page.keyboard.type("Chữ gõ sau khi lỗi.");
	await saveButton(page).click();
	await expect(page.getByText(/Đã lưu \(phiên bản \d+\)/)).toBeVisible();
	await expect(failure(page)).toBeVisible();
	await page.keyboard.press("Control+s");
	await expect(failure(page)).toBeVisible();
	await page.getByRole("button", { name: "Thử ghi ảnh lại" }).click();
	await expect(failure(page)).toBeVisible();
	expect(count.posts).toBe(1);
	expect(count.patches).toBe(1);
	expect(unwrap<Post>(await api.call("GET", `posts/${id}`)).contentHtml).toContain("Chữ gõ sau khi lỗi.");

	// more is typed, then the retry goes through: only the pictures are written and the words stay on the screen
	await page.unroute("**/gallery");
	await page.locator(".ProseMirror").click();
	await page.keyboard.press("Control+End");
	await page.keyboard.type(" Gõ thêm lần nữa.");
	await page.getByRole("button", { name: "Thử ghi ảnh lại" }).click();
	await expect(page.getByText("Các thay đổi khác chưa được lưu: hãy bấm Lưu.")).toBeVisible();
	await expect(page.locator(".ProseMirror")).toContainText("Gõ thêm lần nữa.");
	expect(count).toMatchObject({ posts: 1, patches: 1 });
	expect(await mediaIds(id)).toEqual([ids[5], ids[6]]);
	await page.keyboard.press("Control+s");
	await page.waitForURL(new RegExp(`${id}$`));
	await expect(page.locator(".ProseMirror")).toContainText("Chữ gõ sau khi lỗi. Gõ thêm lần nữa.");
	expect(count.posts).toBe(1);
	expect(await postsWith(word)).toHaveLength(1);
	expect(await mediaIds(id)).toEqual([ids[5], ids[6]]);
});

test("RV-19.6: the pictures were written but the answers got lost: the retry reads them back and counts them as done", async ({ page }) => {
	const word = `${stamp}d`;
	await signIn(page);
	const count = writes(page);
	await startNew(page, word, [7, 8]);
	const statuses: number[] = [];
	await page.route("**/gallery", async (route) => {
		if (route.request().method() === "PUT" && statuses.length === 0) statuses.push((await route.fetch()).status());
		await route.abort();
	});
	await createButton(page).click();
	await expect(failure(page)).toBeVisible();
	await expect(page.getByText("Chưa rõ ảnh đã được ghi hay chưa")).toBeVisible();
	expect(statuses).toEqual([200]);
	await page.unroute("**/gallery");
	const refused = page.waitForResponse((response) => response.request().method() === "PUT");
	await page.getByRole("button", { name: "Thử ghi ảnh lại" }).click();
	expect((await refused).status()).toBe(409);
	await page.waitForURL(editUrl);
	expect(count.posts).toBe(1);
	const made = await postsWith(word);
	expect(made).toHaveLength(1);
	expect((await galleryOf(made[0].id)).version).toBe(2);
	expect(await mediaIds(made[0].id)).toEqual([ids[7], ids[8]]);
	// the page it moved to can save the text: the version is the right one
	await page.getByLabel("Tiêu đề", { exact: true }).fill(`Bài mới ${word} sửa`);
	await saveButton(page).click();
	await expect(page.getByText(/Đã lưu \(phiên bản 3\)/)).toBeVisible();
});

test("RV-19.6: the answer to the creation got lost: the page says so and a second press is refused for the address, not a second post", async ({ page }) => {
	const word = `${stamp}e`;
	await signIn(page);
	await startNew(page, word, [9]);
	let first = true;
	await page.route("**/v1/posts", async (route) => {
		if (route.request().method() !== "POST" || !first) return route.continue();
		first = false;
		await route.fetch();
		await route.abort();
	});
	await createButton(page).click();
	await expect(page.getByText("Chưa rõ bài đã được tạo hay chưa.")).toBeVisible();
	await createButton(page).click();
	await expect(page.getByText("nhiều khả năng là chính bài được tạo ở lần bấm trước")).toBeVisible();
	// no other address is offered: one click on it and the next press would make a second post
	await expect(page.getByRole("button", { name: "Dùng đường dẫn gợi ý" })).toHaveCount(0);
	await page.getByRole("button", { name: "Kiểm tra", exact: true }).click();
	await expect(page.locator("#content-slug-note")).toContainText("đã có");
	await expect(page.getByRole("button", { name: "Dùng đường dẫn gợi ý" })).toHaveCount(0);
	expect(await postsWith(word)).toHaveLength(1);
	await expect(galleryBlock(page).getByRole("list", { name: "Ảnh trong thư viện của bài" }).getByRole("listitem")).toHaveCount(1);
});

test("RV-19.6: while a picture is still going up the post cannot be made, and the page says why", async ({ page }) => {
	const word = `${stamp}f`;
	await signIn(page);
	const count = writes(page);
	await startNew(page, word, []);
	let release = () => {};
	const held = new Promise<void>((resolve) => (release = resolve));
	await page.route("**/v1/media", async (route) => {
		if (route.request().method() === "POST") await held;
		await route.continue();
	});
	const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
	await galleryBlock(page).locator('input[type="file"]').setInputFiles({ name: `${word}.png`, mimeType: "image/png", buffer: Buffer.concat([png, Buffer.from(word)]) });
	await createButton(page).click();
	const wait = page.getByText("Ảnh còn đang tải lên nên chưa tạo bài được.");
	await expect(wait).toBeVisible();
	await page.keyboard.press("Control+s");
	expect(count.posts).toBe(0);
	release();
	await expect(galleryBlock(page).getByText("xong", { exact: true })).toBeVisible();
	await expect(wait).toHaveCount(0);
	await createButton(page).click();
	await page.waitForURL(editUrl);
	const made = await postsWith(word);
	expect(made).toHaveLength(1);
	expect(await mediaIds(made[0].id)).toHaveLength(1);
});

test("RV-19.6: the notice about a running upload belongs to that press: the next upload does not bring it back", async ({ page }) => {
	const word = `${stamp}h`;
	await signIn(page);
	await startNew(page, word, []);
	let release = () => {};
	let held = new Promise<void>((resolve) => (release = resolve));
	await page.route("**/v1/media", async (route) => {
		if (route.request().method() === "POST") await held;
		await route.continue();
	});
	const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
	const send = (name: string) => galleryBlock(page).locator('input[type="file"]').setInputFiles({ name, mimeType: "image/png", buffer: Buffer.concat([png, Buffer.from(name)]) });
	const running = galleryBlock(page).getByText("Đang tải ảnh lên, xin đừng đóng trang.");
	const wait = page.getByText("Ảnh còn đang tải lên nên chưa tạo bài được.");
	await send(`${word}-1.png`);
	await createButton(page).click();
	await expect(wait).toBeVisible();
	release();
	await expect(running).toHaveCount(0);
	held = new Promise<void>((resolve) => (release = resolve));
	await send(`${word}-2.png`);
	await expect(running).toBeVisible();
	await expect(wait).toHaveCount(0);
	release();
	await expect(running).toHaveCount(0);
});

test("RV-19.6: a picture added after a write whose outcome was not known: no false conflict, both the pictures and the words are saved", async ({ page }) => {
	const word = `${stamp}i`;
	await signIn(page);
	const count = writes(page);
	await startNew(page, word, [7, 8]);
	let reached = false;
	await page.route("**/gallery", async (route) => {
		if (route.request().method() === "PUT" && !reached) {
			reached = true;
			await route.fetch();
		}
		await route.abort();
	});
	await createButton(page).click();
	await expect(page.getByText("Chưa rõ ảnh đã được ghi hay chưa")).toBeVisible();
	await page.unroute("**/gallery");
	await addToGallery(page, [9]);
	await page.locator(".ProseMirror").click();
	await page.keyboard.type("Chữ gõ sau khi chưa rõ.");
	await saveButton(page).click();
	await page.waitForURL(editUrl);
	const made = await postsWith(word);
	expect(made).toHaveLength(1);
	expect(count.posts).toBe(1);
	expect(await mediaIds(made[0].id)).toEqual([7, 8, 9].map((n) => ids[n]));
	expect(unwrap<Post>(await api.call("GET", `posts/${made[0].id}`)).contentHtml).toContain("Chữ gõ sau khi chưa rõ.");
});

test("RV-19.6: all pictures taken out after a write whose outcome was not known: the words are saved and the gallery is empty", async ({ page }) => {
	const word = `${stamp}k`;
	await signIn(page);
	await startNew(page, word, [7]);
	let reached = false;
	await page.route("**/gallery", async (route) => {
		if (route.request().method() === "PUT" && !reached) {
			reached = true;
			await route.fetch();
		}
		await route.abort();
	});
	await createButton(page).click();
	await expect(page.getByText("Chưa rõ ảnh đã được ghi hay chưa")).toBeVisible();
	await page.unroute("**/gallery");
	await galleryBlock(page).getByRole("button", { name: /^Gỡ .* khỏi bài$/ }).click();
	await page.locator(".ProseMirror").click();
	await page.keyboard.type("Chữ gõ sau khi gỡ ảnh.");
	await saveButton(page).click();
	await page.waitForURL(editUrl);
	const [made] = await postsWith(word);
	expect(await mediaIds(made.id)).toEqual([]);
	expect(unwrap<Post>(await api.call("GET", `posts/${made.id}`)).contentHtml).toContain("Chữ gõ sau khi gỡ ảnh.");
});

test("RV-19.6: words typed and a picture chosen while a post without pictures is being made are not lost", async ({ page }) => {
	const word = `${stamp}l`;
	await signIn(page);
	const count = writes(page);
	await startNew(page, word, []);
	let release = () => {};
	const held = new Promise<void>((resolve) => (release = resolve));
	await page.route("**/v1/posts", async (route) => {
		if (route.request().method() === "POST") await held;
		await route.continue();
	});
	await createButton(page).click();
	await page.locator(".ProseMirror").click();
	await page.keyboard.type("Chữ gõ trong lúc chờ.");
	await addToGallery(page, [12]);
	release();
	await expect(page.getByText("Phần bạn thêm trong lúc đó chưa được lưu: hãy bấm Lưu.")).toBeVisible();
	await expect(page.locator(".ProseMirror")).toContainText("Chữ gõ trong lúc chờ.");
	await saveButton(page).click();
	await page.waitForURL(editUrl);
	const made = await postsWith(word);
	expect(made).toHaveLength(1);
	expect(count.posts).toBe(1);
	expect(await mediaIds(made[0].id)).toEqual([ids[12]]);
	await expect(page.locator(".ProseMirror")).toContainText("Chữ gõ trong lúc chờ.");
});

test("RV-19.3: two pickers for several pictures open on one page do not share an id", async ({ page }) => {
	await signIn(page);
	await openEditor(page, NEW);
	await page.getByRole("button", { name: "Chèn ảnh từ thư viện" }).click();
	await page.getByRole("button", { name: "Chọn nhiều ảnh", exact: true }).click();
	await galleryBlock(page).getByRole("button", { name: "Chọn nhiều ảnh từ kho Media" }).click();
	const pickers = pickerIn(page);
	await expect(pickers).toHaveCount(2);
	await pickers.nth(1).getByText("Tìm ảnh", { exact: true }).click();
	await expect(pickers.nth(1).getByRole("searchbox")).toBeFocused();
	const fieldIds = await pickers.locator("input[type=search], select").evaluateAll((fields) => fields.map((field) => field.id));
	expect(new Set(fieldIds).size).toBe(4);
});

test("RV-19.6: the block is for posts only, and an author has it on their own new post", async ({ page, baseURL }) => {
	const author = await makeAccount(api, baseURL!, "role-author", "chonanh");
	await signInOnPage(page, author.email, author.password);
	for (const [path, title] of [["/quan-tri/gioi-thieu/moi", "Thêm trang"], ["/quan-tri/tong-chi/moi", "Thêm bài"]]) {
		await openEditor(page, path);
		await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
		await expect(createButton(page)).toBeEnabled();
		await expect(galleryBlock(page)).toHaveCount(0);
	}
	const word = `${stamp}g`;
	await startNew(page, word, [11, 10]);
	await createButton(page).click();
	await page.waitForURL(editUrl);
	const made = await postsWith(word);
	expect(await mediaIds(made[0].id)).toEqual([ids[11], ids[10]]);
});
