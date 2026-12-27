// Khung kể chuyện (RV-10.3, RV-10.4, RV-32.4): ghép ảnh với mốc, điều kiện bật, ảnh tải trước và đường lui về bố cục cũ.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as nodeModule from "node:module";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TIEN_TRINH_BAO_TANG } from "@/data/tien-trinh-bao-tang";
import { khungCanTai, type KhungKeChuyen } from "@/lib/ke-chuyen/khung";
import { anhTrongBai, boAnhDaDung, docKichThuoc, ghepLichSu, khungLichSu, LICH_SU_SLUG } from "@/lib/ke-chuyen/lich-su";
import { dungTienTrinh, type ChangTienTrinh } from "@/lib/ke-chuyen/tien-trinh";
import type { D1Like } from "@/lib/tlhp-content/sources/d1";

// Thành phần nhập tệp CSS của nó; bộ móc chung của kiểm thử không đọc CSS.
// (registerHooks có từ Node 22.15, @types/node của dự án chưa khai báo.)
type Load = (url: string, context: object, next: (url: string, context: object) => unknown) => unknown;
(nodeModule as unknown as { registerHooks: (hooks: { load: Load }) => void }).registerHooks({ load: (url, context, next) => (url.endsWith(".css") ? { format: "module", shortCircuit: true, source: "" } : next(url, context)) });

const NHAN = ["Mở đầu", "14 – 43", "1442 – 1497", "Năm 2008", "Năm 2015", "Năm 2019", "Lời kết"];
const anhSo = (i: number) => `/anh-goc/s2-cnv03/cms/mau-${i + 1}.webp`;
const moc = (nhan: string, i: number) => ({ year: nhan, title: `Chữ mẫu ${i + 1}`, description: `Chữ mẫu đoạn một.\nChữ mẫu đoạn hai.` });
const figure = (nhan: string, i: number) => `<figure><img src="${anhSo(i)}" alt="" loading="lazy" /><figcaption>${nhan}: ảnh mẫu ${i + 1}</figcaption></figure>`;
const topic = (over: object = {}) => ({ slug: LICH_SU_SLUG, milestones: NHAN.map(moc), galleryImages: [] as { url: string; caption: string; position: string }[], mainContentHtml: `<p>Bài.</p>${NHAN.map(figure).join("")}`, ...over });
const khongD1 = async () => null;

test("ảnh trong thân bài kèm chú thích ghép đúng mốc theo nhãn", () => {
	const khung = ghepLichSu(topic());
	assert.equal(khung?.length, 7);
	assert.deepEqual(khung!.map((k) => k.nhan), NHAN);
	assert.deepEqual(khung!.map((k) => k.anh.src), NHAN.map((_, i) => anhSo(i)));
	assert.equal(khung![3].anh.alt, "ảnh mẫu 4");
	assert.deepEqual(khung![0].doan, ["Chữ mẫu đoạn một.", "Chữ mẫu đoạn hai."]);
	assert.equal(new Set(khung!.map((k) => k.id)).size, 7);
});

test("ảnh trong album của chủ đề cũng ghép được, không phân biệt hoa thường, kiểu gạch nối và khoảng trắng", () => {
	const khung = ghepLichSu(topic({ mainContentHtml: "", galleryImages: NHAN.map((n, i) => ({ url: anhSo(i), caption: `${n.toUpperCase().replace(" – ", "-")} - Chú thích`, position: "" })) }));
	assert.equal(khung?.length, 7);
	assert.equal(khung![1].anh.alt, "Chú thích");
});

test("chú thích phải bắt đầu bằng đúng nhãn, không khớp nửa chừng một con số hay một khoảng năm", () => {
	const voi = (chuThich: string) => ghepLichSu(topic({ mainContentHtml: NHAN.map((n, i) => (i === 3 ? `<figure><img src="${anhSo(3)}" /><figcaption>${chuThich}</figcaption></figure>` : figure(n, i))).join("") }));
	assert.ok(voi("Năm 2008"));
	assert.ok(voi("năm 2008, lễ khởi công"));
	for (const sai of ["Năm 20081", "Năm 2008 – 2010: trùng tu", "Lễ khởi công năm 2008", ""]) assert.equal(voi(sai), null, sai);
});

