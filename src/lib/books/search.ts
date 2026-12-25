// RV-24.6: tìm trong một sách, có dấu hoặc không dấu. Chạy ở máy chủ (route /api/public/sach/[slug]/tim), trình duyệt chỉ nhận các đoạn trích.
//   - gõ không dấu ("bo de tam"): so theo chữ đã bỏ dấu;
//   - gõ có dấu ("bồ đề tâm"): so đúng dấu trước; không thấy thì so theo chữ đã bỏ dấu, để gõ thiếu một dấu vẫn tìm được.
// Từ khóa phải bắt đầu ở đầu một từ ("vu" không khớp "nhu"), như ô tìm của trang danh sách.
import type { BookChapter } from "@/lib/books/chapters";
import { decodeHtmlEntities } from "@/lib/html-entities";

export type ChapterText = { href: string; title: string; volume: string; text: string };
export type BookHit = { href: string; title: string; volume: string; count: number; before: string; match: string; after: string };
export type BookSearch = { q: string; hits: BookHit[]; /** Số chương có từ khóa; `hits` dừng ở MAX_HITS. */ total: number };

export const MIN_Q = 2;
export const MAX_Q = 80;
export const MAX_HITS = 40;
const AROUND = 70;

const MARKS = /[\u0300-\u036f]/g;
const squeeze = (value: string) => value.normalize("NFC").replace(MARKS, "").replace(/\s+/g, " ").trim();

/** Chữ thường bỏ dấu, dài đúng bằng chuỗi vào (đã qua `squeeze`): vị trí tìm được cũng là vị trí trong chữ gốc. */
export function foldSame(value: string): string {
	const fold = (s: string) => s.normalize("NFD").replace(MARKS, "").replace(/[đĐ]/g, "d").toLowerCase();
	const whole = fold(value);
	if (whole.length === value.length) return whole;
	return value.split("").map((char) => fold(char).charAt(0) || char).join("");
}
const lowerSame = (value: string): string => {
	const whole = value.toLowerCase();
	return whole.length === value.length ? whole : value.split("").map((char) => char.toLowerCase().charAt(0) || char).join("");
};

export const cleanQuery = (value: string | null | undefined) => squeeze((value ?? "").replace(/[\u0000-\u001f\u007f]/g, " ")).slice(0, MAX_Q).trim();

const LETTER = /[\p{L}\p{N}]/u;
/** Các chỗ `needle` đứng ở đầu một từ. */
function places(text: string, needle: string): number[] {
	const found: number[] = [];
	for (let at = text.indexOf(needle); at >= 0; at = text.indexOf(needle, at + needle.length)) if (at === 0 || !LETTER.test(text[at - 1])) found.push(at);
	return found;
}

function hitsOf(chapters: readonly ChapterText[], q: string, form: (value: string) => string): BookHit[] {
	const needle = form(q);
	return chapters.flatMap(({ href, title, volume, text }) => {
		const source = squeeze(text);
		const found = places(form(source), needle);
		// Từ khóa chỉ có ở tên chương: vẫn là một kết quả, đoạn trích là chính tên chương.
		if (!found.length) {
			const name = squeeze(title);
			const [at] = places(form(name), needle);
			return at === undefined ? [] : [{ href, title, volume, count: 1, before: name.slice(0, at), match: name.slice(at, at + needle.length), after: name.slice(at + needle.length) }];
		}
		const [at] = found;
		const end = at + needle.length;
		// Cắt đoạn trích ở khoảng trắng, không cắt giữa chữ.
		const from = at <= AROUND ? 0 : source.indexOf(" ", at - AROUND) + 1;
		const to = source.length - end <= AROUND ? source.length : source.lastIndexOf(" ", end + AROUND);
		return [{ href, title, volume, count: found.length, before: `${from > 0 ? "… " : ""}${source.slice(Math.min(from, at), at)}`, match: source.slice(at, end), after: `${source.slice(end, Math.max(to, end))}${to < source.length ? " …" : ""}` }];
	});
}

export function searchBook(chapters: readonly ChapterText[], query: string): BookSearch {
	const q = cleanQuery(query);
	if (q.length < MIN_Q) return { q, hits: [], total: 0 };
	const exact = lowerSame(q) === foldSame(q) ? [] : hitsOf(chapters, q, lowerSame);
	const hits = exact.length ? exact : hitsOf(chapters, q, foldSame);
	return { q, hits: hits.slice(0, MAX_HITS), total: hits.length };
}

/** Chữ của một chương đóng gói, tên chương và tên đoạn đứng trước lời văn. */
export function packagedText(chapter: BookChapter | null): string {
	if (!chapter) return "";
	return [chapter.title, chapter.quoteHeader, chapter.introSummary, ...chapter.sections.flatMap((section) => [section.title, section.content])].filter(Boolean).join(" \n");
}

/** Thẻ nằm trong dòng chữ: có thể đứng giữa một từ ("<strong>N</strong>hững"), nên bỏ đi mà không thêm khoảng trắng. */
const INLINE_TAG = /<\/?(?:a|b|strong|i|em|u|s|del|strike|sub|sup|span|mark|small)(?:\s[^>]*)?>/gi;
/** Chữ của một chương HTML: bỏ thẻ, giải mã ký tự. */
export const htmlText = (html: string): string => decodeHtmlEntities(html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ").replace(INLINE_TAG, "").replace(/<[^>]*>/g, " "));
