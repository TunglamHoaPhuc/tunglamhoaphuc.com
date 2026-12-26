// Trang Kho Ảnh Tư Liệu: khoAnhSettings.ts là bản CHÉP của admin (giống từng byte, cùng đáp án), và lớp đọc của V3 biến cấu hình đã xuất bản
// thành đầu trang và mốc. Phần so với admin cần TLHP_WWW_SRC (thư mục `src` của admin); không đặt thì bỏ qua. Phần V3 luôn chạy.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SetListPage } from "@/features/kho-anh/SetPages";
import { collectionJsonLd, KHO_ANH_TEXT, KHO_ANH_TITLE, type KhoAnhBo } from "@/lib/kho-anh";
import { readKhoAnhConfig } from "@/lib/kho-anh-config";
import { MEDIA_BASE, mediaUrl } from "@/lib/tlhp-content/media";
import * as v3 from "@/lib/tlhp-site/khoAnhSettings";
import { createFakeD1 } from "../helpers/d1";

const WWW = process.env.TLHP_WWW_SRC;
const SKIP_WWW: string | false = WWW && existsSync(path.join(WWW, "libs/khoAnhSettings.ts")) ? false : "TLHP_WWW_SRC chưa đặt hoặc admin chưa có khoAnhSettings.ts: bỏ qua so khớp";
const same = (what: string, a: unknown, b: unknown) => assert.equal(JSON.stringify(a), JSON.stringify(b), what);
const load = async <T>(rel: string) => (await import(pathToFileURL(path.join(WWW as string, rel)).href)) as T;

const HEADER = [null, undefined, 0, "x", [], {}, { title: "" }, { title: "Tựa", text: "Chữ", imageMediaId: "m1", imagePosition: "center 20%" }, { title: "x".repeat(500), imageMediaId: 5 }, { title: "A", text: 7, imagePosition: "" }, { imageMediaId: "  " }];
const row = (year: unknown, over: Record<string, unknown> = {}) => ({ year, label: "N", text: "M", imageMediaId: null, enabled: true, ...over });
const MOC = [null, "x", {}, [], [row(2020), row(2019, { enabled: false })], [row(2020, { label: "một" }), row(2020, { label: "hai" })], [row("2020"), row(1800), row(2101), row(2020.5), null, 3], [row(2021, { label: "x".repeat(200), text: 5, imageMediaId: {} })], Array.from({ length: 100 }, (_, i) => row(1950 + i))];

test("khoAnhSettings.ts của V3 giống từng byte bản của admin", { skip: SKIP_WWW }, () => {
	assert.ok(readFileSync(path.resolve("src/lib/tlhp-site/khoAnhSettings.ts")).equals(readFileSync(path.join(WWW as string, "libs/khoAnhSettings.ts"))), "lệch khỏi src/libs/khoAnhSettings.ts của admin: chép lại tệp của admin");
});

test("hành vi: bộ đọc page.kho-anh.* của V3 và của admin cùng đáp án", { skip: SKIP_WWW }, async () => {
	const www = await load<typeof v3>("libs/khoAnhSettings.ts");
	HEADER.forEach((input, i) => same(`readKhoAnhHeader #${i}`, v3.readKhoAnhHeader(input), www.readKhoAnhHeader(input)));
	MOC.forEach((input, i) => same(`readKhoAnhMoc #${i}`, v3.readKhoAnhMoc(input), www.readKhoAnhMoc(input)));
	MOC.forEach((input, i) => same(`readKhoAnhMocTheoNam #${i}`, v3.readKhoAnhMocTheoNam(input), www.readKhoAnhMocTheoNam(input)));
	same("KHO_ANH_DEFAULTS", v3.KHO_ANH_DEFAULTS, www.KHO_ANH_DEFAULTS);
	same("KHO_ANH_KEYS", v3.KHO_ANH_KEYS, www.KHO_ANH_KEYS);
});

