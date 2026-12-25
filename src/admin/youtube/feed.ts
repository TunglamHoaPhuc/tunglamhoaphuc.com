// Reads a YouTube Atom feed (videos.xml) without a DOM: a Worker has none. The feed is a stranger's text, so nothing in it is trusted:
// an entry that is broken is dropped and counted, the rest is read, and every title and description comes out as plain text.
import { bare, escapeHtml } from "../../libs/content/normalize";

export type FeedVideo = { id: string; title: string; description: string; /** ISO time, null when the feed has none that can be read. */ publishedAt: string | null; isShort: boolean };
export type Feed = { title: string; videos: FeedVideo[]; broken: number };

export const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
/** The feeds hold 15 entries; a longer one is not read to its end. */
const MAX_ENTRIES = 50;

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decode(value: string): string {
	return value.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|amp|lt|gt|quot|apos);/gi, (whole, name: string) => {
		if (name[0] !== "#") return NAMED[name.toLowerCase()] ?? whole;
		const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
		return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : "";
	});
}

/** Control marks, invisible ones and those that turn the direction of the text: no title needs them, and they hide what a text says. */
// eslint-disable-next-line no-control-regex
const HIDDEN = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u200b\u200e\u200f\u2028-\u202e\u2060-\u2069\ufeff\ufff9-\uffff]/g;

export const cleanText = (value: string): string => value.normalize("NFC").replace(/\r\n?/g, "\n").replace(HIDDEN, "");
export const cleanLine = (value: string): string => cleanText(value).replace(/\s+/g, " ").trim();

/** The text of the first `<name …>…</name>` in `xml` ("" when it is missing or never closed). */
function inner(xml: string, name: string): string {
	const from = xml.search(new RegExp(`<${name}[\\s>]`));
	if (from < 0) return "";
	const start = xml.indexOf(">", from) + 1;
	const end = start ? xml.indexOf(`</${name}>`, start) : -1;
	if (end < 0) return "";
	const text = xml.slice(start, end);
	const cdata = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/.exec(text);
	return cdata ? cdata[1] : decode(text);
}

function alternateOf(xml: string): string {
	for (const [tag] of xml.matchAll(/<link\s[^>]{0,500}>/g)) {
		if (!/\srel="alternate"/.test(tag)) continue;
		return decode(/\shref="([^"]*)"/.exec(tag)?.[1] ?? "");
	}
	return "";
}

function readEntry(xml: string): FeedVideo | null {
	const id = inner(xml, "yt:videoId").trim();
	const title = cleanLine(inner(xml, "title")).slice(0, 300);
	if (!VIDEO_ID.test(id) || !title) return null;
	const at = Date.parse(inner(xml, "published").trim());
	return {
		id,
		title,
		description: cleanText(inner(xml, "media:description")).trim().slice(0, 6000),
		publishedAt: Number.isNaN(at) ? null : new Date(at).toISOString(),
		// YouTube's own word for a Short is the address of the entry. The title's hashtag is what is left when there is none.
		isShort: /\/shorts\//.test(alternateOf(xml)) || /#shorts?\b/i.test(title),
	};
}

/** The feed, or null when this is no feed at all (an error page, a cut file with nothing in it). */
export function parseFeed(xml: string): Feed | null {
	const start = xml.search(/<feed[\s>]/);
	if (start < 0) return null;
	const chunks = xml.slice(start).split(/<entry[\s>]/);
	const videos = new Map<string, FeedVideo>();
	let broken = 0;
	for (const chunk of chunks.slice(1, MAX_ENTRIES + 1)) {
		const end = chunk.indexOf("</entry>");
		const video = end < 0 ? null : readEntry(chunk.slice(0, end));
		if (!video) broken++;
		else if (!videos.has(video.id)) videos.set(video.id, video);
	}
	if (!videos.size && !broken && !xml.includes("</feed>")) return null;
	return { title: cleanLine(inner(chunks[0], "title")).slice(0, 200), videos: [...videos.values()], broken };
}

// ------------------------------------------------------------------ hashtags

const TAG = /(?<![\p{L}\p{N}_/&])#([\p{L}\p{N}_]{2,60})/gu;
const NOT_A_TOPIC = /^shorts?$/i;

/** The hashtags of the texts, each once, as they were first written; "#Shorts" says how the video is made, not what it is about. */
export function hashtagsOf(...texts: string[]): string[] {
	const found = new Map<string, string>();
	for (const text of texts) for (const [, tag] of text.matchAll(TAG)) if (!NOT_A_TOPIC.test(tag) && !found.has(squash(tag))) found.set(squash(tag), tag);
	return [...found.values()].slice(0, 30);
}

/** "Kinh Dược Sư", "KinhDuocSu" and "kinh-duoc-su" are the same word here. */
export const squash = (value: string): string => bare(value).replace(/ /g, "");

// ------------------------------------------------------------------ what the draft says

/** The title without the hashtags YouTube puts at its end. */
export function draftTitle(title: string): string {
	const plain = title.replace(/(?:\s*#[\p{L}\p{N}_]+)+\s*$/u, "").trim();
	return plain || title.replace(/#/g, "").trim() || title;
}

const TAG_LINE = /^(?:\s*#[\p{L}\p{N}_]+)+\s*$/u;

/** The paragraphs of a description, without the lines that hold hashtags only (they become suggestions). */
function paragraphs(description: string): string[][] {
	return description
		.split(/\n\s*\n/)
		.map((block) => block.split("\n").map((line) => line.trim()).filter((line) => line && !TAG_LINE.test(line)))
		.filter((block) => block.length);
}

/** The description as the body of the post: escaped text in paragraphs, nothing of it can become a tag. */
export const draftBody = (description: string): string => paragraphs(description).map((lines) => `<p>${lines.map(escapeHtml).join("<br>")}</p>`).join("\n");

/** The first paragraph, cut at a word, for the summary of the lists. */
export function draftSummary(description: string, max = 300): string {
	const text = (paragraphs(description)[0] ?? []).join(" ");
	if (text.length <= max) return text;
	const cut = text.slice(0, max);
	return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max / 2)).trimEnd()}…`;
}

/** The part a title says it is ("(Phần 04)", "Tập 3"), 0 when it says none. */
export const partOf = (title: string): number => Number(/(?:^|[^\p{L}])(?:phần|tập|part)\s*0*(\d{1,3})(?!\d)/iu.exec(title.normalize("NFC"))?.[1] ?? 0);
