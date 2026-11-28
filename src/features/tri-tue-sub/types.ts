// Kiểu dữ liệu của các trang con Trí Tuệ Phật Pháp (danh sách theo loại, trang bộ). Bộ bài và lớp đọc là của `src/lib/tlhp-content/types`.
import type { Kind } from "@/lib/tlhp-content/kind";

export type SubKind = Kind;
export const SUB_KINDS: readonly SubKind[] = ["audio", "video", "book", "article"];

export type SubImage = { src: string; srcSet?: string; position: string };

/** Một thẻ của danh sách: một bài, hoặc một bộ (isSeries) hiện thành một mục. */
export type SubItem = {
	key: string;
	title: string;
	href: string;
	kind: SubKind;
	tag: string;
	/** dd/mm/yyyy, rỗng khi không có. */
	date: string;
	views: number;
	excerpt: string;
	image: SubImage | null;
	isSeries?: boolean;
	partCount?: number;
	/** Thời lượng của pháp âm ("45:10"), tác giả của sách; rỗng khi không có. */
	duration?: string;
	author?: string;
	/** Số thứ tự phần trong trang bộ (từ 1). */
	order?: number;
};

export type SubPageData = { items: SubItem[]; total: number; pageCount: number; page: number };
