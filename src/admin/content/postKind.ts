// Which of the four kinds a post of Trí Tuệ Phật Pháp is (Sách, Bài viết, Pháp âm, Video), by the rule of V3's `mediaTypeOf`:
// sound -> audio, video or YouTube -> video, a book -> book, else the category's slug (video / phap-am / an-pham-sach), else article.
import { text, type Row } from "../db";
import { KINDS, type Kind } from "../../libs/triTueSettings";

export type PostKind = Kind;
export { KINDS };

const parse = (value: unknown): unknown => {
	if (typeof value !== "string" || !value) return value;
	try {
		return JSON.parse(value);
	} catch {
		return null;
	}
};

/** `row` needs `extra`, `videos` (JSON columns of post) and `category_slug`. */
export function kindOfPost(row: Row): PostKind {
	const extra = (parse(row.extra) ?? {}) as { audioMediaId?: unknown; audioUrl?: unknown; youtubeId?: unknown; book?: unknown };
	const videos = parse(row.videos);
	if (extra.audioMediaId || extra.audioUrl) return "audio";
	if (extra.youtubeId || (Array.isArray(videos) && videos.length > 0)) return "video";
	if (extra.book) return "book";
	const slug = text(row.category_slug);
	if (slug.includes("video")) return "video";
	if (slug.includes("phap-am")) return "audio";
	if (slug.includes("an-pham-sach")) return "book";
	return "article";
}
