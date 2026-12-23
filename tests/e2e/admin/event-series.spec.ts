import { mkdirSync, readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { localDb, makeAccount, signInOnPage, superAdminApi, superAdminLogin, unwrap, type AdminApi } from "./helpers";

// RV-33, the screens of /quan-tri/khoa-tu against the REAL admin API and the LOCAL D1 (see the head of helpers.ts): one occasion, one
// holding with its three stages, a real sound file and real pictures, the draft kept over a reload, the preview link, one press that makes
// the event and the posts, a second press that makes no more of them, and taking it all off the site. Then what must never happen: typing
// lost to a dead network, another editor or a suggestion. KT_SHOTS=<folder> also saves a picture of every screen at 1440 and 390.
test.describe.configure({ mode: "serial" });
test.skip(({ isMobile }) => isMobile, "the phone width is set by the tests themselves");
test.setTimeout(240_000);

const mark = Date.now().toString(36);
const SERIES = `Vu Lan ${mark}`;
const HOLDING = `${SERIES} 2026`;
const SPEAKER = "Sư phụ";
const TRANSCRIPT = "[00:01] Kính thưa đại chúng, hôm nay chúng ta cùng nhắc lại hạnh hiếu.\n[00:05] Hiếu là gốc của muôn hạnh lành.\n\nMỗi ngày một việc nhỏ cho cha mẹ cũng là tu.";
let seriesId = "";
let holdingId = "";

/** Silence that is a real MP3: MPEG-1 Layer III frames, 128 kbit/s, 44.1 kHz, mono; 26 ms each. */
function mp3(seconds: number): Buffer {
	const frame = Buffer.alloc(417);
	frame.set([0xff, 0xfb, 0x90, 0xc4]);
	return Buffer.concat(Array.from({ length: Math.ceil((seconds * 44_100) / 1152) }, () => frame));
}

/** Signs in; on a busy machine the login form can still be emptied between typing and pressing (see signInOnPage): then once more. */
async function enter(page: Page, email: string, password: string) {
	for (let left = 3; ; left--) {
		const signedIn = signInOnPage(page, email, password).then(() => true);
		signedIn.catch(() => {}); // the attempt that was given up ends with the page
		const emptied = page.getByText("Nhập email.").waitFor({ timeout: 0 }).then(() => false);
		emptied.catch(() => {});
		if (await Promise.race([signedIn, emptied])) return;
		expect(left, "the login form keeps losing what was typed").toBeGreaterThan(0);
	}
}

async function open(page: Page, baseURL: string): Promise<AdminApi> {
	const admin = await superAdminApi(baseURL);
	const { email, password } = superAdminLogin();
	await enter(page, email, password);
	return admin;
}

const PHONE = { width: 390, height: 844 };
const DESK = { width: 1440, height: 900 };
/** What sticks out past the right edge of the page: nothing, or the innermost elements to look at. */
const sideways = (page: Page) =>
	page.evaluate(() => {
		const edge = document.documentElement.clientWidth;
		if (document.documentElement.scrollWidth <= edge) return [];
		const out = [...document.querySelectorAll<HTMLElement>("body *")].filter((node) => node.getBoundingClientRect().right > edge + 1);
		return out.map((node) => `${node.tagName}.${node.getAttribute("class") ?? ""} ${Math.round(node.getBoundingClientRect().right)}`).slice(0, 12);
	});

/** At both widths: nothing wider than the screen, every box to type in has a name; and a picture when asked for. */
async function look(page: Page, name: string) {
	for (const [width, size] of [["1440", DESK], ["390", PHONE]] as const) {
		await page.setViewportSize(size);
		await page.evaluate(() => window.scrollTo(0, 0));
		await page.waitForTimeout(250);
		expect(await sideways(page), `${name} at ${width}: no sideways scroll`).toEqual([]);
		const dir = process.env.KT_SHOTS;
		if (dir) {
			mkdirSync(dir, { recursive: true });
			await page.screenshot({ path: `${dir}/${name}-${width}.png`, fullPage: true });
		}
	}
	const nameless = await page.locator(".tq-kt input:visible, .tq-kt select:visible, .tq-kt textarea:visible").evaluateAll((nodes) =>
		(nodes as HTMLInputElement[]).filter((node) => !node.labels?.length && !node.getAttribute("aria-label") && !node.getAttribute("aria-labelledby")).map((node) => node.outerHTML.slice(0, 120)),
	);
	expect(nameless, `${name}: every field has a label`).toEqual([]);
	await page.setViewportSize(DESK);
}

const stage = (page: Page, name: string) => page.getByRole("button", { name: new RegExp(`^${name}`) }).first();
async function unfold(page: Page, name: string) {
	const button = stage(page, name);
	if ((await button.getAttribute("aria-expanded")) === "false") await button.click();
}
const bar = (page: Page) => page.getByRole("region", { name: "Lưu nháp" });
async function saveDraft(page: Page) {
	await bar(page).getByRole("button", { name: "Lưu nháp" }).click();
	await expect(bar(page)).toContainText("Đã lưu nháp", { timeout: 30_000 });
}
async function openHolding(page: Page) {
	await page.goto(`/quan-tri/khoa-tu/ky/${holdingId}`);
	await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 60_000 });
}
/** How many calendar events and posts carry this run's mark. */
function made(): { events: number; posts: number } {
	const db = localDb();
	try {
		const one = (sql: string) => (db.prepare(sql).get(`%${mark}%`) as { n: number }).n;
		return { events: one("SELECT count(*) AS n FROM calendar_event WHERE deleted_at IS NULL AND title LIKE ?"), posts: one("SELECT count(*) AS n FROM post WHERE deleted_at IS NULL AND title LIKE ?") };
	} finally {
		db.close();
	}
}

test("make an occasion and its holding", async ({ page, baseURL }) => {
	// the local database may have no categories: the ones publishing needs are put there (local only)
	const db = localDb();
	db.prepare("INSERT OR IGNORE INTO category (id, kind, section, slug, name, position) VALUES ('post:tri-tue-phat-phap:phap-am', 'post', 'tri-tue-phat-phap', 'phap-am', 'Pháp Âm', 0)").run();
	db.prepare("INSERT OR IGNORE INTO category (id, kind, section, slug, name, position) VALUES ('post:dong-chay-hoang-phap:tin-tuc', 'post', 'dong-chay-hoang-phap', 'tin-tuc', 'Tin tức', 0)").run();
	db.prepare("INSERT OR IGNORE INTO category (id, kind, section, slug, name, position) VALUES ('event::khoa-le', 'event', '', 'khoa-le', 'Khóa lễ', 1)").run();
	db.close();
	await open(page, baseURL!);
	await page.goto("/quan-tri");
	await page.getByRole("link", { name: "Dòng sự kiện và khóa tu" }).click();
	await expect(page.getByRole("heading", { level: 1, name: "Dòng sự kiện và khóa tu" })).toBeVisible({ timeout: 60_000 });
	await page.getByRole("button", { name: "Tạo dòng sự kiện" }).click();
	await page.getByRole("button", { name: "Tạo dòng", exact: true }).click();
	await expect(page.getByText("Nhập tên dòng sự kiện.")).toBeVisible();
	await expect(page.getByLabel("Tên dòng")).toBeFocused();
	await expect(page.getByLabel("Tên dòng")).toHaveAttribute("aria-required", "true");
	await page.getByRole("button", { name: "Đóng", exact: true }).click();
	await expect(page.getByRole("button", { name: "Tạo dòng sự kiện" })).toBeFocused();
	await page.getByRole("button", { name: "Tạo dòng sự kiện" }).click();
	await expect(page.getByLabel("Tên dòng")).toBeFocused();
	await look(page, "01-danh-sach-tao-dong");
	await page.getByLabel("Tên dòng").fill(SERIES);
	await page.getByLabel(/^Giới thiệu/).fill("Mùa báo hiếu hằng năm tại chùa.");
	await page.getByRole("button", { name: "Tạo dòng", exact: true }).click();
	await page.waitForURL(/\/quan-tri\/khoa-tu\/(?!ky)[\w-]+$/);
	seriesId = page.url().split("/").pop()!;

	await expect(page).toHaveTitle(new RegExp(`^${SERIES} – Quản trị`));
	await page.getByRole("button", { name: "Tạo kỳ và soạn nội dung" }).click();
	await expect(page.getByLabel("Ngày bắt đầu")).toBeFocused();
	await page.getByLabel("Ngày bắt đầu").fill("2026-08-27");
	await expect(page.getByLabel("Tên kỳ")).toHaveValue(HOLDING);
	await page.getByLabel("Ngày kết thúc").fill("2026-08-28");
	await look(page, "02-dong-chua-co-ky");
	await page.getByRole("button", { name: "Tạo kỳ và soạn nội dung" }).click();
	await page.waitForURL(/\/quan-tri\/khoa-tu\/ky\/[\w-]+$/);
	holdingId = page.url().split("/").pop()!;
	await expect(page.getByRole("heading", { level: 1, name: HOLDING })).toBeVisible({ timeout: 60_000 });
	await expect(page.getByRole("navigation", { name: "Các phần của kỳ" })).toContainText("Việc cần làm tiếp");
	await expect(page).toHaveTitle(new RegExp(`^${HOLDING} – Quản trị`));
	await look(page, "03-ky-moi");
});