test("thiếu một điều kiện thì về bố cục cũ", () => {
	const du = topic();
	assert.equal(ghepLichSu(topic({ milestones: du.milestones.slice(0, 6) })), null, "6 mốc");
	assert.equal(ghepLichSu(topic({ milestones: [...du.milestones, moc("Năm 2026", 7)] })), null, "8 mốc");
	assert.equal(ghepLichSu(topic({ milestones: du.milestones.map((m, i) => (i === 2 ? { ...m, description: " " } : m)) })), null, "một mốc không có chữ");
	assert.equal(ghepLichSu(topic({ milestones: du.milestones.map((m, i) => (i === 2 ? { ...m, year: "" } : m)) })), null, "một mốc không có nhãn");
	assert.equal(ghepLichSu(topic({ milestones: du.milestones.map((m, i) => (i === 2 ? { ...m, year: NHAN[3] } : m)) })), null, "hai mốc trùng nhãn");
	assert.equal(ghepLichSu(topic({ mainContentHtml: NHAN.slice(0, 6).map(figure).join("") })), null, "một mốc không có ảnh");
	assert.equal(ghepLichSu(topic({ milestones: undefined, galleryImages: undefined, mainContentHtml: undefined })), null, "dữ liệu trống");
});

test("ảnh biết là nhỏ thì không dùng; có ảnh lớn khác cùng nhãn thì lấy ảnh đó", () => {
	assert.equal(ghepLichSu(topic(), new Map([[anhSo(4), 1919]])), null);
	assert.ok(ghepLichSu(topic(), new Map([[anhSo(4), 1920]])));
	const thuNho = topic().mainContentHtml.replace("mau-5.webp", "mau-5-1024x683.webp");
	assert.equal(ghepLichSu(topic({ mainContentHtml: thuNho })), null, "đuôi ảnh thu nhỏ của WordPress");
	const them = `${thuNho}<figure><img src="/anh-goc/s2-cnv03/cms/lon.webp" /><figcaption>Năm 2015: ảnh lớn</figcaption></figure>`;
	assert.equal(ghepLichSu(topic({ mainContentHtml: them }))?.[4].anh.src, "/anh-goc/s2-cnv03/cms/lon.webp");
});

test("anhTrongBai chỉ lấy ảnh có chú thích, kể cả khi figure nằm trong khối khác", () => {
	assert.deepEqual(anhTrongBai('<p><img src="/anh-goc/s2-cnv03/a.webp" /></p><figure><img src="/anh-goc/s2-cnv03/b.webp" /></figure><blockquote><figure><img src="/anh-goc/s2-cnv03/c.webp" /><figcaption><strong>Năm 2008</strong>: x</figcaption></figure></blockquote>'), [{ src: "/anh-goc/s2-cnv03/c.webp", chuThich: "Năm 2008: x" }]);
	assert.deepEqual(anhTrongBai("chữ thường"), []);
});

test("ảnh đã lên khung không lặp lại trong bài; chữ và ảnh khác giữ nguyên", () => {
	const anh = (ten: string) => `<figure class="x"><img src="/anh-goc/s2-cnv03/${ten}.webp" /><figcaption>Năm 2008: x</figcaption></figure>`;
	const html = `<p>Trước</p>${anh("a")}<p>Giữa</p>${anh("b")}<p>Sau</p>`;
	assert.equal(boAnhDaDung(html, new Set(["/anh-goc/s2-cnv03/a.webp"])), `<p>Trước</p><p>Giữa</p>${anh("b")}<p>Sau</p>`);
	assert.equal(boAnhDaDung(html, new Set()), html);
	const haiAnh = `<figure><img src="/anh-goc/s2-cnv03/a.webp" /><img src="/anh-goc/s2-cnv03/c.webp" /><figcaption>Năm 2008: x</figcaption></figure>`;
	assert.equal(boAnhDaDung(haiAnh, new Set(["/anh-goc/s2-cnv03/a.webp"])), haiAnh, "ảnh thứ hai không được mất");
	assert.ok(ghepLichSu(topic())?.every((k) => k.chuThich === k.anh.alt), "chú thích vẫn đọc được trong khung");
});

