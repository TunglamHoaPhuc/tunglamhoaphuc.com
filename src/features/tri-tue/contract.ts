// TẠM THỜI (bỏ khi ghép nhánh của agent 3): chữ ký lớp đọc theo hợp đồng trang Trí Tuệ Phật Pháp, khai báo ở đây để trang
// dựng và kiểm được trước khi `src/lib/tlhp-content/types.ts` có chúng. Khi ghép: đổi import sang `@/lib/tlhp-content/types`.
import type { Kind } from "@/lib/tlhp-site/triTueSettings";
import type { Page, PostSort, PostSummary } from "@/lib/tlhp-content/types";

export type SeriesSummary = {
	id: string;
	slug: string;
	title: string;
	description: string;
	coverUrl: string | null;
	partCount: number;
	kind: Kind;
	latestDate: string;
	viewsTotal: number;
};

/** Bài kèm thông tin bộ (PostSummary.series của hợp đồng) và vài trường tùy chọn để hàng Pháp âm, kệ sách có thời lượng, bìa. */
export type TriTuePost = PostSummary & {
	series?: { id: string; slug: string; title: string; position: number; count: number } | null;
	/** Đề nghị đổi hợp đồng: thời lượng pháp âm, bìa và tác giả sách. Thiếu thì trang không hiện phần đó. */
	media?: { duration?: string; cover?: string | null; bookAuthor?: string };
};

export type TriTueQuery = { section: string; kind?: Kind; excludeSeriesParts?: boolean; sort?: PostSort; page?: number; pageSize?: number };
export type TriTuePageOf = Page<TriTuePost>;