test("fill the three stages, with a real sound and pictures; the draft survives a reload", async ({ page, baseURL }) => {
	await open(page, baseURL!);
	await openHolding(page);

	// Before
	await unfold(page, "Trước khóa tu");
	const kind = page.getByLabel("Loại sự kiện");
	await kind.selectOption({ label: "Khóa lễ" });
	await page.getByLabel("Địa điểm").fill("Chính điện chùa Tùng Lâm Hòa Phúc");
	await page.getByLabel("Thông báo").fill("Kính mời đại chúng về chùa dự lễ Vu Lan, tụng kinh báo hiếu và nghe pháp.");
	await page.getByRole("button", { name: "Thêm buổi", exact: true }).click();
	await page.getByLabel("Tên buổi 1").fill("Khai khóa");
	// an hour is missing: the save is refused, and the way to the place is shown
	await bar(page).getByRole("button", { name: "Lưu nháp" }).click();
	await expect(bar(page)).toContainText("Có 1 chỗ cần sửa");
	await expect(page.getByLabel("Bắt đầu buổi 1")).toBeFocused();
	await look(page, "04-loi-can-sua");
	await page.getByLabel("Bắt đầu buổi 1").fill("08:00");
	await page.getByLabel("Kết thúc buổi 1").fill("10:30");
	await page.getByRole("button", { name: "Thêm buổi", exact: true }).click();
	await page.getByLabel("Tên buổi 2").fill("Lễ bông hồng cài áo");
	await page.getByLabel("Ngày buổi 2").fill("2026-08-28");
	await page.getByLabel("Bắt đầu buổi 2").fill("19:00");
	await page.getByRole("textbox", { name: "Bài dẫn nhập" }).fill("Vu Lan là mùa nhớ ơn cha mẹ.");

	// During
	await unfold(page, "Trong khóa tu");
	await page.getByLabel("Tên bài pháp thoại").fill(`Hiếu hạnh ${mark}`);
	await page.getByLabel("Người giảng").fill(SPEAKER);
	await page.getByLabel("Chọn tệp âm thanh").setInputFiles({ name: "hieu-hanh.mp3", mimeType: "audio/mpeg", buffer: mp3(12) });
	// a sound that was chosen and not sent is not forgotten in silence
	await page.getByRole("button", { name: /^(Lưu nháp và xuất bản|Xuất bản)$/ }).click();
	await expect(page.getByText("Có tệp âm thanh đã chọn nhưng chưa tải lên.")).toBeVisible();
	await page.getByRole("button", { name: "Tải lên", exact: true }).click();
	await expect(page.getByLabel("Địa chỉ tệp âm thanh")).toHaveValue(/^\/anh-goc\/|^https:/, { timeout: 60_000 });
	await expect(page.getByLabel("Thời lượng")).toHaveValue("00:12");
	await page.getByLabel("Bản chép lời", { exact: true }).fill(TRANSCRIPT);
	await page.getByText("Xem trước bản chép lời và mốc giờ").click();
	await expect(page.getByText("3 đoạn, 2 đoạn có mốc giờ.")).toBeVisible();
	for (const [i, point] of ["Hiếu là gốc của muôn hạnh lành.", "Nhớ ơn thì tìm cách báo ơn.", "Báo hiếu bằng sự có mặt.", "Giữ giới là báo hiếu lâu dài.", "Mỗi ngày một việc nhỏ."].entries()) await page.getByLabel(`Ý ${i + 1}`, { exact: true }).fill(point);
	await page.getByRole("button", { name: "Thêm lời trích" }).click();
	await page.getByLabel("Lời trích 1", { exact: true }).fill("Hiếu là gốc của muôn hạnh lành.");
	await page.getByLabel("Mốc giờ lời trích 1").fill("00:05");
	await page.getByLabel("Dán đường dẫn YouTube").fill("https://www.youtube.com/watch?v=abcdefghijk&t=3");
	await expect(page.getByRole("group", { name: "Clip 1" })).toBeVisible();

	// After
	await unfold(page, "Sau khóa tu");
	await page.getByLabel("Tên bài tin").fill(`Lễ Vu Lan viên mãn ${mark}`);
	await page.getByLabel("Chuyên mục bài tin").selectOption({ label: "Tin tức" });
	await page.getByRole("textbox", { name: "Bài tin", exact: true }).fill("Hơn ba trăm Phật tử về chùa dự lễ.");
	const picture = readFileSync("public/images/hero/toan-canh-chua-1280.webp");
	const second = readFileSync("public/images/hero/toan-canh-chua-doc-760.webp");
	const third = readFileSync("public/brand/og-tung-lam-hoa-phuc.jpg");
	await page.getByLabel(/^Tải ảnh mới/).setInputFiles([
		{ name: `le-1-${mark}.webp`, mimeType: "image/webp", buffer: picture },
		{ name: `le-2-${mark}.webp`, mimeType: "image/webp", buffer: second },
		{ name: `le-3-${mark}.jpg`, mimeType: "image/jpeg", buffer: third },
	]);
	const album = page.getByRole("list", { name: "Ảnh trong album" });
	await expect(album.getByRole("button", { name: /^Ảnh \d/ })).toHaveCount(3, { timeout: 90_000 });
	await album.getByRole("button", { name: "Ảnh 1", exact: true }).click();
	await album.getByLabel("Tiêu đề ảnh").fill("Toàn cảnh buổi lễ");
	await album.getByLabel("Chú thích").fill("Đại chúng tụng kinh Vu Lan.");
	await album.getByRole("button", { name: "Đặt làm ảnh bìa" }).click();
	await page.getByLabel("Thêm thẻ").fill("Vu Lan, Báo hiếu");
	await page.getByLabel("Thêm thẻ").press("Enter");
	await expect(page.getByRole("list", { name: "Các thẻ" }).getByRole("listitem")).toHaveCount(2);

	await saveDraft(page);
	await page.reload();
	await expect(page.getByRole("heading", { level: 1, name: HOLDING })).toBeVisible({ timeout: 60_000 });
	await expect(page.getByTestId("kt-copy")).toHaveCount(0);
	for (const name of ["Trước khóa tu", "Trong khóa tu", "Sau khóa tu", "Bài 1"]) await unfold(page, name);
	await expect(page.getByLabel("Tên buổi 2")).toHaveValue("Lễ bông hồng cài áo");
	await expect(page.getByLabel("Thời lượng")).toHaveValue("00:12");
	await expect(page.getByLabel("Ý 5", { exact: true })).toHaveValue("Mỗi ngày một việc nhỏ.");
	await expect(page.getByLabel("Bản chép lời", { exact: true })).toHaveValue(TRANSCRIPT);
	await expect(page.getByRole("textbox", { name: "Bài tin", exact: true })).toContainText("Hơn ba trăm Phật tử");
	await expect(page.getByRole("textbox", { name: "Bài dẫn nhập" })).toContainText("Vu Lan là mùa nhớ ơn");
	await expect(page.getByRole("list", { name: "Ảnh trong album" }).getByRole("button", { name: "Ảnh 1: Toàn cảnh buổi lễ" })).toBeVisible();
	await expect(bar(page)).toContainText("Mọi thay đổi đã lưu");
	await page.getByRole("list", { name: "Ảnh trong album" }).getByRole("button", { name: "Ảnh 1: Toàn cảnh buổi lễ" }).click();
	await look(page, "05-ba-chang-day-du");
	expect(made(), "a draft makes nothing").toEqual({ events: 0, posts: 0 });
});