/** D1 giả: ghi lại câu hỏi, trả các dòng media khớp. */
function mediaDb(rows: { r2_key: string | null; url: string | null; width: number | null; height: number | null }[]) {
	const hoi: string[] = [];
	const db: D1Like = {
		prepare(sql) {
			let values: unknown[] = [];
			const st = {
				bind(...p: unknown[]) {
					values = p;
					return st;
				},
				async all<T>() {
					hoi.push(sql);
					const cot = sql.includes("where r2_key") ? "r2_key" : "url";
					const tim = JSON.parse(String(values[0])) as string[];
					return { results: rows.filter((r) => tim.includes(r[cot] ?? "")).map((r) => ({ khoa: r[cot], width: r.width, height: r.height })) as T[] };
				},
			};
			return st;
		},
	};
	return { db, hoi };
}

test("kích thước ảnh đọc từ thư viện: theo khóa R2 và theo địa chỉ cũ; chưa ghi kích thước thì coi là chưa biết", async () => {
	const cu = "/anh-goc/media-tunglamhoaphuc/x/y.webp";
	const { db } = mediaDb([
		{ r2_key: "cms/mau-1.webp", url: null, width: 1280, height: 2000 },
		{ r2_key: "cms/mau-2.webp", url: null, width: null, height: null },
		{ r2_key: null, url: "https://media-tunglamhoaphuc.s3.us-east-005.backblazeb2.com/x/y.webp", width: 900, height: 600 },
	]);
	assert.deepEqual([...(await docKichThuoc(db, [anhSo(0), anhSo(1), anhSo(2), cu]))], [[anhSo(0), 2000], [cu, 900]]);
});

test("khungLichSu: chỉ cho trang Lịch sử, chỉ hỏi D1 khi đã đủ mốc và ảnh, D1 lỗi thì giữ bố cục cũ", async () => {
	assert.equal(await khungLichSu(topic({ slug: "su-phu-tru-tri" }), khongD1), null);
	const nho = mediaDb([{ r2_key: "cms/mau-3.webp", url: null, width: 800, height: 600 }]);
	assert.equal(await khungLichSu(topic(), async () => nho.db), null);
	const hienNay = mediaDb([]);
	assert.equal(await khungLichSu(topic({ milestones: topic().milestones.slice(0, 4) }), async () => hienNay.db), null);
	assert.equal(hienNay.hoi.length, 0);
	const loi = console.error;
	console.error = () => {};
	try {
		assert.equal(await khungLichSu(topic(), () => Promise.reject(new Error("D1"))), null);
	} finally {
		console.error = loi;
	}
});

test("dữ liệu Lịch sử đang đăng (4 mốc, 2 ảnh không có nhãn) ra bố cục cũ", async () => {
	const { GIOI_THIEU_DETAILS } = (await import("@/data/gioi-thieu-data")) as unknown as { GIOI_THIEU_DETAILS: Record<string, object> | object[] };
	const cu = (Object.values(GIOI_THIEU_DETAILS) as { slug: string }[]).find((t) => t.slug === LICH_SU_SLUG);
	assert.ok(cu);
	assert.equal(await khungLichSu(cu as never, khongD1), null);
});

test("ảnh tải trước: khung đang xem và 2 khung kế, không vượt quá khung cuối", () => {
	assert.deepEqual(khungCanTai(0, 7), [0, 1, 2]);
	assert.deepEqual(khungCanTai(3, 7), [3, 4, 5]);
	assert.deepEqual(khungCanTai(5, 7), [5, 6]);
	assert.deepEqual(khungCanTai(6, 7), [6]);
	assert.deepEqual(khungCanTai(-1, 7), [0, 1, 2]);
	assert.deepEqual(khungCanTai(0, 0), []);
});

// ── Tiến trình 8 chặng ───────────────────────────────────────────────────────

const SO = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"];
const tuong = SO.map((so) => ({ slug: `tuong-${so}`, name: `Tượng mẫu ${so}`, imgUrl: `/anh-goc/media-tunglamhoaphuc/${so}.webp` }));
const chang = (): ChangTienTrinh[] => SO.map((so) => ({ so, ten: `Chặng mẫu ${so}`, thoiKy: "", chu: "Chữ mẫu.", cau: "", anh: { tuong: `tuong-${so}`, nguon: "Ảnh mẫu" }, tuong: [`tuong-${so}`] }));
const sua = (i: number, over: Partial<ChangTienTrinh>) => chang().map((c, k) => (k === i ? { ...c, ...over } : c));

