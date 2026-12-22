// What a holding writes into the records it makes (RV-33): the calendar event, the Dòng Chảy post and one Pháp Âm post per talk with sound.
// Pure: the document in, field values out. Every word a person typed goes into HTML escaped.
import { dateRange, transcriptParts, type EventDoc, type EventTalk } from "../../libs/eventSeries/document";

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ENTITIES[char]);

const paragraphs = (value: string) =>
	value
		.split(/\n+/)
		.map((line) => line.trim())
		.filter(Boolean)
		.map((line) => `<p>${escapeHtml(line)}</p>`)
		.join("");

/** The length the event form allows for the label of a time. */
const MAX_LABEL = 60;

/** "Tụng kinh", "08:00 – 10:30"; with the day in the label when the holding lasts several. */
export function timesOf(doc: EventDoc): { label: string; time: string }[] {
	const several = doc.startDate !== doc.endDate;
	return doc.sessions.map((session) => {
		const day = session.date.slice(5).split("-").reverse().join("/");
		const label = !several ? session.label : session.label ? `${session.label.slice(0, MAX_LABEL - day.length - 3)} (${day})` : day;
		return { label, time: session.end ? `${session.start} – ${session.end}` : session.start };
	});
}

export const eventFields = (doc: EventDoc) => ({
	title: doc.title,
	startDate: doc.startDate,
	endDate: doc.endDate,
	times: timesOf(doc),
	location: doc.location,
	description: doc.description,
	imageMediaId: doc.coverMediaId,
	categoryId: doc.eventCategoryId,
});

/** The date of the posts: the last day of the holding, today while that is still to come. */
export const postDate = (doc: EventDoc, today: string) => (doc.endDate < today ? doc.endDate : today);

const cardPicture = (doc: EventDoc) => doc.coverMediaId ?? doc.gallery[0]?.mediaId ?? null;

export const hasNews = (doc: EventDoc) => doc.newsHtml !== "" || doc.gallery.length > 0;

export const newsFields = (doc: EventDoc, today: string) => ({
	title: doc.newsTitle || doc.title,
	categoryId: doc.newsCategoryId,
	publishedDate: postDate(doc, today),
	thumbnailMediaId: cardPicture(doc),
	summary: doc.description,
	contentHtml: doc.newsHtml || paragraphs(doc.description),
});

/** The body of a Pháp Âm post: the main points, the quotes, then the transcript with its time marks. */
export function talkHtml(talk: EventTalk): string {
	const points = talk.points.filter((point) => point.trim());
	const transcript = transcriptParts(talk.transcript);
	return [
		points.length ? `<h2>Ý chính</h2><ol>${points.map((point) => `<li>${escapeHtml(point)}</li>`).join("")}</ol>` : "",
		talk.quotes.length ? `<h2>Lời trích</h2>${talk.quotes.map((quote) => `<blockquote><p>${escapeHtml(quote.text)}${quote.time ? ` (${escapeHtml(quote.time)})` : ""}</p></blockquote>`).join("")}` : "",
		transcript.length ? `<h2>Bản chép lời</h2>${transcript.map((part) => `<p>${part.mark ? `<strong>${escapeHtml(part.mark)}</strong> ` : ""}${escapeHtml(part.text)}</p>`).join("")}` : "",
	].join("");
}

export const talkFields = (doc: EventDoc, talk: EventTalk, categoryId: string, today: string) => ({
	title: talk.title || `Pháp thoại: ${doc.title}`,
	categoryId,
	author: talk.speaker,
	publishedDate: postDate(doc, today),
	thumbnailMediaId: cardPicture(doc),
	summary: talk.points.find((point) => point.trim()) ?? (doc.description || [doc.title, dateRange(doc)].join(", ")),
	extra: { audioUrl: talk.audioUrl, ...(talk.duration ? { duration: talk.duration } : {}) },
	contentHtml: talkHtml(talk),
});
