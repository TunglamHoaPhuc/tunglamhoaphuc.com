// RV-33: one holding ("kỳ") of a yearly occasion ("dòng sự kiện"), as one JSON document: what the editors fill in before, during and after
// a retreat. The admin keeps a draft and a published copy of it (event_instance.draft_json / published_json); the public site reads the
// published copy only. This file is pure (zod only) and V3 holds a byte-for-byte copy (src/lib/event-series/document.ts, kept by a test).
import { z } from "zod";

export const MAX_TALKS = 10;
export const MAX_POINTS = 5;
export const MAX_GALLERY_ITEMS = 300;
export const MAX_TRANSCRIPT = 300_000;
/** Path segments under /khoa-tu that are pages of their own, so no series or holding may take them. */
export const RESERVED_SLUGS: readonly string[] = ["xem-thu"];

export type EventSession = { label: string; date: string; start: string; end: string };
export type EventClip = { youtubeId: string; title: string };
export type EventQuote = { text: string; time: string };
export type EventTalk = {
	/** Stays with the talk for good: it ties the talk to the Pháp Âm post made from it. */
	key: string;
	title: string;
	speaker: string;
	/** https or /anh-goc/audio/…; empty until the sound is uploaded. */
	audioUrl: string;
	/** "mm:ss" or "h:mm:ss", or empty. */
	duration: string;
	/** The whole talk on YouTube: the 11-character id of the video, or empty. */
	videoId: string;
	/** "Tóm tắt 5 ý cốt lõi": plain text, at most MAX_POINTS. */
	points: string[];
	/** Plain text; a line may start with a time mark: "[12:30] …" or "12:30 …". */
	transcript: string;
	quotes: EventQuote[];
	clips: EventClip[];
};
export type EventGalleryItem = { mediaId: string; title: string; caption: string };
/** A calendar event or post that was there already: shown with the holding, never written to by it. */
export type EventLinked = { type: "event" | "post"; id: string };

export type EventDoc = {
	title: string;
	startDate: string;
	endDate: string;
	location: string;
	coverMediaId: string | null;
	/** Before. */
	eventCategoryId: string | null;
	description: string;
	introHtml: string;
	sessions: EventSession[];
	/** During. */
	talks: EventTalk[];
	/** After. */
	newsTitle: string;
	newsCategoryId: string | null;
	newsHtml: string;
	gallery: EventGalleryItem[];
	tags: string[];
	seoTitle: string;
	seoDescription: string;
	linked: EventLinked[];
};

