// Tiến trình 8 chặng trong trang Bảo Tàng (RV-32.4): ghép dữ liệu trong mã (src/data/tien-trinh-bao-tang.ts) với các tượng đang hiển thị ở D1.
// Phần này chỉ hiện khi đủ cả 8 chặng, mỗi chặng có chữ, có ảnh ghi rõ nguồn, và mọi tượng được nhắc đều có trang mở được.
import type { StatueRecord } from "@/lib/statue-types";
import { tachDoan, type KhungKeChuyen } from "./khung";

export const SO_CHANG = 8;

export interface ChangTienTrinh {
	/** "I" đến "VIII". */
	so: string;
	ten: string;
	/** Để trống khi tài liệu không ghi hay các tài liệu ghi khác nhau. */
	thoiKy: string;
	/** Lời kể; mỗi dòng một đoạn. */
	chu: string;
	cau: string;
	/** Ảnh của chặng: ảnh của một tượng (`tuong`, là slug) hoặc một địa chỉ ảnh của website (`src`). `nguon` là nguồn ảnh, bắt buộc. */
	anh: { nguon: string; alt?: string } & ({ tuong: string } | { src: string }) | null;
	/** Slug các tượng của chặng. */
	tuong: string[];
}

export interface TienTrinh {
	khung: KhungKeChuyen[];
	/** "Chặng I: Ảnh của chùa" */
	nguonAnh: string[];
}

export function dungTienTrinh(chang: readonly ChangTienTrinh[], tuong: readonly Pick<StatueRecord, "slug" | "name" | "subtitle" | "imgUrl">[]): TienTrinh | null {
	if (chang.length !== SO_CHANG) return null;
	const theoSlug = new Map(tuong.map((t) => [t.slug, t]));
	const ra: TienTrinh = { khung: [], nguonAnh: [] };
	for (const [i, c] of chang.entries()) {
		const cacTuong = c.tuong.map((slug) => theoSlug.get(slug));
		if (!c.so.trim() || !c.ten.trim() || !c.chu.trim() || !c.anh?.nguon.trim() || cacTuong.some((t) => !t)) return null;
		const cuaTuong = "tuong" in c.anh ? theoSlug.get(c.anh.tuong) : undefined;
		const src = "src" in c.anh ? c.anh.src : cuaTuong?.imgUrl;
		if (!src) return null;
		const nhan = `Chặng ${c.so}`;
		ra.khung.push({
			id: `chang-${i + 1}`,
			nhan,
			tieuDe: c.thoiKy.trim() ? `${c.ten} (${c.thoiKy.trim()})` : c.ten,
			doan: tachDoan(c.chu),
			cau: c.cau.trim() || undefined,
			anh: { src, alt: c.anh.alt?.trim() || cuaTuong?.name || c.ten },
			// Nhiều tượng trùng tên (Đức Phật Thích Ca Mâu Ni): thêm dòng phụ để phân biệt.
			lienKet: cacTuong.flatMap((t) => (t ? [{ href: `/bao-tuong/${t.slug}`, ten: [t.name, t.subtitle?.trim()].filter(Boolean).join(": ") }] : [])),
		});
		ra.nguonAnh.push(`${nhan}: ${c.anh.nguon.trim()}`);
	}
	return ra;
}
