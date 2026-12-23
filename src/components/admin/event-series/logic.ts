// The pure parts of the "Dòng sự kiện và khóa tu" screens (no React, no request), so tests/unit can run them: what is sent of the form,
// where an error belongs, what a holding still lacks, what comes next, how two editors' work is joined, and the copy kept in the browser.
import { emptyTalk, eventDocSchema, MAX_POINTS, type EventDoc, type EventQuote, type EventSession, type EventTalk } from "@/libs/eventSeries/document";
import type { InstanceRow, InstanceStatus, Target } from "@/admin/eventSeries/types";
import { youtubeId } from "../content/editorLogic";

export type StageId = "truoc" | "trong" | "sau";
/** The blocks of the screen, in its order. */
export type PlaceId = "chung" | StageId | "gan" | "duyet";
export const PLACE_LABELS: Record<PlaceId, string> = { chung: "Thông tin chung", truoc: "Trước khóa tu", trong: "Trong khóa tu", sau: "Sau khóa tu", gan: "Mục có sẵn", duyet: "Duyệt và xuất bản" };

export const STATUS_LABELS: Record<InstanceStatus, string> = { draft: "Bản nháp", published: "Đang hiện trên trang", hidden: "Đã gỡ khỏi trang" };
export const STATUS_TONES: Record<InstanceStatus, "neutral" | "ok" | "warn"> = { draft: "neutral", published: "ok", hidden: "warn" };

const filled = (value: string) => value.trim() !== "";
/** HTML with something to read or look at in it (an emptied editor still gives "<p></p>"). */
export const hasContent = (html: string) => /<(img|iframe|audio|video|hr|figure)\b/i.test(html) || filled(html.replace(/<[^>]*>/g, "").replace(/&nbsp;|\u00a0/g, " "));

export const blankTalk = (talk: EventTalk) =>
	![talk.title, talk.speaker, talk.audioUrl, talk.duration, talk.transcript, ...talk.points].some(filled) && !talk.quotes.some((quote) => filled(quote.text) || filled(quote.time)) && talk.clips.length === 0 && !talk.videoId;
export const blankSession = (session: EventSession) => !filled(session.label) && !session.start && !session.end;
export const blankQuote = (quote: EventQuote) => !filled(quote.text) && !filled(quote.time);

/** A key no other talk has; it stays with the talk for good. */
export function newTalkKey(taken: readonly string[], random: () => number = Math.random): string {
	for (;;) {
		const key = `bai-${Math.floor(random() * 36 ** 6).toString(36).padStart(6, "0")}`;
		if (!taken.includes(key)) return key;
	}
}

// ------------------------------------------------------------------ the form and what is sent

/** The rows kept, and where each was in the form. */
function keep<T>(list: readonly T[], blank: (item: T) => boolean): { rows: T[]; from: number[] } {
	const from = list.flatMap((item, i) => (blank(item) ? [] : [i]));
	return { rows: from.map((i) => list[i]), from };
}

/**
 * The document as it is saved: rows left wholly empty are not sent, nor an editor's empty paragraph. `path` turns a path of the sent
 * document ("talks.0.quotes.1.text") into the path of the same thing in the form, whose empty rows are still on screen.
 */
export function toSend(form: EventDoc): { doc: EventDoc; path: (path: string) => string } {
	const sessions = keep(form.sessions, blankSession);
	const talks = keep(form.talks, blankTalk);
	const quotes = talks.rows.map((talk) => keep(talk.quotes, blankQuote));
	const points = talks.rows.map((talk) => keep(talk.points, (point) => !filled(point)));
	const doc: EventDoc = {
		...form,
		introHtml: hasContent(form.introHtml) ? form.introHtml : "",
		newsHtml: hasContent(form.newsHtml) ? form.newsHtml : "",
		sessions: sessions.rows,
		talks: talks.rows.map((talk, i) => ({ ...talk, videoId: withVideo(videoText(talk.videoId)) || talk.videoId, quotes: quotes[i].rows, points: points[i].rows })),
	};
	const path = (sent: string) => {
		const parts = sent.split(".");
		const at = Number(parts[1]);
		if (parts[0] === "sessions" && parts[1]) parts[1] = String(sessions.from[at] ?? at);
		if (parts[0] === "talks" && parts[1]) {
			const inner = Number(parts[3]);
			if (parts[2] === "quotes" && parts[3]) parts[3] = String(quotes[at]?.from[inner] ?? inner);
			if (parts[2] === "points" && parts[3]) parts[3] = String(points[at]?.from[inner] ?? inner);
			parts[1] = String(talks.from[at] ?? at);
		}
		return parts.join(".");
	};
	return { doc, path };
}

