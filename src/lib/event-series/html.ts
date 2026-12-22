// RV-33: một ô soạn thảo có nội dung hay không. Dùng chung cho trang của kỳ và danh sách, để "Tin sau khóa tu" không báo một bài trống.
import { richHtml } from "@/lib/article-html";

/** Trình soạn thảo để trống lưu "<p></p>": phải còn chữ hoặc ảnh, video, bảng sau bộ lọc mới tính là có bài. */
export function hasHtml(html: string): boolean {
	if (!html.trim()) return false;
	const safe = richHtml(html);
	return /<(img|video|audio|iframe|table)\b/i.test(safe) || safe.replace(/<[^>]*>|&nbsp;|\u00a0/g, "").trim() !== "";
}