test("a dead network, another editor and a suggestion never take what was typed", async ({ page, baseURL }) => {
	const admin = await open(page, baseURL!);
	await openHolding(page);
	await unfold(page, "Trước khóa tu");
	const place = page.getByLabel("Địa điểm");

	// the network is gone: the words stay, on screen and in this browser
	await page.route("**/api/quan-tri/v1/event-instances/**", (route) => (route.request().method() === "PUT" ? route.abort() : route.continue()));
	await place.fill("Sân chùa");
	await bar(page).getByRole("button", { name: "Lưu nháp" }).click();
	await expect(bar(page)).toContainText("Không kết nối được máy chủ");
	await expect(place).toHaveValue("Sân chùa");
	await page.waitForTimeout(1300);
	await page.unroute("**/api/quan-tri/v1/event-instances/**");
	page.once("dialog", (dialog) => void dialog.accept()); // the browser's own "leave this page?"
	await page.reload();
	await expect(page.getByTestId("kt-copy")).toBeVisible({ timeout: 60_000 });
	await look(page, "06-lay-lai-phan-chua-luu");
	await page.getByRole("button", { name: "Lấy lại phần đó" }).click();
	await expect(page.getByLabel("Tên kỳ")).toBeFocused();
	await unfold(page, "Trước khóa tu");
	await expect(place).toHaveValue("Sân chùa");

	// another editor saved meanwhile, something else and the same thing
	type Detail = { version: number; doc: Record<string, unknown> };
	const now = unwrap<Detail>(await admin.call("GET", `event-instances/${holdingId}`));
	const other = await admin.call("PUT", `event-instances/${holdingId}`, { version: now.version, doc: { ...now.doc, location: "Nhà Tổ", seoTitle: "Vu Lan báo hiếu" } });
	expect(other.status, JSON.stringify(other.json)).toBe(200);
	await bar(page).getByRole("button", { name: "Lưu nháp" }).click();
	const conflict = page.getByTestId("kt-conflict");
	await expect(conflict).toContainText("Họ đã đổi: địa điểm, tiêu đề tìm kiếm.");
	await expect(conflict).toContainText("Cả hai cùng đổi: địa điểm.");
	await expect(conflict).toBeFocused();
	await expect(conflict).toBeInViewport({ ratio: 1 });
	await expect(place).toHaveValue("Sân chùa");
	await look(page, "07-hai-nguoi-cung-sua");
	await conflict.getByRole("button", { name: "Gộp với phần tôi vừa sửa" }).click();
	await expect(page.getByLabel("Tên kỳ")).toBeFocused();
	await saveDraft(page);
	expect(unwrap<Detail>(await admin.call("GET", `event-instances/${holdingId}`)).doc).toMatchObject({ location: "Sân chùa", seoTitle: "Vu Lan báo hiếu" });

	// a suggestion does not go over points that are there without being told to (the machine itself is not called here)
	await page.route("**/suggest-points", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data: { points: ["Gợi ý A", "Gợi ý B"] } }) }));
	await page.route("**/event-instances/*", async (route) => {
		if (route.request().method() !== "GET") return route.continue();
		const answer = await route.fetch();
		const json = (await answer.json()) as { data: Record<string, unknown> };
		await route.fulfill({ response: answer, json: { ...json, data: { ...json.data, aiAvailable: true } } });
	});
	await openHolding(page);
	await unfold(page, "Trong khóa tu");
	await unfold(page, "Bài 1");
	await page.getByRole("button", { name: "Gợi ý 5 ý từ bản chép lời" }).click();
	await expect(page.getByText("Các ô đang có chữ của bạn.")).toBeVisible();
	await expect(page.getByLabel("Ý 1", { exact: true })).toHaveValue("Hiếu là gốc của muôn hạnh lành.");
	await look(page, "08-goi-y-5-y");
	await page.getByRole("button", { name: "Giữ chữ của tôi" }).click();
	await page.getByLabel("Ý 5", { exact: true }).fill("");
	await page.getByRole("button", { name: "Gợi ý 5 ý từ bản chép lời" }).click();
	await page.getByRole("button", { name: "Chỉ điền ô còn trống" }).click();
	await expect(page.getByLabel("Ý 5", { exact: true })).toHaveValue("Gợi ý A");
	await expect(page.getByLabel("Ý 1", { exact: true })).toHaveValue("Hiếu là gốc của muôn hạnh lành.");
	await page.getByLabel("Ý 5", { exact: true }).fill("Mỗi ngày một việc nhỏ.");
	await admin.dispose();
});

