// Loại của một bài theo đúng quy tắc mediaTypeOf của hợp đồng (src/lib/wisdom.ts); bản tóm tắt chỉ có slug chuyên mục và tiêu đề.
import { mediaTypeOf } from "@/lib/wisdom";
import type { SubKind } from "./types";

export function kindOfPost(categorySlug: string, title = ""): SubKind {
	const t = mediaTypeOf({ subCategory: categorySlug, title, videoBlock: undefined });
	return t === "audio" || t === "video" || t === "book" ? t : "article";
}
