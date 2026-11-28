// Kiểu dữ liệu của các trang con Trí Tuệ Phật Pháp (danh sách theo loại, trang bộ) và của lớp đọc bộ bài.
// SeriesSummary/SeriesDetail theo đúng hợp đồng (tasks/trang-tri-tue-hop-dong.md). Khi lớp đọc của agent 3 vào, import chúng từ
// "@/lib/tlhp-content/types" và bỏ hai kiểu này cùng `SubRepo`.
import type { ContentRepository, PostSummary } from "@/lib/tlhp-content/types";

export type SubKind = "audio" | "video" | "book" | "article";
export const SUB_KINDS: readonly SubKind[] = ["audio", "video", "book", "article"];

export type SeriesSummary = {
	id: string;
	slug: string;
	title: string;
	description: string;
	coverUrl: string | null;
	partCount: number;
	kind: SubKind;
	latestDate: string;
	viewsTotal: number;
};
export type SeriesDetail = SeriesSummary & { parts: PostSummary[] };

/** Kho đọc nội dung cộng với hai hàm về bộ; thiếu hai hàm này (migration chưa chạy, lớp đọc cũ) thì coi như không có bộ. */
export type SubRepo = ContentRepository & {
	listSeries?: (section: string) => Promise<SeriesSummary[]>;
	getSeries?: (section: string, slug: string) => Promise<SeriesDetail | null>;
};

/** Phần của bài trong một bộ, như PostSummary.series của hợp đồng. */
export type SeriesRef = { id: string; slug: string; title: string; position: number; count: number };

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
	/** Số thứ tự phần trong trang bộ (từ 1). */
	order?: number;
};

export type SubPageData = { items: SubItem[]; total: number; pageCount: number; page: number };