test("preview link, publish once, publish again without doubles, share, take off the site", async ({ page, baseURL }) => {
	const admin = await open(page, baseURL!);
	await openHolding(page);
	const panel = page.getByRole("region", { name: "Duyệt và xuất bản" });

	await panel.getByRole("button", { name: "Tạo link xem thử" }).click();
	const link = panel.getByLabel("Link xem thử");
	await expect(link).toHaveValue(/^https:\/\/[^/]+\/khoa-tu\/xem-thu\?ma=[\w.-]+$/);
	const old = await link.inputValue();
	await panel.getByRole("button", { name: "Thu hồi link" }).click();
	await panel.getByRole("button", { name: "Thu hồi link cũ" }).click();
	await expect(panel).toContainText("Đã thu hồi link cũ.");
	expect(await link.inputValue()).not.toBe(old);

	// an unsaved word goes along: publishing saves first
	await unfold(page, "Trước khóa tu");
	await page.getByLabel("Địa điểm").fill("Chính điện");
	await panel.getByRole("button", { name: "Lưu nháp và xuất bản" }).click();
	await expect(panel).toContainText("Đã xuất bản.", { timeout: 60_000 });
	const results = panel.getByTestId("kt-targets");
	await expect(results.getByText("Vừa tạo")).toHaveCount(3);
	expect(made()).toEqual({ events: 1, posts: 2 });
	await look(page, "09-da-xuat-ban");

	await panel.getByRole("button", { name: "Xuất bản lại" }).click();
	await expect(results.getByText("Vừa tạo")).toHaveCount(0, { timeout: 60_000 });
	await expect(panel).toContainText("Đã xuất bản.");
	expect(made(), "a second press makes no more of them").toEqual({ events: 1, posts: 2 });

	const share = panel.getByRole("link", { name: "Chia sẻ Facebook" });
	await expect(share).toHaveAttribute("target", "_blank");
	await expect(share).toHaveAttribute("href", /^https:\/\/www\.facebook\.com\/sharer\/sharer\.php\?u=https%3A%2F%2Fwww\.tunglamhoaphuc\.com%2Fkhoa-tu%2F/);
	await expect(panel.getByLabel("Lời chia sẻ")).toHaveValue(/#VuLan #BaoHieu/);

	// the records are on their own screens
	await page.goto("/quan-tri/lich-tu-hoc");
	await page.getByLabel("Tháng", { exact: true }).fill("2026-08");
	await expect(page.getByText(HOLDING).first()).toBeVisible({ timeout: 60_000 });
	await page.goto("/quan-tri/bai-viet");
	await page.getByRole("searchbox").first().fill(mark);
	await expect(page.getByRole("link", { name: `Lễ Vu Lan viên mãn ${mark}`, exact: true })).toBeVisible({ timeout: 60_000 });
	await expect(page.getByRole("link", { name: `Hiếu hạnh ${mark}`, exact: true })).toBeVisible();

	await page.goto(`/quan-tri/khoa-tu/${seriesId}`);
	await expect(page.getByText("Đang hiện trên trang")).toBeVisible({ timeout: 60_000 });
	await page.getByRole("button", { name: "Tạo kỳ mới" }).click();
	await expect(page.getByLabel("Chép khung từ kỳ trước")).toHaveValue(holdingId);
	await page.getByRole("button", { name: "Thông tin dòng sự kiện" }).click();
	await look(page, "10-dong-co-ky");
	await page.getByLabel("Ngày bắt đầu").fill("2027-08-16");
	await page.getByRole("button", { name: "Tạo kỳ và soạn nội dung" }).click();
	await page.waitForURL(/\/quan-tri\/khoa-tu\/ky\/[\w-]+$/);
	await expect(page.getByRole("heading", { level: 1, name: `${SERIES} 2027` })).toBeVisible({ timeout: 60_000 });
	await unfold(page, "Trước khóa tu");
	await expect(page.getByLabel("Địa điểm")).toHaveValue("Chính điện");
	const copyId = page.url().split("/").pop()!;
	await page.getByRole("button", { name: "Xóa kỳ" }).click();
	await page.getByRole("button", { name: "Chuyển vào thùng rác" }).click();
	await page.waitForURL(new RegExp(`/quan-tri/khoa-tu/${seriesId}$`));
	expect((await admin.call("GET", `event-instances/${copyId}`)).status).toBe(404);
	await page.goto("/quan-tri/khoa-tu");
	await expect(page.getByRole("link", { name: SERIES })).toBeVisible({ timeout: 60_000 });
	await look(page, "11-danh-sach-dong");

	await openHolding(page);
	await panel.getByRole("button", { name: "Gỡ khỏi trang" }).click();
	await expect(panel).toContainText("Không có gì bị xóa.");
	await look(page, "12-xac-nhan-go");
	await panel.getByRole("button", { name: "Để nguyên trên trang" }).click();
	await panel.getByRole("button", { name: "Tạo link xem thử" }).click();
	await expect(link).toBeVisible();
	await panel.getByRole("button", { name: "Gỡ khỏi trang" }).click();
	await panel.getByRole("button", { name: "Gỡ khỏi trang ngay" }).click();
	await expect(panel).toContainText("Đã gỡ kỳ khỏi trang.", { timeout: 60_000 });
	await expect(panel.getByRole("link", { name: "Chia sẻ Facebook" })).toHaveCount(0);
	// the preview link that was on screen ended with it
	await expect(link).toHaveCount(0);
	await expect(panel).toContainText("cần xem thử thì tạo link mới");
	await expect(panel.getByRole("button", { name: "Tạo link xem thử" })).toBeVisible();
	const db = localDb();
	const states = db.prepare("SELECT status FROM post WHERE deleted_at IS NULL AND title LIKE ? UNION ALL SELECT status FROM calendar_event WHERE deleted_at IS NULL AND title LIKE ?").all(`%${mark}%`, `%${mark}%`) as { status: string }[];
	db.close();
	expect(states.map((row) => row.status)).toEqual(["hidden", "hidden", "hidden"]);
	await admin.dispose();
});

test("what was hidden or edited on another screen is said before publishing, and in the result", async ({ page, baseURL }) => {
	const admin = await open(page, baseURL!);
	const db = localDb();
	const idOf = (title: string) => (db.prepare("SELECT id FROM post WHERE title = ? AND deleted_at IS NULL").get(title) as { id: string }).id;
	const [talkId, newsId] = [idOf(`Hiếu hạnh ${mark}`), idOf(`Lễ Vu Lan viên mãn ${mark}`)];
	db.close();
	// taken off the site with the holding, then edited on its own screen
	const { version } = unwrap<{ version: number }>(await admin.call("GET", `posts/${talkId}`));
	const edited = await admin.call("PATCH", `posts/${talkId}`, { version, subtitle: "Sửa ở màn Bài viết" });
	expect(edited.status, JSON.stringify(edited.json)).toBe(200);
	await openHolding(page);
	const panel = page.getByRole("region", { name: "Duyệt và xuất bản" });
	const warnings = panel.getByTestId("kt-warnings");
	await expect(warnings.getByRole("listitem")).toHaveCount(1);
	await expect(warnings).toContainText("Xuất bản sẽ đưa cả phần sửa đó lên trang");
	await expect(warnings.getByRole("link", { name: `Hiếu hạnh ${mark}` })).toHaveAttribute("href", new RegExp(talkId));
	await panel.getByRole("button", { name: "Xuất bản", exact: true }).click();
	await expect(panel).toContainText("Đã xuất bản.", { timeout: 60_000 });
	await expect(panel.getByTestId("kt-targets")).toContainText("Phần sửa ở màn khác trong lúc ẩn đã lên trang.");
	await expect(warnings).toHaveCount(0);
	await expect(panel).toContainText("Ẩn một bài ở màn Bài viết không gỡ nội dung đó khỏi trang của kỳ.");

	// hidden by hand: publishing again says so first, and leaves it hidden
	expect((await admin.call("POST", `posts/${newsId}/hide`, {})).status).toBe(200);
	await openHolding(page);
	await expect(warnings).toContainText("không đổi trạng thái của mục này");
	await expect(warnings.getByRole("link", { name: `Lễ Vu Lan viên mãn ${mark}` })).toHaveAttribute("href", new RegExp(newsId));
	await panel.getByRole("button", { name: "Xuất bản lại" }).click();
	await expect(panel).toContainText("Đã xuất bản.", { timeout: 60_000 });
	await expect(panel.getByTestId("kt-targets")).toContainText("Đang ẩn hoặc hẹn giờ ở màn khác, xuất bản kỳ không đổi trạng thái của mục này.");
	await look(page, "15-canh-bao-truoc-khi-xuat-ban");
	const after = localDb();
	expect((after.prepare("SELECT status FROM post WHERE id = ?").get(newsId) as { status: string }).status).toBe("hidden");
	after.close();
	await panel.getByRole("button", { name: "Gỡ khỏi trang" }).click();
	await expect(panel).toContainText("Bài hẹn giờ vẫn tự lên trang đúng giờ");
	await panel.getByRole("button", { name: "Gỡ khỏi trang ngay" }).click();
	await expect(panel).toContainText("Đã gỡ kỳ khỏi trang.", { timeout: 60_000 });

	// a post of the holding that is timed to go up: the holding is not deleted, and the server's sentence, which names it, is shown
	const timed = (status: string, at: string | null) => {
		const local = localDb();
		local.prepare("UPDATE post SET status = ?, publish_at = ? WHERE id = ?").run(status, at, newsId);
		local.close();
	};
	timed("scheduled", new Date(Date.now() + 86_400_000).toISOString());
	await page.reload();
	await page.getByRole("button", { name: "Xóa kỳ" }).click({ timeout: 60_000 });
	const refused = page.waitForResponse((response) => response.request().method() === "DELETE");
	await page.getByRole("button", { name: "Chuyển vào thùng rác" }).click();
	const answer = await refused;
	expect(answer.status()).toBe(409);
	const { error } = (await answer.json()) as { error: { code: string; message: string } };
	expect(error.code).toBe("still_live");
	expect(error.message).toContain(`Lễ Vu Lan viên mãn ${mark}`);
	await expect(panel).toContainText(error.message);
	timed("hidden", null);
	await admin.dispose();
});

test("works from the keyboard, and an Author only looks", async ({ page, baseURL, browser }) => {
	const admin = await open(page, baseURL!);
	// a post that was there before the holding, published in the local database
	const old = `Bài có từ trước ${mark}`;
	const created = await admin.call("POST", "posts", { title: old, section: "dong-chay-hoang-phap", summary: "Tóm tắt", contentHtml: "<p>Nội dung</p>" });
	expect(created.status, JSON.stringify(created.json)).toBe(200);
	const db = localDb();
	db.prepare("UPDATE post SET status = 'published', published_date = '2026-08-20' WHERE id = ?").run(unwrap<{ id: string }>(created).id);
	db.close();
	await openHolding(page);
	const block = stage(page, "Mục có sẵn");
	await block.focus();
	await page.keyboard.press("Enter");
	await expect(block).toHaveAttribute("aria-expanded", "true");
	await page.keyboard.press("Tab");
	await expect(page.getByRole("button", { name: "Tìm mục để gắn" })).toBeFocused();
	await page.keyboard.press("Enter");
	await page.getByLabel("Loại mục").selectOption("post");
	await page.getByLabel("Tìm theo tên").fill(old);
	await page.getByRole("button", { name: `Gắn ${old}` }).click();
	await expect(page.getByRole("button", { name: `Gỡ ${old} khỏi kỳ` })).toBeVisible();
	await look(page, "13-gan-muc-co-san");
	await page.getByLabel("Tên kỳ").fill(`${HOLDING} sửa`);
	await page.keyboard.press("Control+s");
	await expect(bar(page)).toContainText("Đã lưu nháp", { timeout: 30_000 });
	const panel = page.getByRole("region", { name: "Duyệt và xuất bản" });
	// taken back to draft meanwhile: refused, and the reason stands at the item, its folded block opened
	const oldStatus = (status: string) => {
		const local = localDb();
		local.prepare("UPDATE post SET status = ? WHERE title = ?").run(status, old);
		local.close();
	};
	oldStatus("draft");
	await page.reload();
	await panel.getByRole("button", { name: "Xuất bản", exact: true }).click({ timeout: 60_000 });
	await expect(page.getByRole("listitem").filter({ hasText: "Mục gắn sẵn này chưa hiện trên trang." }).filter({ has: page.getByRole("button", { name: /khỏi kỳ$/ }) })).toBeVisible({ timeout: 30_000 });
	await expect(block).toHaveAttribute("aria-expanded", "true");
	await look(page, "16-muc-gan-chua-xuat-ban");
	oldStatus("published");
	await panel.getByRole("button", { name: "Xuất bản", exact: true }).click();
	await expect(panel).toContainText("Đã xuất bản.", { timeout: 60_000 });
	await expect(panel.getByTestId("kt-targets")).toContainText(old);
	await panel.getByRole("button", { name: "Gỡ khỏi trang" }).click();
	await panel.getByRole("button", { name: "Gỡ khỏi trang ngay" }).click();
	await expect(panel).toContainText("Đã gỡ kỳ khỏi trang.", { timeout: 60_000 });
	const after = localDb();
	const kept = after.prepare("SELECT status FROM post WHERE title = ?").get(old) as { status: string };
	after.close();
	expect(kept.status, "what was only attached is not hidden with the holding").toBe("published");

	// the occasion had a holding on the site: its address is fixed
	await page.goto(`/quan-tri/khoa-tu/${seriesId}`);
	await page.getByRole("button", { name: "Thông tin dòng sự kiện" }).click();
	const address = page.getByLabel("Đường dẫn của dòng");
	await expect(address).toBeDisabled();
	// a screen opened before that first publish still offers the field: the server's refusal stands at the field, with what was typed
	await page.route(`**/api/quan-tri/v1/event-series/${seriesId}`, async (route) => {
		if (route.request().method() !== "GET") return route.continue();
		const answer = await route.fetch();
		const json = (await answer.json()) as { data: Record<string, unknown> };
		await route.fulfill({ response: answer, json: { ...json, data: { ...json.data, slugLocked: false } } });
	});
	await page.reload();
	await page.getByRole("button", { name: "Thông tin dòng sự kiện" }).click();
	await address.fill(`doi-dia-chi-${mark}`);
	await page.getByRole("button", { name: "Lưu thông tin dòng" }).click();
	await expect(address).toHaveAttribute("aria-invalid", "true");
	await expect(address).toBeFocused();
	await expect(address).toHaveValue(`doi-dia-chi-${mark}`);
	await look(page, "14-dia-chi-dong-da-khoa");

	const author = await makeAccount(admin, baseURL!, "role-author", "kt-author");
	const context = await browser.newContext({ baseURL: baseURL! });
	const theirs = await context.newPage();
	await enter(theirs, author.email, author.password);
	await theirs.goto(`/quan-tri/khoa-tu/ky/${holdingId}`);
	await expect(theirs.getByText("Bạn chỉ xem được kỳ này.")).toBeVisible({ timeout: 60_000 });
	await expect(theirs.getByLabel("Tên kỳ")).toBeDisabled();
	await expect(theirs.getByRole("button", { name: "Lưu nháp" })).toHaveCount(0);
	await expect(theirs.getByRole("button", { name: "Xuất bản" })).toHaveCount(0);
	await expect(theirs.getByText("Việc cần làm tiếp")).toHaveCount(0);
	await unfold(theirs, "Trong khóa tu");
	await unfold(theirs, "Bài 1");
	await expect(theirs.getByLabel("Tên bài pháp thoại")).toBeDisabled();
	await context.close();
	await admin.dispose();
});

type Doc = Record<string, unknown>;
/** Another holding of the occasion, filled through the API. */
async function holdingWith(admin: AdminApi, title: string, doc: Doc): Promise<string> {
	// The occasion of the first test, or a new one when a test of these runs by itself.
	if (!seriesId) seriesId = unwrap<{ id: string }>(await admin.call("POST", "event-series", { title: SERIES })).id;
	const created = await admin.call("POST", `event-series/${seriesId}/instances`, { title, startDate: "2026-09-10", endDate: "2026-09-11" });
	expect(created.status, JSON.stringify(created.json)).toBe(200);
	const { id, version, doc: empty } = unwrap<{ id: string; version: number; doc: Doc }>(created);
	const saved = await admin.call("PUT", `event-instances/${id}`, { version, doc: { ...empty, ...doc } });
	expect(saved.status, JSON.stringify(saved.json)).toBe(200);
	return id;
}
async function fullDoc(admin: AdminApi): Promise<Doc> {
	const photos: string[] = [];
	for (let i = 1; i <= 4; i++) photos.push(await admin.upload(`kt-${mark}-${i}.png`));
	const talk = (key: string, title: string) => ({ key, title, speaker: SPEAKER, audioUrl: "", duration: "", points: ["Ý một"], transcript: "[00:01] Kính thưa đại chúng.", quotes: [{ text: "Trích một", time: "00:05" }, { text: "Trích hai", time: "" }], clips: [{ youtubeId: "abcdefghijk", title: "Clip một" }, { youtubeId: "abcdefghijl", title: "" }] });
	return {
		location: "Chính điện", description: "Kính mời đại chúng.", tags: ["Vu Lan", "Báo hiếu"],
		sessions: [{ label: "Khai khóa", date: "2026-09-10", start: "08:00", end: "10:00" }, { label: "Bế khóa", date: "2026-09-11", start: "08:00", end: "" }],
		talks: [talk("bai-aaaaaa", "Hiếu hạnh"), talk("bai-bbbbbb", "Báo ân")],
		gallery: photos.map((mediaId, i) => ({ mediaId, title: "", caption: i === 3 ? "Đại chúng tụng kinh" : "" })),
	};
}
async function openThat(page: Page, id: string, blocks = ["Trước khóa tu", "Trong khóa tu", "Sau khóa tu", "Mục có sẵn"]) {
	await page.goto(`/quan-tri/khoa-tu/ky/${id}`);
	await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 60_000 });
	for (const name of blocks) await unfold(page, name);
}
test("the focus is never dropped: after taking out, moving, asking and saving it stands at the next thing to use", async ({ page, baseURL }) => {
	const admin = await open(page, baseURL!);
	const id = await holdingWith(admin, `Đủ phần ${mark}`, await fullDoc(admin));
	await openThat(page, id);
	const button = (name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });
	/** The "Hoàn tác" of what was just taken out (each block has a line of its own). */
	const undo = page.locator(".tq-kt-undo button:focus");

	// sessions: what had words can be brought back, an empty row just goes
	await button("Bỏ buổi 2").click();
	await expect(page.getByText("Đã bỏ buổi 2 (Bế khóa).")).toBeVisible();
	await expect(undo).toHaveText("Hoàn tác");
	await page.keyboard.press("Enter");
	await expect(page.getByLabel("Tên buổi 2")).toHaveValue("Bế khóa");
	await expect(page.getByLabel("Tên buổi 2")).toBeFocused();
	await expect(undo).toHaveCount(0);
	await button("Thêm buổi").click();
	await button("Bỏ buổi 3").click();
	await expect(button("Bỏ buổi 2")).toBeFocused();
	await button("Bỏ buổi 2").click();
	await button("Bỏ buổi 1").click();
	await expect(undo).toHaveText("Hoàn tác");
	// the way from the overview leads to the button, not to a frame around it
	await page.getByRole("navigation", { name: "Các phần của kỳ" }).getByRole("button", { name: "Thêm buổi có giờ" }).click();
	await expect(button("Thêm buổi")).toBeFocused();
	await button("Thêm buổi").click();
	await button("Bỏ buổi 1").click();
	await expect(button("Thêm buổi")).toBeFocused();

	// inside a talk; every button says which talk it is of
	await unfold(page, "Bài 1: Hiếu hạnh");
	await unfold(page, "Bài 2: Báo ân");
	await button("Bỏ lời trích 2 của bài 1").click();
	await expect(undo).toHaveText("Hoàn tác");
	await page.keyboard.press("Enter");
	await expect(page.locator('[data-path="talks.0.quotes.1.text"]')).toBeFocused();
	await expect(page.locator('[data-path="talks.0.quotes.1.text"]')).toHaveValue("Trích hai");
	await button("Thêm lời trích của bài 1").click();
	await button("Bỏ lời trích 3 của bài 1").click();
	await expect(button("Bỏ lời trích 2 của bài 1")).toBeFocused();
	await button("Bỏ clip 1 của bài 1").click();
	await expect(undo).toHaveText("Hoàn tác");
	await page.keyboard.press("Enter");
	await expect(page.locator('[data-path="talks.0.clips.0.title"]')).toBeFocused();
	await expect(page.locator('[data-path="talks.0.clips.0.title"]')).toHaveValue("Clip một");
	await page.getByLabel("Dán đường dẫn YouTube").first().fill("https://youtu.be/abcdefghijm");
	await expect(page.getByRole("status").filter({ hasText: "Đã thêm clip 3." })).toBeVisible();
	await button("Đưa bài 1 xuống").click();
	await expect(button("Đưa bài 2 lên")).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(button("Đưa bài 1 xuống")).toBeFocused();
	await button("Bỏ bài này (bài 1)").click();
	await expect(button("Giữ lại bài 1")).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(button("Bỏ bài này (bài 1)")).toBeFocused();
	await page.keyboard.press("Enter");
	await page.keyboard.press("Enter");
	await expect(button("Bỏ bài này (bài 1)")).toBeFocused();
	await button("Bỏ bài này (bài 1)").click();
	await button("Bỏ bài 1").click();
	await expect(stage(page, "Bài 1: Báo ân")).toBeFocused();

	// tags and pictures
	await button("Bỏ thẻ Vu Lan").click();
	await expect(page.getByLabel("Thêm thẻ")).toBeFocused();
	await expect(page.getByRole("status").filter({ hasText: "Đã bỏ thẻ Vu Lan." })).toBeVisible();
	await page.getByLabel("Thêm thẻ").fill("Tụng kinh");
	await button("Thêm").click();
	await expect(page.getByLabel("Thêm thẻ")).toBeFocused();
	await expect(page.getByRole("status").filter({ hasText: "Đã thêm thẻ Tụng kinh." })).toBeVisible();
	const album = page.getByRole("list", { name: "Ảnh trong album" });
	const photo = (n: number) => album.getByRole("button", { name: `Ảnh ${n}`, exact: true });
	await photo(3).click();
	await album.getByRole("button", { name: "Xuống sau" }).click();
	await expect(album.getByRole("button", { name: "Lên trước" })).toBeFocused();
	await album.getByRole("button", { name: "Đặt làm ảnh bìa" }).click();
	await expect(album.getByRole("button", { name: "Đang là ảnh bìa" })).toBeDisabled();
	await expect(album.getByRole("button", { name: "Lên trước" })).toBeFocused();
	await album.getByLabel(/^Vị trí/).fill("1");
	await page.keyboard.press("Enter");
	await expect(photo(1)).toHaveAttribute("aria-expanded", "true");
	await expect(album.getByLabel(/^Vị trí/)).toBeFocused();
	await expect(album.getByLabel(/^Vị trí/)).toHaveValue("1");
	await album.getByLabel(/^Vị trí/).fill("2");
	await page.keyboard.press("Tab");
	await expect(photo(2)).toHaveAttribute("aria-expanded", "true");
	await expect(album.getByLabel("Chú thích")).toBeFocused();
	await album.getByRole("button", { name: "Gỡ khỏi album" }).click();
	await expect(photo(2)).toBeFocused();
	await photo(3).click();
	await expect(album.getByLabel("Chú thích")).toHaveValue("Đại chúng tụng kinh");
	await album.getByRole("button", { name: "Gỡ khỏi album" }).click();
	await expect(undo).toHaveText("Hoàn tác");
	await page.keyboard.press("Enter");
	await expect(photo(3)).toBeFocused();

	// attached things, deleting, the cover, saving
	await button("Tìm mục để gắn").click();
	await expect(page.getByLabel("Tìm theo tên")).toBeFocused();
	await button("Đóng phần tìm").click();
	await expect(button("Tìm mục để gắn")).toBeFocused();
	await button("Xóa kỳ").click();
	await expect(button("Không xóa")).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(button("Xóa kỳ")).toBeFocused();
	await button("Gỡ ảnh").click();
	await expect(button("Chọn ảnh")).toBeFocused();
	await saveDraft(page);
	await expect(bar(page).getByRole("button", { name: "Lưu nháp" })).toBeFocused();
	await admin.dispose();
});