const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const LENGTH = /^(\d{1,2}:)?[0-5]?\d:[0-5]\d$/;
const YOUTUBE = /^[A-Za-z0-9_-]{11}$/;
const AUDIO = /^(?!.*\/\.\.?(?:\/|$))(https:\/\/[^\s"'<>\\]+|\/anh-goc\/[^\s"'<>\\]+)$/;

/** A real day of the calendar (31/02 is not one). */
export const isDay = (value: string) => DATE.test(value) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;

const text = (max: number) => z.string().trim().max(max, `Tối đa ${max} ký tự.`);
const day = z.string().trim().refine(isDay, "Ngày chưa hợp lệ.");
const id = z.string().trim().max(120);

export const eventDocSchema = z
	.object({
		title: text(160).min(1, "Nhập tên kỳ."),
		startDate: day,
		endDate: day,
		location: text(200).default(""),
		coverMediaId: id.nullable().default(null),
		eventCategoryId: id.nullable().default(null),
		description: text(2000).default(""),
		introHtml: z.string().max(200_000, "Bài dẫn nhập quá dài.").default(""),
		sessions: z
			.array(
				z.object({
					label: text(60).default(""),
					date: day,
					start: z.string().trim().regex(CLOCK, "Giờ bắt đầu dạng 08:00."),
					end: z.union([z.literal(""), z.string().trim().regex(CLOCK, "Giờ kết thúc dạng 10:30.")]).default(""),
				}),
			)
			.max(12, "Tối đa 12 buổi.")
			.default([]),
		talks: z
			.array(
				z.object({
					key: z.string().regex(/^[a-z0-9-]{1,40}$/, "Mã pháp thoại không hợp lệ."),
					title: text(200).default(""),
					speaker: text(120).default(""),
					audioUrl: z.union([z.literal(""), z.string().trim().max(500).regex(AUDIO, "Địa chỉ tệp chưa đúng. Hãy tải tệp lên bằng nút ở trên, hoặc dán địa chỉ bắt đầu bằng https://.")]).default(""),
					duration: z.union([z.literal(""), z.string().trim().regex(LENGTH, "Ghi thời lượng theo phút và giây, ví dụ 45:30 hoặc 1:05:30.")]).default(""),
					videoId: z.union([z.literal(""), z.string().trim().regex(YOUTUBE, "Mã video YouTube không hợp lệ.")]).default(""),
					points: z.array(text(600)).max(MAX_POINTS, `Tối đa ${MAX_POINTS} ý.`).default([]),
					transcript: z.string().max(MAX_TRANSCRIPT, "Bản chép lời quá dài.").default(""),
					quotes: z.array(z.object({ text: text(600).min(1, "Nhập lời trích."), time: z.union([z.literal(""), z.string().trim().regex(LENGTH, "Ghi mốc giờ theo phút và giây, ví dụ 12:30.")]).default("") })).max(10, "Tối đa 10 lời trích.").default([]),
					clips: z.array(z.object({ youtubeId: z.string().trim().regex(YOUTUBE, "Mã video YouTube không hợp lệ."), title: text(200).default("") })).max(6, "Tối đa 6 clip.").default([]),
				}),
			)
			.max(MAX_TALKS, `Tối đa ${MAX_TALKS} bài pháp thoại.`)
			.default([]),
		newsTitle: text(200).default(""),
		newsCategoryId: id.nullable().default(null),
		newsHtml: z.string().max(400_000, "Bài tin quá dài.").default(""),
		gallery: z.array(z.object({ mediaId: id.min(1), title: text(200).default(""), caption: text(1000).default("") })).max(MAX_GALLERY_ITEMS, `Tối đa ${MAX_GALLERY_ITEMS} ảnh.`).default([]),
		tags: z.array(text(60).min(1)).max(20, "Tối đa 20 thẻ.").default([]),
		seoTitle: text(200).default(""),
		seoDescription: text(400).default(""),
		linked: z.array(z.object({ type: z.enum(["event", "post"]), id: id.min(1) })).max(30, "Tối đa 30 mục gắn sẵn.").default([]),
	})
	.superRefine((doc, ctx) => {
		const issue = (path: (string | number)[], message: string) => ctx.addIssue({ code: "custom", path, message });
		if (doc.endDate < doc.startDate) issue(["endDate"], "Ngày kết thúc không được trước ngày bắt đầu.");
		doc.sessions.forEach((session, i) => {
			if (session.date < doc.startDate || session.date > doc.endDate) issue(["sessions", i, "date"], "Buổi này nằm ngoài ngày của kỳ.");
			if (session.end && session.end <= session.start) issue(["sessions", i, "end"], "Giờ kết thúc phải sau giờ bắt đầu.");
		});
		if (new Set(doc.talks.map((talk) => talk.key)).size !== doc.talks.length) issue(["talks"], "Hai bài pháp thoại trùng mã.");
		if (new Set(doc.gallery.map((item) => item.mediaId)).size !== doc.gallery.length) issue(["gallery"], "Album có ảnh trùng.");
		if (doc.linked.filter((item) => item.type === "event").length > 1) issue(["linked"], "Chỉ gắn một sự kiện trong lịch.");
		if (new Set(doc.linked.map((item) => `${item.type}:${item.id}`)).size !== doc.linked.length) issue(["linked"], "Có mục gắn hai lần.");
	});

export const emptyTalk = (key: string): EventTalk => ({ key, title: "", speaker: "", audioUrl: "", duration: "", videoId: "", points: [], transcript: "", quotes: [], clips: [] });

export const emptyDoc = (title: string, startDate: string, endDate = startDate): EventDoc => ({
	title, startDate, endDate, location: "", coverMediaId: null, eventCategoryId: null, description: "", introHtml: "", sessions: [], talks: [],
	newsTitle: "", newsCategoryId: null, newsHtml: "", gallery: [], tags: [], seoTitle: "", seoDescription: "", linked: [],
});

// ------------------------------------------------------------------ reading what is stored, without ever failing

type Loose = Record<string, unknown>;
const obj = (value: unknown): Loose => (value && typeof value === "object" && !Array.isArray(value) ? (value as Loose) : {});
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const str = (value: unknown) => (typeof value === "string" ? value : "");
const only = (value: unknown, shape: RegExp) => (shape.test(str(value)) ? str(value) : "");
const orNull = (value: unknown) => str(value) || null;

/** The stored document with every wrong or missing part left empty; null when it has no title or no first day (nothing to show). */
export function readEventDoc(value: unknown): EventDoc | null {
	const raw = obj(typeof value === "string" ? parse(value) : value);
	const title = str(raw.title).trim();
	const startDate = str(raw.startDate);
	if (!title || !isDay(startDate)) return null;
	const endDate = isDay(str(raw.endDate)) && str(raw.endDate) >= startDate ? str(raw.endDate) : startDate;
	return {
		title, startDate, endDate,
		location: str(raw.location), coverMediaId: orNull(raw.coverMediaId), eventCategoryId: orNull(raw.eventCategoryId), description: str(raw.description), introHtml: str(raw.introHtml),
		sessions: list(raw.sessions).map(obj).filter((s) => isDay(str(s.date)) && CLOCK.test(str(s.start))).map((s) => ({ label: str(s.label), date: str(s.date), start: str(s.start), end: only(s.end, CLOCK) })),
		talks: list(raw.talks).map(obj).filter((t) => str(t.key)).slice(0, MAX_TALKS).map((t) => ({
			key: str(t.key), title: str(t.title), speaker: str(t.speaker), audioUrl: only(t.audioUrl, AUDIO), duration: only(t.duration, LENGTH), videoId: only(t.videoId, YOUTUBE),
			points: list(t.points).map(str).filter((p) => p.trim()).slice(0, MAX_POINTS), transcript: str(t.transcript),
			quotes: list(t.quotes).map(obj).filter((q) => str(q.text).trim()).map((q) => ({ text: str(q.text), time: only(q.time, LENGTH) })),
			clips: list(t.clips).map(obj).filter((c) => YOUTUBE.test(str(c.youtubeId))).map((c) => ({ youtubeId: str(c.youtubeId), title: str(c.title) })),
		})),
		newsTitle: str(raw.newsTitle), newsCategoryId: orNull(raw.newsCategoryId), newsHtml: str(raw.newsHtml),
		gallery: list(raw.gallery).map(obj).filter((g) => str(g.mediaId)).slice(0, MAX_GALLERY_ITEMS).map((g) => ({ mediaId: str(g.mediaId), title: str(g.title), caption: str(g.caption) })),
		tags: list(raw.tags).map(str).filter((t) => t.trim()), seoTitle: str(raw.seoTitle), seoDescription: str(raw.seoDescription),
		linked: list(raw.linked).map(obj).filter((l) => (l.type === "event" || l.type === "post") && str(l.id)).map((l) => ({ type: l.type as EventLinked["type"], id: str(l.id) })),
	};
}

function parse(value: string): unknown {
	try {
		return JSON.parse(value);
	} catch {
		return null;
	}
}

// ------------------------------------------------------------------ the transcript

export type TranscriptPart = { seconds: number | null; mark: string; text: string };

/** "1:02:03" or "02:03" in seconds; null for anything else. */
export function secondsOf(mark: string): number | null {
	if (!LENGTH.test(mark)) return null;
	return mark.split(":").reduce((sum, part) => sum * 60 + Number(part), 0);
}

const MARKED = /^\s*(?:\[((?:\d{1,2}:)?[0-5]?\d:[0-5]\d)\]|\(((?:\d{1,2}:)?[0-5]?\d:[0-5]\d)\)|((?:\d{1,2}:)?[0-5]?\d:[0-5]\d)(?=\s))\s*[-–—:]?\s*(.*)$/;

/** Paragraphs of a transcript: a line with a time mark starts one, a blank line ends one, other lines join the one before. */
export function transcriptParts(transcript: string): TranscriptPart[] {
	// The lines of a paragraph are joined once at the end: joining them one by one takes time by the square of the length.
	const parts: { mark: string; lines: string[] }[] = [];
	let open = false;
	// Every line end that "." does not match ends a line here, so MARKED never has to backtrack over one.
	for (const line of transcript.split(/\r\n?|[\n\u2028\u2029]/)) {
		if (!line.trim()) {
			open = false;
			continue;
		}
		const found = line.match(MARKED);
		if (found) {
			parts.push({ mark: found[1] ?? found[2] ?? found[3], lines: [found[4].trim()] });
			open = true;
		} else if (open) {
			parts[parts.length - 1].lines.push(line.trim());
		} else {
			parts.push({ mark: "", lines: [line.trim()] });
			open = true;
		}
	}
	return parts.map(({ mark, lines }) => ({ seconds: secondsOf(mark), mark, text: lines.join(" ").trim() })).filter((part) => part.text);
}

// ------------------------------------------------------------------ dates, and the words to share

const vn = (value: string) => value.split("-").reverse().join("/");
export const dateRange = (doc: Pick<EventDoc, "startDate" | "endDate">) => (doc.startDate === doc.endDate ? vn(doc.startDate) : `${vn(doc.startDate)} – ${vn(doc.endDate)}`);

/** "Vu Lan 2026" → "#VuLan2026": a tag without spaces, marks or signs. */
export function hashtagOf(tag: string): string {
	const words = tag.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").split(/[^A-Za-z0-9]+/).filter(Boolean);
	return words.length ? `#${words.map((word) => word[0].toUpperCase() + word.slice(1)).join("")}` : "";
}

/** The text the editors paste on Facebook with the link. */
export function shareText(doc: EventDoc, url: string): string {
	const points = doc.talks.flatMap((talk) => talk.points).slice(0, MAX_POINTS);
	return [
		doc.title,
		[dateRange(doc), doc.location].filter(Boolean).join(" · "),
		doc.description,
		points.map((point, i) => `${i + 1}. ${point}`).join("\n"),
		url,
		doc.tags.map(hashtagOf).filter(Boolean).join(" "),
	].filter(Boolean).join("\n\n");
}

export const publicPath = (seriesSlug: string, slug?: string) => `/khoa-tu/${seriesSlug}${slug ? `/${slug}` : ""}`;
