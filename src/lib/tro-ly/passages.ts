// Tìm đoạn văn của chùa trả lời được một câu hỏi (RV-03.4). Chạy hoàn toàn ở máy chủ, không gọi AI: kho chữ của trang được cắt thành
// đoạn ngắn, chấm điểm kiểu BM25 theo từ và theo cặp từ liền nhau ("quy y", "niệm Phật"), rồi chỉ lấy những đoạn nói đúng phần lớn điều
// được hỏi. Câu hỏi không có đoạn nào đạt thì trợ lý không được gọi.
import { bare } from "@/lib/tlhp-content/normalize";
import { hasMarks, wordKeys } from "@/lib/vi-words";
import type { SearchItem } from "@/lib/v3-search";
import type { SearchText } from "@/lib/v3-search-text";

export type Passage = { href: string; title: string; date: string; section: string; text: string };
export type Found = { passages: Passage[]; /** Phần của câu hỏi (0 đến 1) mà đoạn tốt nhất nói tới. */ cover: number };

/** Độ dài một đoạn (ký tự): đủ một ý, và năm đoạn vẫn ngắn để mô hình đọc nhanh. */
const PASSAGE_CHARS = 700;
const MIN_CHARS = 40;
export const MAX_PASSAGES = 5;
const PER_PAGE = 2;
/** Dưới mức này thì coi như trang chưa có bài nói về điều được hỏi (chọn bằng bộ câu thử trên dữ liệu thật). */
export const MIN_COVER = 0.62;

/** Trang Giới thiệu và Tông Chỉ viết để giải thích, tin hằng ngày chỉ nhắc tới: cùng điểm thì trang giải thích đứng trước. */
const EXPLAINING = new Set(["gioi-thieu", "tong-chi-tu-hoc"]);

// Từ chỉ để hỏi hay nối câu, không nói lên điều được hỏi.
const STOP_WORDS =
	"là gì của và có không được cho khi các những một về với như thế nào làm sao tại vì ở đâu ai thì mà để ra vào này đó kia ấy bao nhiêu lâu mấy giờ xin hỏi con em tôi mình bạn thầy ơi ạ hãy hay hoặc cần phải muốn nên bị bởi do từ đến tới trong ngoài trên dưới rất sẽ đã đang cũng chỉ còn lại nếu thật xem biết nói kể giúp nhờ dạ vâng quý vị cách việc điều người ý nghĩa giải thích hôm nay bây gồm diễn bao";
const STOP_MARKED = new Set(wordKeys(STOP_WORDS));
// Gõ không dấu thì chỉ bỏ những từ mà bản không dấu không trùng một từ hay gặp trong bài ("từ" trùng "tu", "đang" trùng "đảng").
const STOP_BARE = new Set("la gi cua va co khong duoc cho khi cac nhung mot nhu the nao lam sao tai vi o dau ai thi ma de xin hoi con em toi minh ban oi a hay hoac can phai muon nen bao nhieu may gio nay kia rat se cung chi neu gom".split(" "));

type Mode = "marked" | "bare";
const termsOf = (text: string, mode: Mode): string[] => (mode === "marked" ? wordKeys(text) : bare(text).split(" ").filter(Boolean));

/** Cắt thân bài thành đoạn theo dòng; dòng dài hơn một đoạn thì cắt ở cuối câu. */
export function splitPassages(body: string, size = PASSAGE_CHARS): string[] {
	const pieces = body.split("\n").flatMap((line) => (line.length <= size ? [line] : (line.match(new RegExp(`[\\s\\S]{1,${size}}(?:[.!?…;:](?=\\s|$)|$)|[\\s\\S]{1,${size}}(?=\\s|$)|[\\s\\S]{1,${size}}`, "g")) ?? [])));
	const out: string[] = [];
	for (const piece of pieces.map((text) => text.trim()).filter(Boolean)) {
		const last = out[out.length - 1];
		if (last !== undefined && last.length + piece.length + 1 <= size) out[out.length - 1] = `${last}\n${piece}`;
		else out.push(piece);
	}
	return out;
}

/** Mọi đoạn của các trang có trong chỉ mục; hai trang chép cùng một đoạn (nhiều tôn tượng chung một bài) thì giữ trang đầu. */
export function buildPassages(index: SearchItem[], texts: SearchText[]): Passage[] {
	const byHref = new Map(index.map((item) => [item.href, item]));
	const seen = new Set<string>();
	const out: Passage[] = [];
	for (const { href, body } of texts) {
		const item = byHref.get(href);
		if (!item) continue;
		for (const text of splitPassages(body)) {
			const key = bare(text);
			if (key.length < MIN_CHARS || seen.has(key)) continue;
			seen.add(key);
			out.push({ href, title: item.title, date: item.date, section: item.section, text });
		}
	}
	return out;
}