test("the save bar covers neither the button that puts pictures in nor what has the focus", async ({ page, baseURL }) => {
	const admin = await open(page, baseURL!);
	const id = await holdingWith(admin, `Đủ phần, thanh lưu ${mark}`, await fullDoc(admin));
	const pick = page.getByRole("button", { name: /^Chèn \d+ ảnh đã chọn$/ });
	/** Is the middle of the button the button itself, with the picker's own middle in the window? */
	const free = () =>
		pick.evaluate(async (node) => {
			const panel = node.closest("section")!.getBoundingClientRect();
			window.scrollBy({ top: panel.top + panel.height / 2 - window.innerHeight / 2, behavior: "instant" });
			await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
			const box = node.getBoundingClientRect();
			return document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2) === node;
		});
	for (const width of [320, 390, 1440]) {
		await page.setViewportSize({ width, height: width === 1440 ? 900 : 700 });
		await openThat(page, id, ["Sau khóa tu"]);
		await page.getByRole("button", { name: "Chọn nhiều ảnh từ kho Media" }).click();
		await page.getByRole("checkbox", { name: /^Chọn ảnh/ }).first().check();
		expect(await sideways(page), `the library open at ${width}`).toEqual([]);
		expect(await free(), `${width}, before saving`).toBe(true);
		await page.getByLabel("Tên bài tin").fill(`Tin ${width} ${mark}`);
		await saveDraft(page);
		expect(await free(), `${width}, with the bar's message`).toBe(true);
	}

	// Tab from the top to the bar: nothing that takes the focus lies wholly behind it
	for (const [width, height] of [[1440, 900], [390, 844]] as const) {
		await page.setViewportSize({ width, height });
		await openThat(page, id);
		await unfold(page, "Bài 1: Hiếu hạnh");
		await page.locator(".tq-kt .tq-back").focus();
		const hidden: string[] = [];
		let stops = 0;
		for (; stops < 300; stops++) {
			await page.keyboard.press("Tab");
			const seen = await page.evaluate(async () => {
				for (let same = 0, last = -1, i = 0; same < 3 && i < 90; i++) {
					await new Promise((done) => requestAnimationFrame(done));
					same = window.scrollY === last ? same + 1 : 0;
					last = window.scrollY;
				}
				const node = document.activeElement!;
				const foot = document.querySelector(".tq-kt-bar")!;
				if (foot.contains(node) || !node.closest(".tq-kt")) return "end";
				const box = node.getBoundingClientRect();
				return box.top >= foot.getBoundingClientRect().top - 1 || box.bottom <= 1 ? `${node.tagName} ${(node.getAttribute("aria-label") ?? node.textContent ?? "").slice(0, 40)}` : "";
			});
			if (seen === "end") break;
			if (seen) hidden.push(seen);
		}
		expect(stops, "the walk went through the screen").toBeGreaterThan(40);
		expect(hidden, `behind the bar at ${width}`).toEqual([]);
	}

	// several errors on a phone: one line and the way to the next in the bar, the list in the page
	await page.getByLabel("Thời lượng").first().fill("45");
	await page.getByLabel("Địa chỉ tệp âm thanh").first().fill("bai.mp3");
	await page.getByLabel("Tên kỳ").fill("");
	await bar(page).getByRole("button", { name: "Lưu nháp" }).click();
	await expect(page.getByLabel("Tên kỳ")).toBeFocused();
	await expect(bar(page).getByText("Có 3 chỗ cần sửa.")).toBeVisible();
	await expect(bar(page).getByRole("listitem").first()).toBeHidden();
	await expect(page.getByRole("region", { name: "Các chỗ cần sửa" }).getByRole("button")).toHaveCount(3);
	expect((await bar(page).boundingBox())!.height, "the bar leaves the page its room").toBeLessThan(844 / 3);
	const next = bar(page).getByRole("button", { name: "Tới chỗ kế tiếp" });
	await next.click();
	await expect(page.getByLabel("Địa chỉ tệp âm thanh").first()).toBeFocused();
	await next.click();
	await expect(page.getByLabel("Thời lượng").first()).toBeFocused();
	await next.click();
	await expect(page.getByLabel("Tên kỳ")).toBeFocused();
	await page.setViewportSize(DESK);
	await expect(next).toBeHidden();
	await expect(bar(page).getByRole("listitem")).toHaveCount(3);
	await expect(bar(page)).toContainText("Trong khóa tu, bài 1: Ghi thời lượng theo phút và giây");

	// "Bỏ thay đổi" drops the copy in the browser as well: it is not offered back
	await page.waitForTimeout(1300);
	await page.getByRole("link", { name: "Dòng sự kiện và khóa tu" }).first().click();
	await page.getByRole("button", { name: "Bỏ thay đổi" }).click();
	await page.waitForURL(/\/quan-tri\/khoa-tu$/);
	await expect(page).toHaveTitle(/^Dòng sự kiện và khóa tu – Quản trị/);
	await openThat(page, id, []);
	await expect(page.getByTestId("kt-copy")).toHaveCount(0);
	await expect(page.getByLabel("Tên kỳ")).toHaveValue(`Đủ phần, thanh lưu ${mark}`);
	await admin.dispose();
});

