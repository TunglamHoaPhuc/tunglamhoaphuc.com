// Reads the Page's posts as the Graph API answers them, and says what a draft takes from one. The answer is a stranger's data: a post that
// is broken is dropped and counted, and every text comes out as plain text.
import { cleanText, draftBody, draftSummary, draftTitle } from "../youtube/feed";

export type FacebookPost = { id: string; message: string; /** ISO time, null when it cannot be read. */ publishedAt: string | null; permalink: string; /** Addresses of the photos, in the order of the post. */ images: string[] };
export type PostsPage = { posts: FacebookPost[]; broken: number; /** The cursor of the next page, null on the last. */ after: string | null };

const POST_ID = /^\d{1,30}(?:_\d{1,30})?$/;
/** Facebook takes 63,206 characters in a post. */
const MAX_MESSAGE = 64_000;

type Json = Record<string, unknown>;
const object = (value: unknown): Json => (value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {});
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const words = (value: unknown): string => (typeof value === "string" ? value : "");

/** "#web" as a whole hashtag, in any case: "#website", "#web_cu" and "a#web" are other words. */
const WEB_TAG = /(?<![\p{L}\p{M}\p{N}_/&#])#web(?![\p{L}\p{M}\p{N}_])/giu;
export const hasWebTag = (message: string): boolean => message.normalize("NFC").search(WEB_TAG) >= 0;

/** The photos of a post: one, or those of its album. The picture of a video or of a shared link is not the Page's photo and stays out. */
function photosOf(attachments: unknown): string[] {
	const found: string[] = [];
	for (const item of list(object(attachments).data).map(object)) {
		const inside = photosOf(item.subattachments);
		if (inside.length) found.push(...inside);
		else if (item.media_type === "photo" || item.type === "photo") {
			const src = words(object(object(item.media).image).src);
			if (src) found.push(src);
		}
	}
	return [...new Set(found)];
}

function permalinkOf(value: unknown, id: string): string {
	try {
		const url = new URL(words(value));
		if (url.protocol === "https:" && /^(?:www\.|m\.)?facebook\.com$/.test(url.host)) return url.href.slice(0, 500);
	} catch {
		// the address made from the id is used
	}
	return `https://www.facebook.com/${id}`;
}

function readPost(value: unknown): FacebookPost | null {
	const post = object(value);
	const id = words(post.id);
	if (!POST_ID.test(id)) return null;
	// Facebook writes "+0000", which is not the ISO form.
	const at = Date.parse(words(post.created_time).replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
	return { id, message: cleanText(words(post.message)).trim().slice(0, MAX_MESSAGE), publishedAt: Number.isNaN(at) ? null : new Date(at).toISOString(), permalink: permalinkOf(post.permalink_url, id), images: photosOf(post.attachments) };
}

/** Null when this is no list of posts at all. `paging.next` is only looked at, never followed or kept: it carries the access token. */
export function parsePosts(value: unknown): PostsPage | null {
	const answer = object(value);
	if (!Array.isArray(answer.data)) return null;
	const posts = answer.data.map(readPost);
	const paging = object(answer.paging);
	const after = words(object(paging.cursors).after);
	return { posts: posts.filter((post): post is FacebookPost => !!post), broken: posts.filter((post) => !post).length, after: paging.next && after && after.length <= 1000 ? after : null };
}

// ------------------------------------------------------------------ what the draft says

const vietnamDay = (iso: string) => new Date(Date.parse(iso) + 7 * 3600_000).toISOString().slice(0, 10);
export const publishedDay = (post: FacebookPost): string | undefined => (post.publishedAt ? vietnamDay(post.publishedAt) : undefined);

const TITLE_MAX = 120;
const TAGS_ONLY = /^(?:\s*#[\p{L}\p{M}\p{N}_]+)+\s*$/u;

/** A post has no title: its first line of words is one, cut at a word. The text keeps that line unless the title says all of it. */
export function draftOf(post: FacebookPost): { title: string; summary: string; html: string } {
	const text = post.message.replace(WEB_TAG, "").replace(/[ \t]+$/gm, "").replace(/ {2,}/g, " ").trim();
	const lines = text.split("\n");
	const at = lines.findIndex((line) => line.trim() && !TAGS_ONLY.test(line));
	const first = at < 0 ? "" : draftTitle(lines[at].trim());
	const day = publishedDay(post);
	if (!first) return { title: day ? `Bài Fanpage ngày ${day.split("-").reverse().join("/")}` : "Bài Fanpage", summary: "", html: "" };
	const whole = first.length <= TITLE_MAX;
	const cut = first.slice(0, TITLE_MAX);
	const title = whole ? first : `${cut.slice(0, Math.max(cut.lastIndexOf(" "), TITLE_MAX / 2)).trimEnd()}…`;
	const body = whole ? lines.slice(at + 1).join("\n") : text;
	return { title, summary: draftSummary(body), html: draftBody(body) };
}
