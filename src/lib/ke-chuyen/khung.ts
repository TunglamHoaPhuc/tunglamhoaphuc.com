// Khung kể chuyện dùng chung (KC.1, KC.3): kiểu dữ liệu một khung và luật tải ảnh dần. Trang Lịch sử (lich-su.ts) và phần
// Tiến trình 8 chặng của Bảo Tàng (tien-trinh.ts) cùng dựng ra kiểu này; KeChuyen.tsx vẽ nó.

export interface KhungKeChuyen {
	/** Neo của khung trong trang, không dấu: "moc-1". */
	id: string;
	/** Nhãn trên dòng thời gian: "Năm 2008", "Chặng I". */
	nhan: string;
	tieuDe: string;
	/** Mỗi phần tử là một đoạn văn. */
	doan: string[];
	/** Câu ngắn chữ lớn đi kèm, nếu có. */
	cau?: string;
	anh: { src: string; alt: string };
	/** Chú thích của ảnh, hiện dưới phần chữ. */
	chuThich?: string;
	/** Các trang mở được từ khung này. */
	lienKet?: { href: string; ten: string }[];
}

/** Ngoài khung đang xem, tải sẵn thêm bấy nhiêu khung kế tiếp. */
export const SO_KHUNG_TAI_TRUOC = 2;

/** Vị trí các khung cần có ảnh khi người xem đang ở khung `dangXem`: khung đó và 2 khung kế. */
export function khungCanTai(dangXem: number, tong: number): number[] {
	const dau = Math.max(0, Math.trunc(dangXem) || 0);
	return Array.from({ length: SO_KHUNG_TAI_TRUOC + 1 }, (_, i) => dau + i).filter((i) => i < tong);
}

/** Tách chữ nhiều dòng thành các đoạn, bỏ dòng trống. */
export const tachDoan = (chu: string): string[] => chu.split(/\n+/).map((doan) => doan.trim()).filter(Boolean);