test("an empty holding is asked about before it goes up, and on a phone the outcome is in sight", async ({ page, baseURL, context }) => {
	await context.grantPermissions(["clipboard-read", "clipboard-write"]);
	const admin = await open(page, baseURL!);
	const id = await holdingWith(admin, `Kỳ trống ${mark}`, {});
	await page.setViewportSize(PHONE);
	await openThat(page, id, []);
	const panel = page.getByRole("region", { name: "Duyệt và xuất bản" });
	const publish = panel.getByRole("button", { name: "Xuất bản", exact: true });
	await expect(panel).toContainText("Một sự kiện chỉ có ngày. Còn thiếu: địa điểm, thông báo, giờ.");
	await publish.click();
	await expect(panel).toContainText("Kỳ này còn thiếu: địa điểm, thông báo, giờ.");
	await expect(panel.getByRole("button", { name: "Nhập tiếp" })).toBeFocused();
	await look(page, "17-hoi-truoc-khi-xuat-ban-ky-trong");
	await page.setViewportSize(PHONE);
	await panel.getByRole("button", { name: "Nhập tiếp" }).click();
	await expect(page.getByLabel("Địa điểm")).toBeFocused();
	const status = async () => unwrap<{ status: string }>(await admin.call("GET", `event-instances/${id}`)).status;
	expect(await status(), "asking publishes nothing").toBe("draft");

	// the preview link: said, and its button at hand; copying twice is said twice
	await panel.getByRole("button", { name: "Tạo link xem thử" }).click();
	await expect(panel.getByRole("button", { name: "Chép link" })).toBeFocused();
	await expect(panel.getByRole("status").filter({ hasText: "Đã tạo link xem thử." })).toBeVisible();
	const said = panel.getByRole("status").filter({ hasText: "Đã chép." }).locator("span");
	await panel.getByRole("button", { name: "Chép link" }).click();
	await said.evaluate((node) => node.setAttribute("data-seen", ""));
	await panel.getByRole("button", { name: "Chép link" }).click();
	await expect(said).not.toHaveAttribute("data-seen");
	await panel.getByRole("button", { name: "Thu hồi link" }).click();
	await expect(panel.getByRole("button", { name: "Giữ link" })).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(panel.getByRole("button", { name: "Thu hồi link" })).toBeFocused();

	// it can still go up as it is
	const outcome = panel.locator(".tq-kt-result");
	await publish.click();
	await panel.getByRole("button", { name: "Vẫn xuất bản" }).click();
	await expect(outcome).toContainText("Đã xuất bản.", { timeout: 60_000 });
	await expect(outcome).toBeFocused();
	await expect(outcome).toBeInViewport({ ratio: 1 });
	expect(await status()).toBe("published");
	await panel.getByRole("button", { name: "Gỡ khỏi trang" }).click();
	await expect(panel.getByRole("button", { name: "Để nguyên trên trang" })).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(panel.getByRole("button", { name: "Gỡ khỏi trang", exact: true })).toBeFocused();
	await panel.getByRole("button", { name: "Gỡ khỏi trang" }).click();
	await panel.getByRole("button", { name: "Gỡ khỏi trang ngay" }).click();
	await expect(outcome).toContainText("Đã gỡ kỳ khỏi trang.", { timeout: 60_000 });
	await expect(outcome).toBeFocused();
	await expect(outcome).toBeInViewport({ ratio: 1 });

	// the holding is over by the calendar of its data or not: the overview's way to a talk ends in the name of the one that is ready
	await page.getByRole("navigation", { name: "Các phần của kỳ" }).getByRole("button", { name: "Nhập tên bài pháp thoại" }).last().click();
	await expect(page.getByLabel("Tên bài pháp thoại")).toBeFocused();
	await expect(page.getByLabel("Tên bài pháp thoại")).toBeInViewport();
	await admin.dispose();
});