export const sameDoc = (a: EventDoc, b: EventDoc) => JSON.stringify(toSend(a).doc) === JSON.stringify(toSend(b).doc);

/** What is wrong in the form, by path of the form; the server checks the same schema again. */
export function checkForm(form: EventDoc): Record<string, string> {
	const { doc, path } = toSend(form);
	const result = eventDocSchema.safeParse(doc);
	const errors: Record<string, string> = {};
	if (!result.success) for (const issue of result.error.issues) errors[path(issue.path.join("."))] ??= issue.path[issue.path.length - 1] === "videoId" ? VIDEO_PROBLEM : issue.message;
	return errors;
}

/** The server's field errors by path of the form (it may name them "doc.title"). */
export function serverErrors(fields: Record<string, string>, path: (path: string) => string): Record<string, string> {
	return Object.fromEntries(Object.entries(fields).map(([key, message]) => [path(key.replace(/^doc\./, "")), message]));
}

const PLACE_OF: Record<string, PlaceId> = {
	title: "chung", startDate: "chung", endDate: "chung", slug: "chung",
	coverMediaId: "truoc", eventCategoryId: "truoc", location: "truoc", description: "truoc", introHtml: "truoc", sessions: "truoc",
	talks: "trong",
	newsTitle: "sau", newsCategoryId: "sau", newsHtml: "sau", gallery: "sau", tags: "sau", seoTitle: "sau", seoDescription: "sau",
	linked: "gan",
};

const ROW: Record<string, string> = { sessions: "buổi", talks: "bài", gallery: "ảnh", tags: "thẻ", linked: "mục", quotes: "lời trích", points: "ý", clips: "clip" };

/** Where an error is, in words: "Trước khóa tu, buổi 2", "Trong khóa tu, bài 1, lời trích 2". */
export function placeOf(path: string): { place: PlaceId; label: string } {
	const parts = path.split(".");
	const place = PLACE_OF[parts[0]] ?? "duyet";
	const rows = parts.flatMap((part, i) => (i > 0 && /^\d+$/.test(part) && ROW[parts[i - 1]] ? [`${ROW[parts[i - 1]]} ${Number(part) + 1}`] : []));
	return { place, label: [PLACE_LABELS[place], ...rows].join(", ") };
}

/** The fields from the top of the screen to its foot; those of a talk after those of the holding. */
const ON_SCREEN = [
	"title", "startDate", "endDate", "slug", "eventCategoryId", "location", "description", "sessions", "coverMediaId", "introHtml",
	"talks", "newsTitle", "newsCategoryId", "newsHtml", "gallery", "tags", "seoTitle", "seoDescription", "linked",
];
const IN_TALK = ["title", "speaker", "audioUrl", "duration", "videoId", "transcript", "points", "quotes", "clips"];

/** Which of two paths comes first on the screen, for sort(). */
export function screenOrder(a: string, b: string): number {
	const rank = (path: string) => path.split(".").map((part, i) => (/^\d+$/.test(part) ? Number(part) : (i === 0 ? ON_SCREEN : IN_TALK).indexOf(part)));
	const [one, two] = [rank(a), rank(b)];
	for (let i = 0; i < Math.max(one.length, two.length); i++) if (one[i] !== two[i]) return (one[i] ?? -1) - (two[i] ?? -1);
	return 0;
}

/** The error after `last` going down the screen, or the first one again; null when there is none. */
export function nextError(paths: readonly string[], last: string): string | null {
	const down = [...paths].sort(screenOrder);
	return (last ? down.find((path) => screenOrder(path, last) > 0) : undefined) ?? down[0] ?? null;
}

// ------------------------------------------------------------------ dates