test("đủ 8 chặng thì dựng khung, ảnh và liên kết lấy từ tượng đang hiển thị", () => {
	const ra = dungTienTrinh(sua(1, { thoiKy: "thế kỷ 10", tuong: [], anh: { src: "/anh-goc/s2-cnv03/a.webp", alt: "Ảnh khác", nguon: "Kho mẫu" } }), tuong);
	assert.equal(ra?.khung.length, 8);
	assert.deepEqual(ra!.khung[0].lienKet, [{ href: "/bao-tuong/tuong-I", ten: "Tượng mẫu I" }]);
	assert.deepEqual(ra!.khung[0].anh, { src: tuong[0].imgUrl, alt: "Tượng mẫu I" });
	const phu = dungTienTrinh(chang(), tuong.map((t) => ({ ...t, subtitle: "Khổ Hạnh" })));
	assert.equal(phu!.khung[0].lienKet![0].ten, "Tượng mẫu I: Khổ Hạnh", "tượng trùng tên phân biệt được nhờ dòng phụ");
	assert.equal(ra!.khung[1].tieuDe, "Chặng mẫu II (thế kỷ 10)");
	assert.deepEqual(ra!.nguonAnh.slice(0, 2), ["Chặng I: Ảnh mẫu", "Chặng II: Kho mẫu"]);
});

test("thiếu chữ, ảnh, nguồn ảnh hay một tượng không còn hiển thị thì ẩn cả phần", () => {
	assert.equal(dungTienTrinh(chang().slice(0, 7), tuong), null);
	assert.equal(dungTienTrinh(sua(7, { chu: " " }), tuong), null);
	assert.equal(dungTienTrinh(sua(7, { anh: null }), tuong), null);
	assert.equal(dungTienTrinh(sua(7, { anh: { tuong: "tuong-I", nguon: "" } }), tuong), null);
	assert.equal(dungTienTrinh(sua(7, { anh: { tuong: "da-go", nguon: "Ảnh mẫu" } }), tuong), null);
	assert.equal(dungTienTrinh(sua(7, { tuong: ["tuong-I", "da-go"] }), tuong), null);
	assert.equal(dungTienTrinh(chang(), tuong.slice(1)), null);
	assert.equal(dungTienTrinh(chang(), tuong.map((t) => ({ ...t, imgUrl: "" }))), null);
});

test("dữ liệu 8 chặng trong mã: đủ khung, đúng thứ tự, còn ẩn; chùa Một Cột trung tính, không có ảnh chùa Keo", () => {
	assert.deepEqual(TIEN_TRINH_BAO_TANG.map((c) => c.so), SO);
	const moi = TIEN_TRINH_BAO_TANG.flatMap((c) => c.tuong);
	assert.equal(new Set(moi).size, moi.length);
	assert.equal(dungTienTrinh(TIEN_TRINH_BAO_TANG, moi.map((slug) => ({ slug, name: slug, imgUrl: "/a.webp" }))), null);
	assert.doesNotMatch(JSON.stringify(TIEN_TRINH_BAO_TANG), /công giáo|quân pháp|đặt mìn|abbas|magnum|chùa keo/i);
});

// ── Phần vẽ và chỗ gắn ───────────────────────────────────────────────────────

test("HTML từ máy chủ đủ chữ mọi khung, chỉ có ảnh thật cho 3 khung đầu, khung sau nằm trong noscript", async () => {
	const file = readFileSync("src/components/ke-chuyen/KeChuyen.tsx", "utf8");
	assert.doesNotMatch(file, /addEventListener|onWheel|preventDefault|scrollTo/, "không can thiệp con lăn hay cuộn");
	const { KeChuyen } = (await import("@/components/ke-chuyen/KeChuyen")) as { KeChuyen: (p: { id: string; tieuDe: string; khung: KhungKeChuyen[]; kieu: "canh"; taiNgay: boolean }) => React.ReactElement };
	const html = renderToStaticMarkup(createElement(KeChuyen, { id: "lich-su", tieuDe: "Tiêu đề", khung: ghepLichSu(topic())!, kieu: "canh", taiNgay: true }));
	const khongScript = html.replace(/<noscript>[\s\S]*?<\/noscript>/g, "");
	assert.equal(khongScript.match(/<img /g)?.length, 3);
	assert.equal(html.match(/<noscript>/g)?.length, 4);
	for (const [i, nhan] of NHAN.entries()) {
		assert.ok(html.includes(`href="#moc-${i + 1}"`) && html.includes(`id="moc-${i + 1}"`), nhan);
		assert.ok(html.includes(`Chữ mẫu ${i + 1}<`), nhan);
	}
});
