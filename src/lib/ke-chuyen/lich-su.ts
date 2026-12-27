// Trang Lịch sử dạng kể chuyện 7 khung (RV-10.3, RV-10.4), dựng từ đúng những gì admin đang có, không thêm màn hay khóa nào:
//   - chữ: "Mốc niên biểu" của chủ đề (nhãn, tiêu đề, mô tả);
//   - ảnh: ảnh có chú thích bắt đầu bằng đúng nhãn mốc ("Năm 2008: Lễ khởi công"), lấy từ album của chủ đề và từ thân bài.
// Album của trang Giới thiệu chỉ có do nhập dữ liệu cũ, admin không có chỗ sửa (chỉ bài viết mới có Thư viện ảnh), nên nhà chùa đưa
// ảnh vào bằng cách chèn ảnh kèm chú thích trong khung soạn nội dung của chính trang này.
// Thiếu bất kì điều kiện nào thì trả `null` và trang giữ bố cục cũ.
import { parseSafe, textOf, type HtmlNode } from "@/lib/tlhp-admin/content/html";
import type { D1Like } from "@/lib/tlhp-content/sources/d1";
import { MEDIA_BASE, storedMediaAddress } from "@/lib/tlhp-content/media";
import type { V3About } from "@/lib/v3-data";
import { siteDb } from "@/lib/v3-db";
import { getImageUrl } from "@/utils/image";
import { tachDoan, type KhungKeChuyen } from "./khung";

export const LICH_SU_SLUG = "lich-su-tung-lam-hoa-phuc";
export const SO_MOC = 7;
/** Cạnh dài nhỏ nhất của ảnh phủ hết bề ngang màn hình. */
export const CANH_DAI_TOI_THIEU = 1920;

export type AnhCoChuThich = { src: string; chuThich: string };
/** Cạnh dài (px) của những ảnh biết kích thước, theo địa chỉ. */
export type KichThuoc = ReadonlyMap<string, number>;
type ChuDe = Pick<V3About, "milestones" | "galleryImages" | "mainContentHtml">;

const gon = (chu: string) => chu.normalize("NFC").toLowerCase().replace(/[‐-―−]/g, "-").replace(/\s*-\s*/g, "-").replace(/\s+/g, " ").trim();

/** Chú thích bắt đầu bằng đúng nhãn: "Năm 200" không khớp "Năm 2008", "2009" không khớp "2009 - 2018". */
function khopNhan(chuThich: string, nhan: string): boolean {
	const [a, b] = [gon(chuThich), gon(nhan)];
	return b !== "" && a.startsWith(b) && !/^(?:[\p{L}\p{N}]|-\d)/u.test(a.slice(b.length));
}

/** Phần chú thích sau nhãn, dùng làm chữ thay ảnh. */
function boNhan(chuThich: string, nhan: string): string {
	const chu = chuThich.normalize("NFC").replace(/\s+/g, " ").trim();
	for (let i = 1; i <= chu.length; i++) if (gon(chu.slice(0, i)) === gon(nhan)) return chu.slice(i).replace(/^[\s:.,–—-]+/, "");
	return chu;
}

/** Ảnh có chú thích trong thân bài (<figure> có <figcaption>, đúng dạng khung soạn của admin lưu), theo thứ tự. */
export function anhTrongBai(html: string): AnhCoChuThich[] {
	const tim: AnhCoChuThich[] = [];
	const con = (nodes: HtmlNode[], tag: string): Extract<HtmlNode, { type: "element" }> | undefined => {
		for (const node of nodes) {
			if (node.type !== "element") continue;
			const hit = node.tag === tag ? node : con(node.children, tag);
			if (hit) return hit;
		}
	};
	const di = (nodes: HtmlNode[]) => {
		for (const node of nodes) {
			if (node.type !== "element") continue;
			if (node.tag !== "figure") {
				di(node.children);
				continue;
			}
			const src = con(node.children, "img")?.attrs.src;
			const chuThich = con(node.children, "figcaption");
			if (src && chuThich) tim.push({ src, chuThich: textOf(chuThich.children).trim() });
		}
	};
	di(parseSafe(html));
	return tim;
}

/** Thân bài bỏ những ảnh đã lên khung, để không hiện hai lần (chú thích của chúng hiện trong khung). Figure có từ hai ảnh thì giữ cả. */
export function boAnhDaDung(html: string, daDung: ReadonlySet<string>): string {
	return html.replace(/<figure\b[\s\S]*?<\/figure>\s*/gi, (figure) => {
		const [anh] = anhTrongBai(figure);
		return anh && figure.match(/<img\b/gi)?.length === 1 && daDung.has(getImageUrl(anh.src)) ? "" : figure;
	});
}

