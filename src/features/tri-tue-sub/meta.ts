// Tiêu đề, mô tả của trang con và trang bộ. Tách khỏi pages.tsx để generateMetadata của [slug] không kéo CSS của trang con theo.
import type { Metadata } from "next";
import type { SeriesDetail } from "@/lib/tlhp-content/types";
import { pageMetadata } from "@/lib/v3-seo";
import { getImageUrl } from "@/utils/image";
import type { SubCategory } from "./query";
import type { SubKind } from "./types";

export const LEAD: Record<SubKind, string> = {
	audio: "Các thời pháp âm để nghe mọi lúc, mọi nơi.",
	video: "Các buổi giảng và video Phật pháp của Tùng Lâm Hòa Phúc.",
	book: "Ấn phẩm và sách do chùa biên soạn, lưu thông pháp bảo.",
	article: "Bài viết và câu chuyện lưu thông pháp bảo.",
};

export function subCategoryMetadata(cat: Pick<SubCategory, "slug" | "name" | "kind">): Metadata {
	return pageMetadata({ title: `${cat.name} · Trí Tuệ Phật Pháp`, description: LEAD[cat.kind], path: `/tri-tue-phat-phap/${cat.slug}` });
}

export function seriesMetadata(series: Pick<SeriesDetail, "slug" | "title" | "description" | "coverUrl">): Metadata {
	return pageMetadata({ title: `${series.title} · Trí Tuệ Phật Pháp`, description: series.description || `Bộ bài ${series.title} của Tùng Lâm Hòa Phúc.`, path: `/tri-tue-phat-phap/bo/${series.slug}`, image: series.coverUrl ? getImageUrl(series.coverUrl) : null });
}