/** A new first day: a one-day holding stays one day long and its sessions go along; otherwise only an end before the start is moved. */
export function withStartDate(form: EventDoc, startDate: string): EventDoc {
	if (!startDate) return { ...form, startDate };
	if (form.startDate === form.endDate) return { ...form, startDate, endDate: startDate, sessions: form.sessions.map((session) => ({ ...session, date: startDate })) };
	return { ...form, startDate, endDate: form.endDate < startDate ? startDate : form.endDate };
}

/** A new last day; when that makes the holding one day long, its sessions are on that day. */
export function withEndDate(form: EventDoc, endDate: string): EventDoc {
	return { ...form, endDate, sessions: endDate === form.startDate ? form.sessions.map((session) => ({ ...session, date: endDate })) : form.sessions };
}

/** The last day of a holding that starts on `startDate` and lasts as long as `like` did. */
export function lastDayLike(startDate: string, like: { startDate: string; endDate: string } | undefined): string {
	if (!startDate || !like) return startDate;
	return new Date(Date.parse(startDate) + Date.parse(like.endDate) - Date.parse(like.startDate)).toISOString().slice(0, 10);
}

// ------------------------------------------------------------------ what is there, what is missing, what comes next

/** `must`: needed before publishing makes sense; the others are only good to have. `name` is the thing itself, for lists in a sentence. */
export type Missing = { text: string; path: string; name: string; must: boolean };
/** "ready": all that is needed is there, something good to have is not. */
export type StageReport = { state: "empty" | "partial" | "ready" | "done"; missing: Missing[] };

export function stageReport(form: EventDoc, stage: StageId): StageReport {
	const { doc, path } = toSend(form);
	const missing: Missing[] = [];
	let some = false;
	const want = (there: boolean, must: boolean, name: string, text: string, at: string) => {
		some ||= there;
		if (!there) missing.push({ text, path: path(at), name, must });
	};
	if (stage === "truoc") {
		// A calendar event that was there already keeps its own kind and hours.
		const event = doc.linked.some((item) => item.type === "event");
		if (!event) want(!!doc.eventCategoryId, false, "loại sự kiện", "Chọn loại sự kiện", "eventCategoryId");
		want(filled(doc.location), true, "địa điểm", "Nhập địa điểm", "location");
		want(filled(doc.description), true, "thông báo", "Viết thông báo", "description");
		want(doc.sessions.length > 0, !event, "giờ", "Thêm buổi có giờ", "sessions");
		// A session row that is there and empty is the one to fill.
		if (form.sessions.length) for (const item of missing) if (item.path === "sessions") item.path = "sessions.0.start";
		want(!!doc.coverMediaId, false, "ảnh bìa", "Chọn ảnh bìa", "coverMediaId");
	} else if (stage === "trong") {
		if (doc.talks.length === 0) missing.push({ name: "bài pháp thoại", must: true, ...(form.talks.length ? { text: "Nhập tên bài pháp thoại", path: "talks.0.title" } : { text: "Thêm bài pháp thoại", path: "talks" }) });
		doc.talks.forEach((talk, i) => {
			const say = (text: string) => (doc.talks.length > 1 ? `Bài ${i + 1}: ${text[0].toLowerCase()}${text.slice(1)}` : text);
			some = true;
			want(filled(talk.title), true, "tên bài", say("Nhập tên bài"), `talks.${i}.title`);
			want(!!talk.audioUrl, true, "tệp âm thanh", say("Tải tệp âm thanh"), `talks.${i}.audioUrl`);
			want(filled(talk.speaker), false, "người giảng", say("Nhập người giảng"), `talks.${i}.speaker`);
			want(talk.points.length > 0, false, "5 ý tóm tắt", say("Viết 5 ý tóm tắt"), `talks.${i}.points`);
			want(filled(talk.transcript), false, "bản chép lời", say("Dán bản chép lời"), `talks.${i}.transcript`);
		});
	} else if (!doc.newsHtml && !doc.gallery.length) {
		want(false, true, "bài tin hoặc ảnh", "Viết bài tin hoặc thêm ảnh", "newsHtml");
	} else {
		// The post is not made without its category.
		want(!!doc.newsCategoryId, true, "chuyên mục bài tin", "Chọn chuyên mục bài tin", "newsCategoryId");
		want(!!doc.newsHtml, false, "bài tin", "Viết bài tin", "newsHtml");
		want(doc.gallery.length > 0, false, "ảnh trong album", "Thêm ảnh vào album", "gallery");
	}
	return { state: !some ? "empty" : missing.some((item) => item.must) ? "partial" : missing.length ? "ready" : "done", missing };
}