/** Cạnh dài đọc từ đuôi ảnh thu nhỏ của WordPress ("-668x444.jpg"). */
function canhTheoTen(src: string): number | undefined {
	const so = src.match(/-(\d{2,5})x(\d{2,5})\.[a-z]+$/i);
	return so ? Math.max(Number(so[1]), Number(so[2])) : undefined;
}

/** Ảnh dùng được cho từng mốc, hoặc `null` khi chưa đủ 7 mốc có chữ, có ảnh. */
function anhTheoMoc(topic: ChuDe): AnhCoChuThich[][] | null {
	const moc = topic.milestones ?? [];
	if (moc.length !== SO_MOC || moc.some((m) => !m.year.trim() || !m.description.trim())) return null;
	if (new Set(moc.map((m) => gon(m.year))).size !== SO_MOC) return null;
	const anh = [...(topic.galleryImages ?? []).map((g) => ({ src: g.url, chuThich: g.caption })), ...anhTrongBai(topic.mainContentHtml ?? "")].filter((a) => a.src);
	const nhom = moc.map((m) => anh.filter((a) => khopNhan(a.chuThich, m.year)));
	return nhom.every((ds) => ds.length > 0) ? nhom : null;
}

/** Bảy khung của trang Lịch sử, hoặc `null` để trang giữ bố cục cũ. Mỗi mốc lấy ảnh khớp đầu tiên không bị biết là nhỏ. */
export function ghepLichSu(topic: ChuDe, kichThuoc: KichThuoc = new Map()): KhungKeChuyen[] | null {
	const nhom = anhTheoMoc(topic);
	if (!nhom) return null;
	const khung: KhungKeChuyen[] = [];
	for (const [i, moc] of topic.milestones.entries()) {
		const anh = nhom[i].find(({ src }) => (kichThuoc.get(src) ?? canhTheoTen(src) ?? Infinity) >= CANH_DAI_TOI_THIEU);
		if (!anh) return null;
		const nhan = moc.year.trim();
		const chuThich = boNhan(anh.chuThich, nhan);
		khung.push({ id: `moc-${i + 1}`, nhan, tieuDe: moc.title.trim(), doan: tachDoan(moc.description), anh: { src: getImageUrl(anh.src), alt: chuThich || moc.title.trim() || nhan }, chuThich });
	}
	return khung;
}

/** Cạnh dài của các ảnh này theo thư viện của admin (bảng media); ảnh không có dòng hay chưa ghi kích thước thì không có trong kết quả. */
export async function docKichThuoc(db: D1Like, srcs: string[]): Promise<KichThuoc> {
	// Khóa R2 (ảnh đưa lên từ admin, có chỉ mục) và địa chỉ đầy đủ (vài ảnh cũ, không có chỉ mục) tra riêng, để ảnh mới không phải quét cả bảng.
	const theoKhoa = new Map<string, string>();
	const theoDiaChi = new Map<string, string>();
	for (const src of srcs) {
		const diaChi = src.startsWith(`${MEDIA_BASE}/`) ? null : storedMediaAddress(src);
		if (diaChi) theoDiaChi.set(diaChi, src);
		else theoKhoa.set(src.slice(MEDIA_BASE.length + 1), src);
	}
	const ra = new Map<string, number>();
	const hoi = async (cot: "r2_key" | "url", tim: Map<string, string>) =>
		tim.size ? (await db.prepare(`select ${cot} as khoa, width, height from media where ${cot} in (select value from json_each(?))`).bind(JSON.stringify([...tim.keys()])).all<{ khoa: string; width: number | null; height: number | null }>()).results.map((dong) => ({ ...dong, src: tim.get(dong.khoa) })) : [];
	for (const { src, width, height } of [...(await hoi("r2_key", theoKhoa)), ...(await hoi("url", theoDiaChi))]) {
		const canh = Math.max(width ?? 0, height ?? 0);
		if (src && canh > 0) ra.set(src, canh);
	}
	return ra;
}

/** Bảy khung cho trang đang mở. Chỉ hỏi kích thước khi chữ và ảnh đã đủ, nên dữ liệu hiện nay không tốn thêm lượt đọc nào.
 * D1 lỗi thì giữ bố cục cũ: không đoán cỡ ảnh, để ảnh nhỏ không bị phủ hết màn hình. */
export async function khungLichSu(topic: ChuDe & { slug: string }, db: () => Promise<D1Like | null> = siteDb): Promise<KhungKeChuyen[] | null> {
	const nhom = topic.slug === LICH_SU_SLUG ? anhTheoMoc(topic) : null;
	if (!nhom) return null;
	let kichThuoc: KichThuoc = new Map();
	try {
		const kho = await db();
		if (kho) kichThuoc = await docKichThuoc(kho, nhom.flat().map((a) => a.src));
	} catch (error) {
		console.error("lich-su: không đọc được kích thước ảnh", error);
		return null;
	}
	return ghepLichSu(topic, kichThuoc);
}
