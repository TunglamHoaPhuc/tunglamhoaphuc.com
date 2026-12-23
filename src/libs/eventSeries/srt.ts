// RV-33: the subtitles (.srt) of a talk for YouTube, made from its transcript with time marks. Pure. Only the marks are real times: inside a
// marked paragraph the time is shared by the length of the words. Marks that cannot be right give a reason and no file.
import { secondsOf, transcriptParts } from "./document";

/** `note`: what to look at again though the file was made; empty when there is nothing. */
export type Srt = { ok: true; text: string; cues: number; note: string } | { ok: false; reason: string };

/** The longest line, and with two of them the longest subtitle. */
const LINE = 42;
/** Characters read aloud in a second, a little slower than usual speech: only for an end nobody wrote down. */
const SPEED = 14;
/** A last subtitle shorter than this takes words from the one before it. */
const SHORT = 20;
/** Characters in a second that nobody says or reads: a mark before or after such a stretch is wrong. */
const RUSHED = 40;

/** One stretch of time: from its mark to the next one. */
type Span = { start: number; mark: string; texts: string[] };

const SENTENCE = /[.!?…]["'”’)\]]*$/;
const PHRASE = /[,;:–—]["'”’)\]]*$/;

/** A line that starts with a time, however it is written: "[75:30]", "00:01.500", "[12:30]". */
const TIMED = /^\s*[[(]?(\d{1,3}:\d{1,2}(?::\d{1,2})?(?:[.,]\d+)?)(?![\d:.,]*\d)[\])]?\s*[-–—:]?\s*(.*)$/;

/** A mark the reader of the transcript would take for spoken words, or would drop, or null: the times after it would all be wrong. */
function strayMark(transcript: string): string | null {
	const lines = transcript.split(/\r\n?|[\n\u2028\u2029]/);
	for (const [i, line] of lines.entries()) {
		const found = line.match(TIMED);
		if (!found) continue;
		if (secondsOf(found[1]) === null) return `Mốc [${found[1]}] chưa đúng dạng. Hãy ghi như [12:30], từ 60 phút trở lên như [1:12:30], rồi bấm lại.`;
		// Alone at the very end it only closes the talk.
		if (!found[2] && !lines[i + 1]?.trim() && lines.slice(i + 1).some((next) => next.trim())) return `Mốc [${found[1]}] đứng một mình, sau nó là dòng trống. Hãy bỏ dòng trống để mốc đi liền với đoạn của nó, rồi bấm lại.`;
	}
	return null;
}

/** The words on one line of text: no control signs, no arrow of the format, and no word longer than a line. */
function wordsOf(texts: readonly string[]): string[] {
	const text = texts
		.join(" ")
		.normalize("NFC")
		// eslint-disable-next-line no-control-regex
		.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
		.replace(/-{2,}>/g, "→");
	return text.split(/\s+/).filter(Boolean).flatMap((word) => (word.length <= LINE ? [word] : (word.match(new RegExp(`.{1,${LINE / 2}}`, "gu")) ?? [])));
}

/** Where the words that fit into two lines from `from` on end (at least one word further). */
function fits(words: readonly string[], from: number): number {
	let at = from;
	for (let line = 0; line < 2; line++) for (let room = LINE; at < words.length && words[at].length <= room; at++) room -= words[at].length + 1;
	return at;
}

const size = (words: readonly string[], from: number, to: number) => {
	let sum = to - from - 1;
	for (let i = from; i < to; i++) sum += words[i].length;
	return sum;
};

/** One line, or two as even as they can be. */
function linesOf(words: readonly string[]): string[] {
	const all = size(words, 0, words.length);
	if (all <= LINE) return [words.join(" ")];
	let best = 1;
	let least = Infinity;
	for (let i = 1, first = -1; i < words.length; i++) {
		first += words[i - 1].length + 1;
		const longer = Math.max(first, all - first - 1);
		if (longer < least) [best, least] = [i, longer];
	}
	return [words.slice(0, best).join(" "), words.slice(best).join(" ")];
}

/** The subtitles of a stretch: each ends with a sentence if one ends in it, else with a phrase, else where the two lines are full. */
function split(words: readonly string[]): string[][] {
	const out: string[][] = [];
	for (let from = 0; from < words.length; ) {
		const full = fits(words, from);
		let to = full;
		if (full < words.length) {
			const length = size(words, from, full);
			const last = (end: RegExp, least: number) => {
				for (let i = full; i > from; i--) if (end.test(words[i - 1]) && size(words, from, i) >= length * least) return i;
				return 0;
			};
			to = last(SENTENCE, 0.25) || last(PHRASE, 0.4);
			if (!to) {
				to = full;
				// Few words left after this one: both get about half.
				if (fits(words, full) === words.length && size(words, full, words.length) < SHORT) while (to - 1 > from && size(words, from, to) > size(words, to, words.length)) to--;
			}
		}
		out.push(words.slice(from, to));
		from = to;
	}
	return out;
}

function clock(ms: number): string {
	const two = (value: number) => String(Math.floor(value)).padStart(2, "0");
	return `${two(ms / 3_600_000)}:${two((ms / 60_000) % 60)}:${two((ms / 1000) % 60)},${String(ms % 1000).padStart(3, "0")}`;
}

/**
 * The file for a transcript and the length of the talk ("45:30", or empty).
 * - A paragraph without a mark belongs to the marked one before it.
 * - Words before the first mark run from 0:00 to that mark; when the first mark is 0:00 itself they go with its paragraph.
 * - The last paragraph ends with the talk. When the length is not known, or leaves it no time, its end is guessed from the speed of
 *   reading and `note` says so: a mark past the end means that the mark or the length is wrong.
 */
export function srtOf(transcript: string, duration: string): Srt {
	const parts = transcriptParts(transcript);
	if (!parts.length) return { ok: false, reason: "Chưa có bản chép lời để làm phụ đề." };
	const stray = strayMark(transcript);
	if (stray) return { ok: false, reason: stray };
	const lead: string[] = [];
	const spans: Span[] = [];
	for (const { seconds, mark, text } of parts) {
		const before = spans[spans.length - 1];
		if (seconds === null) {
			(before?.texts ?? lead).push(text);
			continue;
		}
		const start = seconds * 1000;
		if (before && start === before.start) return { ok: false, reason: `Mốc [${mark}] trùng giờ với mốc [${before.mark}] ở ngay trước. Hãy sửa hoặc bỏ một mốc rồi bấm lại.` };
		if (before && start < before.start) return { ok: false, reason: `Mốc [${mark}] sớm hơn mốc [${before.mark}] ở ngay trước. Hãy sửa cho các mốc tăng dần rồi bấm lại.` };
		spans.push({ start, mark, texts: [text] });
	}
	if (!spans.length) return { ok: false, reason: "Bản chép lời chưa có mốc giờ. Hãy đặt mốc ở đầu đoạn, ví dụ [12:30], rồi bấm lại." };
	if (lead.length) {
		if (spans[0].start > 0) spans.unshift({ start: 0, mark: "", texts: lead });
		else spans[0].texts.unshift(...lead);
	}

	const total = (secondsOf(duration.trim()) ?? 0) * 1000;
	let note = "";
	const blocks: string[] = [];
	for (const [i, { start, mark, texts }] of spans.entries()) {
		const cues = split(wordsOf(texts));
		if (!cues.length) continue;
		const lengths = cues.map((words) => size(words, 0, words.length));
		const all = lengths.reduce((sum, length) => sum + length, 0);
		let end = spans[i + 1]?.start ?? total;
		if (i === spans.length - 1 && end - start < cues.length) {
			end = start + Math.max(1000, Math.ceil((all / SPEED) * 1000));
			note = total ? `Mốc cuối [${mark}] không nằm trong thời lượng ${duration.trim()} của bài. Hãy kiểm lại mốc và thời lượng. Giờ kết thúc đoạn cuối đang là ước lượng.` : "Chưa có thời lượng của bài nên giờ kết thúc đoạn cuối là ước lượng.";
		}
		// A thousand subtitles in a second: no player shows them, and there is no time left to give each its own.
		if (end - start < cues.length) return { ok: false, reason: `${mark ? `Đoạn ở mốc [${mark}]` : "Đoạn trước mốc đầu tiên"} có quá nhiều chữ so với thời gian đến mốc sau. Hãy kiểm lại hai mốc này rồi bấm lại.` };
		if (all * 1000 > RUSHED * (end - start)) note ||= `${mark ? `Đoạn ở mốc [${mark}]` : "Đoạn trước mốc đầu tiên"} có quá nhiều chữ so với thời gian của nó, phụ đề sẽ chạy rất nhanh. Hãy kiểm lại mốc này và mốc sau.`;
		let from = start;
		let done = 0;
		cues.forEach((words, k) => {
			done += lengths[k];
			// At least a millisecond each, and as much left for those that follow.
			const to = Math.min(Math.max(start + Math.round(((end - start) * done) / all), from + 1), end - (cues.length - 1 - k));
			blocks.push(`${blocks.length + 1}\r\n${clock(from)} --> ${clock(to)}\r\n${linesOf(words).join("\r\n")}\r\n`);
			from = to;
		});
	}
	if (!blocks.length) return { ok: false, reason: "Chưa có bản chép lời để làm phụ đề." };
	return { ok: true, text: blocks.join("\r\n"), cues: blocks.length, note };
}
