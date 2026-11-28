// Nhẹ, dùng được cả ở trình duyệt (query.ts kéo theo phần đọc dữ liệu của máy chủ).
import type { SubKind } from "./types";

// Kích cỡ ảnh mỗi loại: sách là bìa đứng, pháp âm vuông nhỏ, video 16:9, bài viết 16:10.
export const IMAGE_BOX: Record<SubKind, { width: number; height: number; widths: readonly number[]; sizes: string }> = {
	book: { width: 360, height: 540, widths: [160, 360], sizes: "(min-width: 1024px) 180px, 40vw" },
	audio: { width: 160, height: 160, widths: [160, 360], sizes: "96px" },
	video: { width: 640, height: 360, widths: [360, 640, 960], sizes: "(min-width: 1024px) 380px, (min-width: 640px) 45vw, 92vw" },
	article: { width: 640, height: 400, widths: [360, 640, 960], sizes: "(min-width: 1024px) 380px, (min-width: 640px) 45vw, 92vw" },
};
