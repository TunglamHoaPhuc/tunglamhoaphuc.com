import { expect, test, type Page } from "@playwright/test";
import { signInOnPage, superAdminApi, superAdminLogin, unwrap } from "./helpers";

// RV-30.2 and RV-28.1 in the browser: a topic is made, picked in a post's own form next to the temple, survives a reload and a restored
// version, moves with a merge, and comes off again; no tag is lost on the way.
test.skip(({ isMobile }) => isMobile, "the admin flows are checked on the desktop project");
test.setTimeout(600_000);

type Post = { id: string; version: number; temple: string; topicIds: string[]; title: string };

async function save(page: Page) {
	await page.keyboard.press("Control+s");
	await expect(page.getByText(/Đã lưu \(phiên bản \d+\)/)).toBeVisible({ timeout: 60_000 });
}

/** Through the screen "Thêm chủ đề"; the id is the one in the address afterwards. */
async function makeTopic(page: Page, title: string): Promise<string> {
	await page.goto("/quan-tri/chu-de/moi");
	await expect(async () => {
		await page.getByLabel("Tên chủ đề").fill(title);
		await page.getByLabel("Mảng nội dung").selectOption({ index: 1 });
		await expect(page.getByLabel("Tên chủ đề")).toHaveValue(title, { timeout: 500 });
	}).toPass({ timeout: 90_000 });
	await page.getByRole("button", { name: "Tạo chủ đề" }).click();
	await page.waitForURL(/\/quan-tri\/chu-de\/(?!moi)/, { timeout: 60_000 });
	return decodeURIComponent(new URL(page.url()).pathname.split("/").pop()!);
}

test("pick, restore, merge and take off a topic; the temple is saved with the post", async ({ page, baseURL }) => {
	const admin = await superAdminApi(baseURL!);
	const stamp = Date.now().toString(36);
	const read = async (id: string) => unwrap<Post>(await admin.call("GET", `posts/${id}`));
	const post = unwrap<Post>(await admin.call("POST", "posts", { title: `Bài thử chủ đề ${stamp}`, section: "dong-chay-hoang-phap", summary: "Tóm tắt", contentHtml: "<p>Nội dung thử</p>" }));

	const { email, password } = superAdminLogin();
	await signInOnPage(page, email, password);
	const from = await makeTopic(page, `Niệm Phật thử ${stamp}`);
	const into = await makeTopic(page, `Tịnh độ thử ${stamp}`);

	// picked by typing without accents; saved with the post, still there after a reload
	await page.goto(`/quan-tri/bai-viet/${post.id}`);
	const search = page.getByRole("combobox", { name: "Tìm chủ đề" });
	await expect(search).toBeVisible({ timeout: 120_000 });
	await expect(async () => {
		await search.fill(`niem phat thu ${stamp}`);
		await expect(page.getByRole("listbox", { name: "Danh mục chủ đề" }).getByRole("option")).toHaveCount(1, { timeout: 2000 });
	}).toPass({ timeout: 60_000 });
	await search.press("ArrowDown");
	await search.press("Enter");
	const chip = page.getByRole("button", { name: `Gỡ chủ đề Niệm Phật thử ${stamp}` });
	await expect(chip).toBeVisible();
	await page.getByLabel("Chùa", { exact: true }).selectOption("quynh-nhai");
	await save(page);
	await page.reload();
	await expect(chip).toBeVisible({ timeout: 120_000 });
	await expect(page.getByLabel("Chùa", { exact: true })).toHaveValue("quynh-nhai");
	const tagged = await read(post.id);
	expect(tagged).toMatchObject({ temple: "quynh-nhai", topicIds: [from] });

	// an older version brings back what it had; restoring the tagged one brings the tag and the temple back
	expect((await admin.call("POST", `posts/${post.id}/revisions/${post.version}/restore`, { version: tagged.version })).status).toBe(200);
	const older = await read(post.id);
	expect(older).toMatchObject({ temple: "", topicIds: [] });
	expect((await admin.call("POST", `posts/${post.id}/revisions/${tagged.version}/restore`, { version: older.version })).status).toBe(200);
	expect(await read(post.id)).toMatchObject({ temple: "quynh-nhai", topicIds: [from] });

	// merged on its own screen, after a question in the page: the post carries the topic that stays
	await page.goto(`/quan-tri/chu-de/${from}`);
	await expect(page.getByRole("heading", { name: "Lộ trình học (1 mục)" })).toBeVisible({ timeout: 90_000 });
	await page.getByLabel("Chủ đề nhận").selectOption(into);
	await page.getByRole("button", { name: "Gộp…" }).click();
	await page.getByRole("button", { name: "Gộp chủ đề" }).click();
	await page.waitForURL(new RegExp(`/quan-tri/chu-de/${into}$`), { timeout: 60_000 });
	expect((await read(post.id)).topicIds).toEqual([into]);

	// taken off with its button
	await page.goto(`/quan-tri/bai-viet/${post.id}`);
	await page.getByRole("button", { name: `Gỡ chủ đề Tịnh độ thử ${stamp}` }).click({ timeout: 120_000 });
	await save(page);
	expect((await read(post.id)).topicIds).toEqual([]);

	await admin.call("DELETE", `posts/${post.id}`);
	await admin.call("DELETE", `topics/${into}`);
	await admin.dispose();
});