test("the whole talk on YouTube and its subtitles: a wrong address is neither saved nor lost, a file is made only of marks that can be right", async ({ page, baseURL, browser }) => {
	const admin = await open(page, baseURL!);
	const id = await holdingWith(admin, `Video dài ${mark}`, await fullDoc(admin));
	const talks = async () => unwrap<{ doc: { talks: { videoId: string }[] } }>(await admin.call("GET", `event-instances/${id}`)).doc.talks;
	await openThat(page, id, ["Trong khóa tu", "Bài 1: Hiếu hạnh", "Bài 2: Báo ân"]);
	const button = (name: string) => page.getByRole("button", { name, exact: true });
	const box = page.getByRole("textbox", { name: "Video cả bài trên YouTube của bài 2" });
	const problem = page.locator('[data-path="talks.1.videoId"] .tq-field-error');

	// not an address: said when the box is left, refused by the save, there again after a reload
	await box.fill("https://youtu.be/abc");
	await box.press("Tab");
	await expect(problem).toContainText("Chưa nhận ra đường dẫn YouTube.");
	await expect(box).toHaveAttribute("aria-invalid", "true");
	await bar(page).getByRole("button", { name: "Lưu nháp" }).click();
	await expect(bar(page)).toContainText("Có 1 chỗ cần sửa");
	await expect(box).toBeFocused();
	await expect(box).toHaveValue("https://youtu.be/abc");
	await look(page, "18-video-sai-duong-dan");
	await page.waitForTimeout(1300);
	page.once("dialog", (dialog) => void dialog.accept());
	await page.reload();
	await page.getByRole("button", { name: "Lấy lại phần đó" }).click({ timeout: 60_000 });
	for (const name of ["Trong khóa tu", "Bài 2: Báo ân"]) await unfold(page, name);
	await expect(box).toHaveValue("https://youtu.be/abc");
	await expect(problem).toBeVisible();
	expect((await talks())[1].videoId).toBe("");

	// an address: the way to the video, taken out and brought back without losing the focus, then saved as its code
	await box.pressSequentially("https://www.youtube.com/live/abcdefghijk?si=x");
	await expect(box, "a whole address does not take the box away while it is typed").toBeFocused();
	await box.press("Enter");
	const video = page.getByRole("link", { name: "Mở video của bài 2 ở thẻ mới" });
	await expect(video).toBeFocused();
	await expect(video).toHaveAttribute("href", "https://www.youtube.com/watch?v=abcdefghijk");
	await button("Bỏ video của bài 2").click();
	await expect(page.locator(".tq-kt-undo button:focus")).toHaveText("Hoàn tác");
	await expect(box).toHaveValue("");
	await page.keyboard.press("Enter");
	await expect(video).toBeFocused();
	await saveDraft(page);
	expect((await talks()).map((talk) => talk.videoId)).toEqual(["", "abcdefghijk"]);

	// the subtitles
	const words = page.getByLabel("Bản chép lời", { exact: true }).nth(1);
	const subtitles = button("Tải phụ đề .srt của bài 2");
	const file = async (from: Page) => {
		const [download] = await Promise.all([from.waitForEvent("download"), from.getByRole("button", { name: "Tải phụ đề .srt của bài 2", exact: true }).click()]);
		return { name: download.suggestedFilename(), text: readFileSync((await download.path())!, "utf8") };
	};
	const talk = page.locator("fieldset").filter({ has: page.getByText("Bài pháp thoại 2", { exact: true }) }).last();
	await words.fill("[00:10] Một.\n[00:05] Hai.");
	await subtitles.click();
	await expect(talk.getByRole("alert")).toContainText("Mốc [00:05] sớm hơn mốc [00:10]");
	await words.fill("Chưa có mốc.");
	await expect(talk.getByRole("alert")).toHaveCount(0);
	await subtitles.click();
	await expect(talk.getByRole("alert")).toContainText("chưa có mốc giờ");
	await words.fill("[00:01] Kính thưa đại chúng.\n[00:05] Hiếu là gốc của muôn hạnh lành.");
	await page.getByLabel("Thời lượng").nth(1).fill("00:12");
	const expected = { name: "bao-an.srt", text: "1\r\n00:00:01,000 --> 00:00:05,000\r\nKính thưa đại chúng.\r\n\r\n2\r\n00:00:05,000 --> 00:00:12,000\r\nHiếu là gốc của muôn hạnh lành.\r\n" };
	expect(await file(page)).toEqual(expected);
	await expect(talk.getByRole("status").filter({ hasText: "Đã tạo tệp bao-an.srt với 2 câu phụ đề." })).toBeVisible();
	await expect(subtitles).toBeFocused();
	await look(page, "19-video-va-phu-de");
	await saveDraft(page);

	// someone who may only look takes the file as well
	const author = await makeAccount(admin, baseURL!, "role-author", "kt-srt");
	const context = await browser.newContext({ baseURL: baseURL! });
	const theirs = await context.newPage();
	await enter(theirs, author.email, author.password);
	await openThat(theirs, id, ["Trong khóa tu", "Bài 2: Báo ân"]);
	expect(await file(theirs)).toEqual(expected);
	await expect(theirs.getByRole("button", { name: "Bỏ video của bài 2" })).toBeDisabled();
	await context.close();
	await admin.dispose();
});
