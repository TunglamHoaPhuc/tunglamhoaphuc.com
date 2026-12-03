import { expect, test } from "@playwright/test";
import { pngBuffer, signInOnPage, superAdminApi, superAdminLogin } from "./helpers";

// The picture gallery of a post: upload through the editor's block, reorder, caption, save, reload; the API, an edit of the
// post and the public page all agree. Needs the dev server read content from D1 (TLHP_CONTENT_SOURCE=d1), as content.spec.ts does.
test.skip(({ isMobile }) => isMobile, "the admin flows are checked on the desktop project");
test.setTimeout(300_000);

type Post = { id: string; slug: string; version: number };
type Gallery = { version?: number; items: { mediaId: string; title: string; caption: string }[] };
const data = <T>(response: { json: unknown }) => (response.json as { data: T }).data;
const tint = () => `#${Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, "0")}`;

async function publicText(baseURL: string, path: string, want: string, tries = 20): Promise<string> {
	let html = "";
	for (let i = 0; i < tries; i++) {
		const response = await fetch(`${baseURL}${path}?t=${Date.now()}`, { headers: { "cache-control": "no-cache" } });
		html = response.ok ? await response.text() : "";
		if (html.includes(want)) return html;
		await new Promise((resolve) => setTimeout(resolve, 3000));
	}
	return html;
}

test("upload three pictures, reorder, caption, save, reload; the post edit keeps them and the public page shows the album", async ({ page, baseURL }) => {
	const api = await superAdminApi(baseURL!);
	const login = superAdminLogin();
	const stamp = Date.now().toString(36);
	const created = await api.call("POST", "posts", { title: `Bài thư viện ảnh ${stamp}`, section: "dong-chay-hoang-phap", summary: "Tóm tắt", contentHtml: `<p>Nội dung thư viện ${stamp}</p>` });
	expect(created.status).toBe(200);
	const post = data<Post>(created);

	await signInOnPage(page, login.email, login.password);
	await page.goto(`/quan-tri/bai-viet/${post.id}`);
	await expect(page.locator(".ProseMirror")).toBeVisible({ timeout: 90_000 });
	const block = page.getByRole("region", { name: "Thư viện ảnh", exact: true });
	await block.scrollIntoViewIfNeeded();
	await expect(block.getByText("Bài này chưa có ảnh trong thư viện.")).toBeVisible({ timeout: 30_000 });

	// three small pictures made in the page (the browser turns each into WebP before the upload)
	const files = [];
	for (let i = 1; i <= 3; i++) files.push({ name: `tvab-${stamp}-${i}.png`, mimeType: "image/png", buffer: await pngBuffer(page, 320 + i * 10, 240, tint()) });
	await block.locator('input[type="file"]').setInputFiles(files);
	await expect(block.getByText("xong")).toHaveCount(3, { timeout: 60_000 });
	const list = block.getByRole("list", { name: "Ảnh trong thư viện của bài" });
	await expect(list.getByRole("listitem")).toHaveCount(3);

	// the first picture goes one place down, and the new first one gets a caption
	const ids = async () => data<Gallery>(await api.call("GET", `posts/${post.id}/gallery`)).items.map((item) => item.mediaId);
	await block.getByRole("button", { name: /^Đưa .* xuống sau$/ }).first().click();
	await block.getByLabel("Chú thích ảnh 1").fill(`Chú thích đầu ${stamp}`);
	await block.getByRole("button", { name: "Lưu thư viện" }).click();
	await expect(block.getByText("Đã lưu thư viện ảnh.")).toBeVisible({ timeout: 30_000 });

	const saved = data<Gallery>(await api.call("GET", `posts/${post.id}/gallery`));
	expect(saved.items).toHaveLength(3);
	expect(saved.items[0].caption).toBe(`Chú thích đầu ${stamp}`);
	const order = saved.items.map((item) => item.mediaId);

	// after a reload the order and the caption are the same
	await page.reload();
	await expect(page.getByRole("region", { name: "Thư viện ảnh", exact: true }).getByLabel("Chú thích ảnh 1")).toHaveValue(`Chú thích đầu ${stamp}`, { timeout: 90_000 });
	await expect(page.getByRole("region", { name: "Thư viện ảnh", exact: true }).getByRole("listitem")).toHaveCount(3);
	expect(await ids()).toEqual(order);

	// editing the post (the title) does not lose the gallery or its media usage
	const current = data<Post>(await api.call("GET", `posts/${post.id}`));
	const patched = await api.call("PATCH", `posts/${post.id}`, { version: current.version, title: `Bài thư viện ảnh ${stamp} (sửa)` });
	expect(patched.status).toBe(200);
	expect(await ids()).toEqual(order);
	for (const mediaId of order) {
		const media = data<{ usageCount?: number }>(await api.call("GET", `media/${mediaId}`));
		expect(media.usageCount ?? 1, "the picture is still counted as used").toBeGreaterThan(0);
	}

	// published, the public page shows the album with all three
	expect((await api.call("POST", `posts/${post.id}/publish`, {})).status).toBe(200);
	const html = await publicText(baseURL!, `/dong-chay-hoang-phap/${post.slug}`, "Album ảnh tư liệu");
	expect(html).toContain("Album ảnh tư liệu");
	expect(html).toMatch(/>3(<!-- -->)? ảnh</);
	expect(html.match(/class="tlhp-gallery-item"/g) ?? []).toHaveLength(3);
	expect(html).toContain(`Chú thích đầu ${stamp}`);
	await api.dispose();
});

test("a published post with no album still shows normally on the public site", async ({ baseURL }) => {
	const api = await superAdminApi(baseURL!);
	const stamp = Date.now().toString(36);
	const marker = `Không album ${stamp}`;
	const created = await api.call("POST", "posts", { title: `Bài không album ${stamp}`, section: "dong-chay-hoang-phap", summary: "Tóm tắt", contentHtml: `<p>${marker}</p>` });
	const post = data<Post>(created);
	expect((await api.call("POST", `posts/${post.id}/publish`, {})).status).toBe(200);
	const html = await publicText(baseURL!, `/dong-chay-hoang-phap/${post.slug}`, marker);
	expect(html).toContain(marker);
	expect(html).not.toContain("Album ảnh tư liệu");
	expect(data<Gallery>(await api.call("GET", `posts/${post.id}/gallery`)).items).toEqual([]);
	await api.dispose();
});
