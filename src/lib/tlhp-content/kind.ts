// The kind of a post of Trí Tuệ Phật Pháp (sách, bài viết, pháp âm, video). `mediaTypeOf` is copied word for word from V3
// (src/lib/wisdom.ts) so that www and V3 follow ONE rule; V3 keeps this file as src/lib/tlhp-content/kind.ts, byte for byte,
// and tests/unit/v3-www-parity.test.ts of V3 checks both the text and the answers. Change both together. No imports on purpose.

/** The four kinds, as `mediaTypeOf` tells them. (V3's own MediaType is a wider union; this function only ever returns these.) */
export type Kind = "book" | "article" | "audio" | "video";
type MediaType = Kind;

/** The fields of a post `mediaTypeOf` looks at (V3Post's, as the repository knows them). */
type KindInput = {
	subCategory: string;
	title: string;
	videoBlock?: { videoUrl?: string } | null;
	audio?: { src?: string } | null;
	youtubeId?: string | null;
	sourceBook?: unknown;
};

/**
 * The kind of a post. What the editors filled in for the category comes first, as www shows it: a sound (pháp âm), then a
 * video (its own, or a YouTube id), then a book (ấn phẩm); only a post without any of these is told by its category slug
 * or title. A list record carries none of the extras (the list reads summaries), so there it is the slug that decides.
 */
export function mediaTypeOf(post: KindInput): MediaType {
	if (post.audio?.src) return "audio";
	if (post.youtubeId || post.videoBlock?.videoUrl) return "video";
	if (post.sourceBook) return "book";
	const sub = post.subCategory || "";
	if (sub.includes("video")) return "video";
	if (sub.includes("phap-am") || (post.title || "").toLowerCase().includes("pháp âm")) return "audio";
	if (sub === "an-pham-sach") return "book";
	return "article";
}

/** The kind of a post as the repository holds it: its category slug, its title and what the editors saved in its category's fields. */
export function kindOfPost(post: { category: { slug: string }; title: string; extra?: { audio?: { src: string } | null; youtubeId?: string | null; book?: unknown } }): Kind {
	return mediaTypeOf({ subCategory: post.category.slug, title: post.title, audio: post.extra?.audio, youtubeId: post.extra?.youtubeId, sourceBook: post.extra?.book });
}