export type Step = { text: string; path: string | null; place: PlaceId; /** What could still be added, once all that is needed is there. */ later: string[] };

/** The one thing to do now. Before the retreat only its announcement counts; afterwards the talks, the news and the pictures come first. */
export function nextStep(form: EventDoc, now: { today: string; dirty: boolean; status: InstanceStatus; hasChanges: boolean }): Step {
	const stages: StageId[] = now.today < form.startDate ? ["truoc"] : now.today <= form.endDate ? ["truoc", "trong"] : ["trong", "sau", "truoc"];
	const missing = stages.flatMap((place) => stageReport(form, place).missing.map((item) => ({ ...item, place })));
	const first = missing.find((item) => item.must);
	if (first) return { text: first.text, path: first.path, place: first.place, later: [] };
	const later = [...new Set(missing.map((item) => item.name))];
	if (now.status !== "published") return { text: "Gửi link xem thử, rồi bấm Xuất bản", path: null, place: "duyet", later };
	if (now.dirty || now.hasChanges) return { text: "Xuất bản lại để đưa phần vừa sửa lên trang", path: null, place: "duyet", later };
	return { text: "", path: null, place: "duyet", later };
}

/** "a, b và c". */
const listed = (names: readonly string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} và ${names[names.length - 1]}`);
const lacking = (names: readonly string[]) => (names.length ? `Còn thiếu: ${names.join(", ")}.` : "");

/** What a visitor would miss most; publishing without it is possible, but asked about first. */
export const publishLacks = (form: EventDoc) => stageReport(form, "truoc").missing.filter((item) => item.must);

export type PlanLine = { label: string; text: string; missing: string; made: boolean };

/** What pressing "Xuất bản" will put where, said before it is pressed: only what is there, and what is not. */
export function publishPlan(form: EventDoc): PlanLine[] {
	const { doc } = toSend(form);
	const event = doc.linked.some((item) => item.type === "event");
	const lacks = lacking(publishLacks(form).map((item) => item.name));
	const has = ["ngày", doc.sessions.length ? "giờ" : "", filled(doc.location) ? "địa điểm" : "", filled(doc.description) ? "thông báo" : ""].filter(Boolean);
	const sounds = doc.talks.filter((talk) => talk.audioUrl).length;
	const silent = doc.talks.length - sounds;
	const news = [doc.newsHtml ? "bài tin" : "", doc.gallery.length ? `album ${doc.gallery.length} ảnh` : ""].filter(Boolean);
	const page = [filled(doc.description) ? "thông báo" : "", doc.introHtml ? "bài dẫn nhập" : "", doc.talks.length ? `${doc.talks.length} bài pháp thoại` : "", ...news, doc.linked.length ? `${doc.linked.length} mục có sẵn` : ""].filter(Boolean);
	return [
		event
			? { label: "Lịch tu học", text: "Dùng sự kiện đã gắn sẵn, không đổi nội dung sự kiện đó.", missing: "", made: true }
			: { label: "Lịch tu học", text: has.length > 1 ? `Một sự kiện với ${listed(has)}.` : "Một sự kiện chỉ có ngày.", missing: lacks, made: true },
		{
			label: "Dòng Chảy Hoằng Pháp",
			text: news.length ? `Một bài gồm ${listed(news)}.` : "Chưa có bài tin hay ảnh nên chưa đăng gì ở đây.",
			missing: news.length && !doc.newsCategoryId ? lacking(["chuyên mục bài tin"]) : "",
			made: news.length > 0,
		},
		{
			label: "Trí Tuệ Phật Pháp",
			text: sounds ? `${sounds} bài Pháp Âm.${silent ? ` ${silent} bài chưa có âm thanh chỉ hiện ở trang của kỳ.` : ""}` : "Chưa có tệp âm thanh nên chưa đăng gì ở đây.",
			missing: "",
			made: sounds > 0,
		},
		{ label: "Trang của kỳ", text: `${page.length ? `Gồm ${listed(page)}.` : "Mới có tên kỳ và ngày."} Nằm trong dòng thời gian qua các năm.`, missing: event ? lacks : "", made: true },
	];
}

export const ACTION_LABELS: Record<Target["action"], string> = { created: "Vừa tạo", updated: "Vừa cập nhật", unchanged: "Không đổi", linked: "Gắn sẵn", hidden: "Đang ẩn", kept_hidden: "Chưa lên trang" };

/** What to know before pressing "Xuất bản": the records somebody changed on their own screens, as they stand now. */
export function publishWarnings(targets: Target[]): { title: string; label: string; adminPath: string; text: string }[] {
	return targets.flatMap(({ title, label, adminPath, action, editedElsewhere }) => {
		if (action === "kept_hidden") return [{ title, label, adminPath, text: "đang ẩn hoặc hẹn giờ ở màn khác. Xuất bản kỳ cập nhật nội dung nhưng không đổi trạng thái của mục này. Muốn hiện ngay, hãy mở mục này và xuất bản ở đó." }];
		if (action === "hidden" && editedElsewhere) return [{ title, label, adminPath, text: "đã được sửa ở màn khác trong lúc ẩn. Xuất bản sẽ đưa cả phần sửa đó lên trang. Hãy xem lại trước." }];
		return [];
	});
}

/** The same two things, said of a record in the list of results. */
export function targetNote(item: Target, published: boolean): string {
	if (item.action === "kept_hidden") return "Đang ẩn hoặc hẹn giờ ở màn khác, xuất bản kỳ không đổi trạng thái của mục này.";
	if (!item.editedElsewhere) return "";
	return published ? "Phần sửa ở màn khác trong lúc ẩn đã lên trang." : "Đã được sửa ở màn khác trong lúc ẩn.";
}

// ------------------------------------------------------------------ two people on one holding

const KEY_LABELS: Record<keyof EventDoc, string> = {
	title: "tên kỳ", startDate: "ngày bắt đầu", endDate: "ngày kết thúc", location: "địa điểm", coverMediaId: "ảnh bìa", eventCategoryId: "loại sự kiện", description: "thông báo", introHtml: "bài dẫn nhập",
	sessions: "các buổi", talks: "pháp thoại", newsTitle: "tên bài tin", newsCategoryId: "chuyên mục", newsHtml: "bài tin", gallery: "album ảnh", tags: "thẻ", seoTitle: "tiêu đề tìm kiếm", seoDescription: "mô tả tìm kiếm", linked: "mục gắn sẵn",
};

export function changedKeys(a: EventDoc, b: EventDoc): (keyof EventDoc)[] {
	const [one, two] = [toSend(a).doc, toSend(b).doc];
	return (Object.keys(KEY_LABELS) as (keyof EventDoc)[]).filter((key) => JSON.stringify(one[key]) !== JSON.stringify(two[key]));
}
export const keyLabels = (keys: readonly (keyof EventDoc)[]) => keys.map((key) => KEY_LABELS[key]).join(", ");

/**
 * `theirs` with every part I changed since `base`; `both` are the parts the two of us changed differently (mine is kept). `held` is that base
 * as the server stored it: it trims texts and cleans the HTML, which must not look like somebody's change.
 */
export function mergeDocs(base: EventDoc, mine: EventDoc, theirs: EventDoc, held = base): { doc: EventDoc; both: (keyof EventDoc)[] } {
	const my = changedKeys(base, mine);
	const other = changedKeys(held, theirs);
	const differ = changedKeys(mine, theirs);
	return { doc: { ...theirs, ...Object.fromEntries(my.map((key) => [key, mine[key]])) }, both: my.filter((key) => other.includes(key) && differ.includes(key)) };
}

// ------------------------------------------------------------------ the copy kept in this browser

/** `base` is what the server held when the typing began, so what was typed can be joined with something saved since. */
export type LocalCopy = { base: EventDoc; doc: EventDoc; savedAt: number };
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export const copyKey = (id: string) => `tq-kt-draft:${id}`;

export function readCopy(store: Store, id: string): LocalCopy | null {
	try {
		const value = JSON.parse(store.getItem(copyKey(id)) ?? "null") as LocalCopy | null;
		if (!value || !Array.isArray(value.doc?.talks) || !Array.isArray(value.base?.talks) || typeof value.savedAt !== "number") return null;
		// A copy from before a talk had all the fields of today: the missing ones are empty, in the order the others are compared in.
		const whole = (doc: EventDoc): EventDoc => ({ ...doc, talks: doc.talks.map((talk) => ({ ...emptyTalk(talk.key), ...talk })) });
		return { ...value, base: whole(value.base), doc: whole(value.doc) };
	} catch {
		return null;
	}
}

/** False when the browser would not keep it (storage full or blocked): the screen then says so. */
export function writeCopy(store: Store, id: string, copy: LocalCopy): boolean {
	try {
		store.setItem(copyKey(id), JSON.stringify(copy));
		return true;
	} catch {
		return false;
	}
}

export function clearCopy(store: Store, id: string): void {
	try {
		store.removeItem(copyKey(id));
	} catch {
		// Nothing to clear.
	}
}

// ------------------------------------------------------------------ small things

/** The list with a removed item back at its place (last, when the list got shorter meanwhile). */
export const putBack = <T>(list: readonly T[], index: number, item: T): T[] => [...list.slice(0, index), item, ...list.slice(index)];

/** The five boxes: always MAX_POINTS of them. */
export const pointBoxes = (points: readonly string[]) => Array.from({ length: MAX_POINTS }, (_, i) => points[i] ?? "");

/** Suggested points put in: over everything, or only into the boxes still empty. */
export function withSuggested(points: readonly string[], suggested: readonly string[], mode: "all" | "blanks"): string[] {
	if (mode === "all") return pointBoxes(suggested);
	const rest = [...suggested];
	return pointBoxes(points).map((point) => (filled(point) ? point : (rest.shift() ?? "")));
}

/** The video of a pasted YouTube address; null while the address is not whole (a bare code is not taken, it could be any word). */
export const clipOf = (value: string) => (/youtu/i.test(value) ? (youtubeId(value) ?? value.match(/youtube\.com\/(?:video|v)\/([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/)?.[1] ?? null) : null);

export const VIDEO_PROBLEM = "Chưa nhận ra đường dẫn YouTube. Hãy chép lại đường dẫn từ nút Chia sẻ của video, hoặc xóa trống ô này.";
/**
 * What the form holds for the box "Video cả bài trên YouTube": the code of the video, or the text that is no address yet, behind a "?". No
 * code has that sign, so such a text counts as unsaved, is kept in the browser's copy and is refused by the check of the form: it can
 * neither be saved nor be lost, wherever the person goes from there.
 */
export const withVideo = (typed: string): string => clipOf(typed) ?? (filled(typed) ? `?${typed}` : "");
/** While somebody types: the text as it is, even a whole address, so that the box does not go from under their hands. toSend reads it. */
export const typedVideo = (typed: string): string => (filled(typed) ? `?${typed}` : "");
/** The text to show in the box; empty when there is a video, or nothing. */
export const videoText = (videoId: string): string => (videoId.startsWith("?") ? videoId.slice(1) : "");

/** Tags typed with commas between them, added after those there: no repeat (whatever the capitals), at most 20. */
export function withTags(tags: readonly string[], typed: string): string[] {
	const out = [...tags];
	for (const tag of typed.split(/[,;\n]/).map((part) => part.trim().replace(/^#+/, "").replace(/\s+/g, " "))) if (tag && out.length < 20 && !out.some((one) => one.toLowerCase() === tag.toLowerCase())) out.push(tag);
	return out;
}

export const facebookShareUrl = (url: string) => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;

/** The holdings by year, newest first (years and holdings alike). */
export function byYear(rows: readonly InstanceRow[]): { year: string; rows: InstanceRow[] }[] {
	const years = new Map<string, InstanceRow[]>();
	for (const row of [...rows].sort((a, b) => b.startDate.localeCompare(a.startDate))) years.set(row.startDate.slice(0, 4), [...(years.get(row.startDate.slice(0, 4)) ?? []), row]);
	return [...years].map(([year, list]) => ({ year, rows: list }));
}