/** Chỉ các đoạn của trang còn trong chỉ mục hiện tại: kho chữ làm mới chậm hơn chỉ mục, bài vừa gỡ thì không được dẫn nữa. */
export function stillShown(found: Found, index: SearchItem[]): Found {
	const shown = new Set(index.map((item) => item.href));
	return { ...found, passages: found.passages.filter((passage) => shown.has(passage.href)) };
}

type Index = { lengths: number[]; average: number; postings: Map<string, Map<number, number>> };

function indexOf(passages: Passage[], mode: Mode): Index {
	const postings: Index["postings"] = new Map();
	const add = (term: string, at: number, weight: number) => {
		let row = postings.get(term);
		if (!row) postings.set(term, (row = new Map()));
		row.set(at, (row.get(at) ?? 0) + weight);
	};
	const lengths = passages.map((passage, at) => {
		const body = termsOf(passage.text, mode);
		const title = termsOf(passage.title, mode);
		for (const [terms, weight] of [[body, 1], [title, 2]] as const) {
			terms.forEach((term, i) => {
				add(term, at, weight);
				if (i > 0) add(`${terms[i - 1]} ${term}`, at, weight);
			});
		}
		return body.length + title.length;
	});
	return { lengths, average: lengths.reduce((sum, n) => sum + n, 0) / Math.max(1, lengths.length), postings };
}

/** Bộ tìm đoạn trên một kho chữ; mỗi cách gõ (có dấu, không dấu) dựng chỉ mục một lần, khi có câu hỏi đầu tiên cần nó. */
export function createFinder(passages: Passage[]): (question: string) => Found {
	const indexes = new Map<Mode, Index>();
	return (question) => {
		const mode: Mode = hasMarks(question) ? "marked" : "bare";
		const stop = mode === "marked" ? STOP_MARKED : STOP_BARE;
		const words = termsOf(question, mode);
		// Từ đơn và cặp từ liền nhau; cặp có một từ bị bỏ thì không tính.
		const singles = new Set<string>();
		const pairs = new Set<string>();
		words.forEach((word, i) => {
			if (stop.has(word)) return;
			singles.add(word);
			if (i > 0 && !stop.has(words[i - 1])) pairs.add(`${words[i - 1]} ${word}`);
		});
		if (!singles.size || !passages.length) return { passages: [], cover: 0 };
		let index = indexes.get(mode);
		if (!index) indexes.set(mode, (index = indexOf(passages, mode)));

		const { postings, lengths, average } = index;
		const scores = new Map<number, number>();
		/** Phần của câu hỏi mà mỗi đoạn nói tới: từ đơn tính theo độ hiếm, cặp từ tính đều nhau. */
		const cover = new Map<number, number>();
		const run = (terms: Set<string>, weight: number, share: number, byRarity: boolean) => {
			const idf = new Map([...terms].map((term) => [term, Math.log(1 + (passages.length - (postings.get(term)?.size ?? 0) + 0.5) / ((postings.get(term)?.size ?? 0) + 0.5))]));
			const whole = byRarity ? [...idf.values()].reduce((sum, value) => sum + value, 0) : terms.size;
			for (const [term, rarity] of idf) {
				for (const [at, count] of postings.get(term) ?? []) {
					const norm = 1.2 * (0.25 + (0.75 * lengths[at]) / average);
					scores.set(at, (scores.get(at) ?? 0) + (weight * rarity * count * 2.2) / (count + norm));
					cover.set(at, (cover.get(at) ?? 0) + (share * (byRarity ? rarity : 1)) / whole);
				}
			}
		};
		run(singles, 1, pairs.size ? 0.6 : 1, true);
		if (pairs.size) run(pairs, 1.5, 0.4, false);
		for (const [at, score] of scores) if (EXPLAINING.has(passages[at].section)) scores.set(at, score * 1.3);
		const ranked = [...scores].sort((a, b) => b[1] - a[1] || passages[b[0]].date.localeCompare(passages[a[0]].date));
		const best = ranked[0]?.[1] ?? 0;
		const pages = new Map<string, number>();
		const picked: number[] = [];
		for (const [at, score] of ranked) {
			if (picked.length >= MAX_PASSAGES || score < best * 0.45) break;
			// Đoạn đưa cho mô hình phải tự nó nói tới phần đáng kể của câu hỏi.
			if ((cover.get(at) ?? 0) < MIN_COVER * 0.6) continue;
			const { href } = passages[at];
			if ((pages.get(href) ?? 0) >= PER_PAGE) continue;
			pages.set(href, (pages.get(href) ?? 0) + 1);
			picked.push(at);
		}
		const top = Math.max(0, ...picked.map((at) => cover.get(at) ?? 0));
		return { passages: top >= MIN_COVER ? picked.map((at) => passages[at]) : [], cover: top };
	};
}