const PICTURES: [string, string | null, string | null][] = [
	["r2", "anh/dau.webp", "https://example.org/khac.jpg"],
	["wp", null, "https://admin.tunglamhoaphuc.com/wp-content/uploads/2020/01/a.jpg"],
	["ngoai", null, "https://example.org/b.jpg"],
	["trong", null, null],
];

test("địa chỉ ảnh của lớp đọc giống mediaPath của admin", { skip: SKIP_WWW }, async () => {
	// admin/media/service.ts không nạp được ở đây (cú pháp TypeScript mà Node không lược được): ghim nguyên dòng mediaPath, tính bằng media.ts của admin.
	const line = "export const mediaPath = (r2Key: string | null, url: string | null): string => (r2Key ? `${MEDIA_BASE}/${r2Key}` : (mediaUrl(url) ?? url ?? \"\"));";
	assert.ok(readFileSync(path.join(WWW as string, "admin/media/service.ts"), "utf8").includes(line), "mediaPath của admin đã đổi: sửa lib/kho-anh-config.ts theo");
	const admin = await load<{ MEDIA_BASE: string; mediaUrl: typeof mediaUrl }>("libs/content/media.ts");
	const mediaPath = (key: string | null, url: string | null) => (key ? `${admin.MEDIA_BASE}/${key}` : (admin.mediaUrl(url) ?? url ?? ""));
	const db = createFakeD1();
	for (const [id, r2_key, url] of PICTURES) db.insert("media", { id, r2_key, url });
	db.insert("setting", { key: v3.KHO_ANH_KEYS.moc, value: JSON.stringify(PICTURES.map(([id], i) => row(2000 + i, { imageMediaId: id }))) });
	const config = await readKhoAnhConfig(db);
	PICTURES.forEach(([id, key, url], i) => assert.equal(config.years?.[String(2000 + i)]?.image ?? "", mediaPath(key, url), id));
});

test("mặc định của cấu hình trùng chữ trong mã của trang", () => {
	assert.equal(v3.KHO_ANH_DEFAULTS.header.title, KHO_ANH_TITLE);
	assert.equal(v3.KHO_ANH_DEFAULTS.header.text, KHO_ANH_TEXT);
});

const DEFAULT_CONFIG = { title: KHO_ANH_TITLE, text: KHO_ANH_TEXT, image: null, imagePosition: "center 50%", years: {} };
const quiet = async <T>(work: () => Promise<T>): Promise<T> => {
	const log = console.error;
	console.error = () => {};
	try {
		return await work();
	} finally {
		console.error = log;
	}
};

test("lớp đọc: không có D1, chưa lưu gì, JSON hỏng hay truy vấn lỗi đều về mặc định", async () => {
	same("không D1", await readKhoAnhConfig(null), DEFAULT_CONFIG);
	const db = createFakeD1();
	same("chưa có dòng", await readKhoAnhConfig(db), DEFAULT_CONFIG);
	db.insert("setting", { key: v3.KHO_ANH_KEYS.header, value: "{hỏng" });
	db.insert("setting", { key: v3.KHO_ANH_KEYS.moc, value: "không phải JSON" });
	same("JSON hỏng", await readKhoAnhConfig(db), DEFAULT_CONFIG);
	const broken = { prepare: () => { throw new Error("no such table: setting"); } };
	same("truy vấn lỗi", await quiet(() => readKhoAnhConfig(broken)), DEFAULT_CONFIG);
});

test("lớp đọc: lỗi đọc bảng media thì giữ chữ, bỏ ảnh", async () => {
	const db = createFakeD1();
	db.insert("setting", { key: v3.KHO_ANH_KEYS.header, value: JSON.stringify({ title: "Tựa", text: "Chữ", imageMediaId: "m1", imagePosition: "top" }) });
	db.exec("drop table media");
	same("", await quiet(() => readKhoAnhConfig(db)), { title: "Tựa", text: "Chữ", image: null, imagePosition: "top", years: {} });
});

test("lớp đọc: chỉ khóa đã xuất bản; mốc tắt bị bỏ; ảnh đã xóa hay không còn thì không có ảnh", async () => {
	const db = createFakeD1();
	db.insert("media", { id: "dau", r2_key: "anh/dau.webp" });
	db.insert("media", { id: "cu", url: "https://admin.tunglamhoaphuc.com/wp-content/uploads/a.jpg" });
	db.insert("media", { id: "xoa", r2_key: "anh/xoa.webp", deleted_at: "2026-01-01" });
	db.insert("setting", { key: v3.KHO_ANH_KEYS.header, value: JSON.stringify({ title: "Đang chạy", text: "Lời", imageMediaId: "dau", imagePosition: "center 20%" }) });
	db.insert("setting", { key: `${v3.KHO_ANH_KEYS.header}.draft`, value: JSON.stringify({ title: "Nháp" }) });
	db.insert("setting", { key: v3.KHO_ANH_KEYS.moc, value: JSON.stringify([row(2019, { imageMediaId: "cu" }), row(2020, { imageMediaId: "xoa" }), row(2021, { enabled: false, imageMediaId: "dau" }), row(2022, { imageMediaId: "không-có" })]) });
	db.insert("setting", { key: `${v3.KHO_ANH_KEYS.moc}.draft`, value: JSON.stringify([row(2023)]) });
	const config = await readKhoAnhConfig(db);
	assert.equal(config.title, "Đang chạy");
	assert.equal(config.image, `${MEDIA_BASE}/anh/dau.webp`);
	assert.equal(config.imagePosition, "center 20%");
	assert.deepEqual(Object.keys(config.years ?? {}), ["2019", "2020", "2022"]);
	assert.equal(config.years?.["2019"].image, mediaUrl("https://admin.tunglamhoaphuc.com/wp-content/uploads/a.jpg"));
	assert.equal(config.years?.["2020"].image, undefined);
	assert.equal(config.years?.["2022"].image, undefined);
});

test("trang: mốc tắt thì năm vẫn hiện nhưng không nhãn; mốc của năm không có ảnh bị bỏ; vị trí ảnh và JSON-LD theo cấu hình", async () => {
	const db = createFakeD1();
	db.insert("media", { id: "dau", r2_key: "anh/dau.webp" });
	db.insert("setting", { key: v3.KHO_ANH_KEYS.header, value: JSON.stringify({ title: "Tựa mới", text: "Lời mới", imageMediaId: "dau", imagePosition: "center 20%" }) });
	db.insert("setting", { key: v3.KHO_ANH_KEYS.moc, value: JSON.stringify([row(2019, { label: "Nhãn bật" }), row(2024, { label: "Nhãn tắt", enabled: false }), row(1999, { label: "Năm trống" })]) });
	const moc = (date: string) => ({ slug: date, title: date, date, summary: "", cover: `/anh-goc/kho/${date}.webp`, count: 1 });
	const sets: KhoAnhBo[] = [{ slug: "a", title: "Bộ a", path: "/kho-anh/a", cover: null, count: 2, moc: [moc("2019-01-01"), moc("2024-01-01")] }];
	const html = renderToStaticMarkup(createElement(SetListPage, { sets, config: await readKhoAnhConfig(db) }));
	for (const part of ["Tựa mới", "Lời mới", "--ka-pos:center 20%", "Nhãn bật", "?nam=2024"]) assert.ok(html.includes(part), part);
	assert.ok(!html.includes("Nhãn tắt") && !html.includes("Năm trống") && !html.includes("?nam=1999"));
	const data = collectionJsonLd(sets, "https://www.example.test", { title: "Tựa mới", description: "Lời mới" });
	assert.deepEqual([data.name, data.description, data.url], ["Tựa mới", "Lời mới", "https://www.example.test/kho-anh"]);
});
