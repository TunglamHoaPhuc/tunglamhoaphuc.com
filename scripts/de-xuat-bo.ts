// npx tsx scripts/de-xuat-bo.ts [--snapshot=<thư mục>] [--no-write]
//
// Đề xuất gom các bài của section tri-tue-phat-phap thành bộ (series). CHỈ ĐỌC dữ liệu (data/snapshot/posts.json), không
// chạm D1 hay R2. Ghi hai tệp để chủ dự án duyệt, sửa:
//   tasks/de-xuat-bo-bai.md    bảng đề xuất, bài lẻ không gom
//   tasks/de-xuat-bo-bai.json  [{ title, slug, section, kind, confidence, parts: [{ postId, position }] }] cho bước ghi sau khi duyệt
// (bước ghi vào D1 không nằm ở đây). confidence trong JSON: "high" | "medium" | "low".
//
// Cách nhận ra một bộ:
//   1. Dấu hiệu nhiều phần trong tiêu đề: "Phần I/II/1/2", "Tập", "Kỳ", "Bài 1", "Số 3", "(1/4)", "(P1)", "Phần cuối".
//      Hai bài cùng loại (âm thanh, video, bài viết, sách) có thân tiêu đề (phần còn lại sau khi bỏ dấu hiệu) giống nhau
//      hoặc cái này nằm trọn trong cái kia (từ 3 từ trở lên) thì vào một bộ, xếp theo số phần.
//   2. Không có dấu hiệu: cùng một tiêu đề lặp lại, hoặc cùng đoạn đầu trước dấu "–", ":", "|" (cùng loại), xếp theo ngày.
//   3. Ngày gần nhau chỉ là gợi ý phụ: nâng, hạ mức tin cậy, ghi chú, không tự tạo bộ.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const SECTION = "tri-tue-phat-phap";

export type Kind = "book" | "article" | "audio" | "video";
export type Confidence = "high" | "medium" | "low";

/** Phần của một bản ghi bài mà script cần. */
export type PostInput = {
	id: string;
	title: string;
	/** YYYY-MM-DD */
	date: string;
	subCategory?: string;
	hasSourceBook?: boolean;
};

export type Marker = { start: number; end: number; num: number; total?: number; label: string };

export type Member = { id: string; title: string; date: string; position: number; marker: string };

export type Proposal = {
	title: string;
	slug: string;
	section: string;
	kind: Kind;
	confidence: Confidence;
	parts: { postId: string; position: number }[];
	/** Chỉ cho bảng markdown, không vào JSON. */
	how: "dau-hieu" | "tieu-de-lap" | "dau-chung";
	reasons: string[];
	members: Member[];
};

export type Loner = { id: string; title: string; date: string; kind: Kind; note: string };

/** Loại bài, theo đúng quy tắc mediaTypeOf của V3 (src/lib/wisdom.ts) suy từ chuyên mục. */
export function kindOf(post: Pick<PostInput, "subCategory" | "hasSourceBook">): Kind {
	const sub = post.subCategory ?? "";
	if (post.hasSourceBook) return "book";
	if (sub.includes("video")) return "video";
	if (sub.includes("phap-am")) return "audio";
	if (sub.includes("an-pham-sach")) return "book";
	return "article";
}

const KIND_NAMES: Record<Kind, string> = { book: "Sách", article: "Bài viết", audio: "Pháp âm", video: "Video" };

/**
 * Bỏ dấu, hạ chữ thường, mỗi ký tự thành đúng một ký tự (độ dài không đổi) để vị trí trong bản gấp khớp bản gốc.
 * Chữ toán học in đậm (𝐃ạ) cũng về chữ thường thường.
 */
export function foldTitle(text: string): string {
	let out = "";
	for (const ch of text.normalize("NFC")) {
		const low = ch.toLowerCase();
		if (low === "đ") {
			out += "d";
			continue;
		}
		const base = (low.normalize("NFKD")[0] ?? low).toLowerCase();
		let piece = /[a-z0-9]/.test(base) ? base : /\s/.test(low) ? " " : low;
		if (ch.length === 2 && !/[a-z0-9]/.test(base)) piece = " ";
		// Ký tự ngoài BMP chiếm hai đơn vị trong chuỗi JS: giữ độ dài bằng cách thêm một ký tự đệm.
		out += ch.length === 2 ? piece + (piece === " " ? " " : "_") : piece;
	}
	return out;
}

const ROMAN: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12 };

/** Các dấu hiệu nhiều phần trong một tiêu đề (đã gấp). Theo thứ tự xuất hiện. */
export function findMarkers(folded: string): Marker[] {
	const found: Marker[] = [];
	const taken = (start: number, end: number) => found.some((m) => start < m.end && end > m.start);
	const add = (m: Marker) => {
		if (!taken(m.start, m.end)) found.push(m);
	};
	const num = (text: string): number | null => {
		if (/^\d+(\.\d+)?$/.test(text)) return Number(text);
		return ROMAN[text] ?? null;
	};

	// (1/4): có ngoặc, để khỏi nhầm với ngày 08/02.
	for (const m of folded.matchAll(/\(\s*(\d{1,2})\s*\/\s*(\d{1,2})\s*\)/g)) {
		const n = Number(m[1]);
		const total = Number(m[2]);
		if (n >= 1 && n <= total && total <= 40) add({ start: m.index, end: m.index + m[0].length, num: n, total, label: `(${n}/${total})` });
	}
	// (P1), P2
	for (const m of folded.matchAll(/(?<![a-z0-9])\(?p\s?(\d{1,2})\)?(?![a-z0-9])/g)) {
		add({ start: m.index, end: m.index + m[0].length, num: Number(m[1]), label: `P${m[1]}` });
	}
	// Phần cuối, Tập cuối
	for (const m of folded.matchAll(/(?<![a-z0-9])(phan|tap|ky|bai)\s+cuoi(?![a-z0-9])/g)) {
		add({ start: m.index, end: m.index + m[0].length, num: Number.POSITIVE_INFINITY, label: `${m[1]} cuối` });
	}
	// Phần 1, Phần II, Tập 3, Kỳ I, Bài 2, Số 10, Phần 1.2
	for (const m of folded.matchAll(/(?<![a-z0-9])(phan|tap|ky|chuong|buoi|ep|bai|so)\s*(?:thu\s*)?(\d+(?:\.\d+)?|[ivx]{1,5})(?![a-z0-9])/g)) {
		const word = m[1];
		const value = m[2];
		const isRoman = /^[ivx]+$/.test(value);
		if (isRoman && !["phan", "tap", "ky", "chuong"].includes(word)) continue;
		// "Phần v" thường là chữ thường lẫn vào câu; chỉ nhận số La Mã khi viết từ I đến X trong dấu hiệu rõ.
		const n = num(value);
		if (n === null) continue;
		add({ start: m.index, end: m.index + m[0].length, num: n, label: `${word} ${value}` });
	}
	return found.sort((a, b) => a.start - b.start);
}

const NOISE_TAIL = /\s*\|?\s*tung lam hoa phuc\s*$/;

/** Cắt chuỗi gốc theo các đoạn dấu hiệu (kể cả ngoặc bao quanh), trả các đoạn thân còn lại. */
export function bodyPieces(raw: string, folded: string, markers: Marker[]): string[] {
	const cuts: [number, number][] = markers.map((m) => {
		let { start, end } = m;
		while (start > 0 && /[([]/.test(raw[start - 1])) start -= 1;
		while (end < raw.length && /[)\]]/.test(raw[end])) end += 1;
		return [start, end];
	});
	const pieces: string[] = [];
	let at = 0;
	for (const [s, e] of cuts) {
		pieces.push(raw.slice(at, s));
		at = e;
	}
	pieces.push(raw.slice(at));
	void folded;
	return pieces.map(tidyPiece).filter((p) => p !== "");
}

/** Gọn một đoạn tiêu đề để hiển thị: bỏ ngoặc kép, dấu câu thừa ở hai đầu, đuôi "| Tùng Lâm Hòa Phúc". */
export function tidyPiece(text: string): string {
	let out = text.replace(/\s+/g, " ").trim();
	const folded = foldTitle(out);
	const tail = NOISE_TAIL.exec(folded);
	if (tail) out = out.slice(0, tail.index).trim();
	out = out.replace(/^[\s"'“”‘’«»\-–—:;,.|…!?()[\]/\\]+/u, "").replace(/[\s"'“”‘’«»\-–—:;,.|…!?([\]/\\]+$/u, "");
	// Dấu ngoặc đóng lẻ ở cuối
	out = out.replace(/\s*\)\s*$/, (m) => (out.includes("(") ? m : "")).trim();
	return out.trim();
}

/** Các từ của một đoạn (đã gấp), bỏ ký tự lạ. */
export function tokensOf(text: string): string[] {
	return foldTitle(text)
		.replace(/_/g, " ")
		.replace(/\(video\)/g, " ")
		.replace(/[^a-z0-9\s]/g, " ")
		.split(/\s+/)
		.filter(Boolean);
}

export function keyOf(text: string): string {
	return tokensOf(text).join(" ");
}

export function slugify(text: string): string {
	let slug = "";
	for (const word of keyOf(text).split(" ").filter(Boolean)) {
		const next = slug ? `${slug}-${word}` : word;
		if (next.length > 70) break;
		slug = next;
	}
	return slug || "bo-bai";
}

/** Chữ HOA toàn bộ thì hạ về dạng viết hoa chữ đầu mỗi từ để tên bộ dễ đọc. */
function displayCase(text: string): string {
	const letters = [...text].filter((c) => c.toLowerCase() !== c.toUpperCase());
	if (letters.length < 4) return text;
	const upper = letters.filter((c) => c === c.toUpperCase()).length;
	if (upper / letters.length < 0.8) return text;
	return text
		.toLowerCase()
		.replace(/(^|[\s(“"'–-])(\p{L})/gu, (_m, pre: string, ch: string) => pre + ch.toUpperCase());
}

type Prepared = {
	post: PostInput;
	kind: Kind;
	raw: string;
	folded: string;
	markers: Marker[];
	pieces: string[];
	keys: string[];
	/** Khóa đầy đủ của tiêu đề, cho so trùng tiêu đề. */
	fullKey: string;
	/** Đoạn dùng làm tên bộ (ưu tiên đoạn trước dấu hiệu). */
	nameCandidate: string;
};

function prepare(post: PostInput): Prepared {
	const raw = post.title.replace(/\s+/g, " ").trim();
	const folded = foldTitle(raw);
	const markers = findMarkers(folded).map((m) => ({ ...m, label: raw.slice(m.start, m.end).replace(/^[([]+|[)\]]+$/g, "") }));
	const pieces = markers.length ? bodyPieces(raw, folded, markers) : [tidyPiece(raw)].filter(Boolean);
	const keys = pieces.map(keyOf).filter((k) => k.split(" ").filter(Boolean).length >= 2);
	const first = pieces.find((p) => tokensOf(p).length >= 2) ?? pieces[0] ?? raw;
	return { post, kind: kindOf(post), raw, folded, markers, pieces, keys, fullKey: keyOf(tidyPiece(raw)), nameCandidate: first };
}

function tokenSubset(small: string, big: string): boolean {
	const bigSet = new Set(big.split(" "));
	return small.split(" ").every((t) => bigSet.has(t));
}

/** Hai khóa thân tiêu đề nối nhau: bằng nhau, hoặc cái ngắn (≥3 từ) nằm trọn trong cái dài. */
function keysLink(a: string, b: string): "exact" | "contain" | null {
	if (a === b) return "exact";
	const [small, big] = a.length <= b.length ? [a, b] : [b, a];
	if (small.split(" ").length >= 3 && tokenSubset(small, big)) return "contain";
	return null;
}

function dayNumber(date: string): number {
	return Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
}

function spanDays(dates: string[]): number {
	const days = dates.map(dayNumber);
	return Math.max(...days) - Math.min(...days);
}

function vnDate(date: string): string {
	const [y, m, d] = date.split("-");
	return `${d}/${m}/${y}`;
}

const rank: Record<Confidence, number> = { low: 0, medium: 1, high: 2 };
const cap = (current: Confidence, max: Confidence): Confidence => (rank[current] > rank[max] ? max : current);

class UnionFind {
	private parent: number[];
	constructor(size: number) {
		this.parent = Array.from({ length: size }, (_v, i) => i);
	}
	find(i: number): number {
		while (this.parent[i] !== i) {
			this.parent[i] = this.parent[this.parent[i]];
			i = this.parent[i];
		}
		return i;
	}
	union(a: number, b: number) {
		this.parent[this.find(a)] = this.find(b);
	}
}

function groupsOf(count: number, uf: UnionFind): number[][] {
	const map = new Map<number, number[]>();
	for (let i = 0; i < count; i++) {
		const root = uf.find(i);
		map.set(root, [...(map.get(root) ?? []), i]);
	}
	return [...map.values()];
}

function byDateThenId(a: Prepared, b: Prepared): number {
	return a.post.date.localeCompare(b.post.date) || a.post.id.localeCompare(b.post.id, "en", { numeric: true });
}

/** Đặt tên, slug, xếp thứ tự rồi tính mức tin cậy cho một nhóm đã chọn. */
function buildProposal(members: Prepared[], how: Proposal["how"], extra: { title?: string; reasons: string[]; confidence: Confidence; numbered: boolean }): Omit<Proposal, "slug"> {
	const sorted = [...members].sort((a, b) => {
		if (extra.numbered) {
			const na = a.markers[0]?.num ?? 0;
			const nb = b.markers[0]?.num ?? 0;
			if (na !== nb) return na - nb;
		}
		return byDateThenId(a, b);
	});
	const kind = sorted[0].kind;
	const candidates = sorted.map((m) => m.nameCandidate).sort((a, b) => tokensOf(a).length - tokensOf(b).length);
	const title = displayCase(extra.title ?? candidates[0]);
	const memberRows: Member[] = sorted.map((m, i) => ({
		id: m.post.id,
		title: m.raw,
		date: m.post.date,
		position: i + 1,
		marker: m.markers[0]?.label ?? "",
	}));
	return {
		title,
		section: SECTION,
		kind,
		confidence: extra.confidence,
		parts: memberRows.map((m) => ({ postId: m.id, position: m.position })),
		how,
		reasons: extra.reasons,
		members: memberRows,
	};
}

/** Quét cả danh sách bài, trả các bộ đề xuất và các bài lẻ. Thuần túy: không đọc tệp, không ghi gì. */
export function proposeSeries(posts: PostInput[]): { series: Proposal[]; loners: Loner[] } {
	const prepared = posts.map(prepare);
	const used = new Set<string>();
	const proposals: Omit<Proposal, "slug">[] = [];

	// 1. Dấu hiệu nhiều phần
	const marked = prepared.filter((p) => p.markers.length > 0 && p.keys.length > 0);
	const uf = new UnionFind(marked.length);
	const linkKind = new Map<string, "exact" | "contain">();
	for (let i = 0; i < marked.length; i++) {
		for (let j = i + 1; j < marked.length; j++) {
			if (marked[i].kind !== marked[j].kind) continue;
			let best: "exact" | "contain" | null = null;
			for (const a of marked[i].keys) {
				for (const b of marked[j].keys) {
					const link = keysLink(a, b);
					if (link === "exact") best = "exact";
					else if (link === "contain" && best === null) best = "contain";
				}
			}
			if (best) {
				uf.union(i, j);
				linkKind.set(`${i}:${j}`, best);
			}
		}
	}
	for (const idx of groupsOf(marked.length, uf)) {
		if (idx.length < 2) continue;
		const members = idx.map((i) => marked[i]);
		const reasons: string[] = [];
		let confidence: Confidence = "high";

		const sharedKey = members[0].keys.find((k) => members.every((m) => m.keys.includes(k)));
		const exact = sharedKey !== undefined;
		reasons.push(
			exact ? `Cả ${members.length} bài có dấu hiệu nhiều phần (${members.map((m) => m.markers[0].label).join(", ")}) và cùng thân tiêu đề "${sharedKey}".` : `Các bài có dấu hiệu nhiều phần (${members.map((m) => m.markers[0].label).join(", ")}); thân tiêu đề không giống hệt, chỉ chứa nhau.`,
		);
		if (!exact) confidence = cap(confidence, "medium");

		const nums = members.map((m) => m.markers[0].num);
		const finite = nums.filter((n) => Number.isFinite(n));
		const hasLast = nums.some((n) => !Number.isFinite(n));
		const distinct = new Set(nums);
		if (distinct.size < nums.length) {
			const dupNums = [...distinct].filter((n) => nums.filter((x) => x === n).length > 1);
			const dupTitlesEqual = dupNums.every((n) => {
				const same = members.filter((m) => m.markers[0].num === n);
				return same.every((m) => m.fullKey === same[0].fullKey);
			});
			reasons.push(`Số phần bị trùng (${dupNums.map((n) => (Number.isFinite(n) ? n : "cuối")).join(", ")}): ${dupTitlesEqual ? "các bài trùng có cùng tiêu đề, nhiều khả năng đăng lặp, cần chọn giữ một" : "các bài trùng có tiêu đề khác nhau, có thể không cùng một bộ"}.`);
			confidence = cap(confidence, dupTitlesEqual ? "medium" : "low");
		}
		const ints = finite.filter((n) => Number.isInteger(n));
		const fractional = finite.length !== ints.length;
		const sortedInts = [...new Set(ints)].sort((a, b) => a - b);
		const consecutive = sortedInts.length > 0 && sortedInts[0] === 1 && sortedInts.every((n, i) => n === i + 1);
		if (fractional || (!consecutive && !hasLast)) {
			reasons.push(fractional ? "Có số phần dạng thập phân." : `Số phần không liền từ 1 (có ${sortedInts.join(", ")}), có thể thiếu phần chưa đăng hoặc thuộc bộ khác.`);
			confidence = cap(confidence, "medium");
		} else if (!consecutive) {
			reasons.push("Có phần cuối nhưng các số phần trước đó không liền từ 1.");
			confidence = cap(confidence, "medium");
		}
		const total = members.map((m) => m.markers[0].total).find((t) => t !== undefined);
		if (total !== undefined && total !== members.length) {
			reasons.push(`Dấu hiệu ghi tổng ${total} phần, nhưng chỉ tìm thấy ${members.length} bài.`);
			confidence = cap(confidence, "medium");
		}

		const short = sharedKey !== undefined && sharedKey.split(" ").length < 3;
		if (short) {
			reasons.push("Thân tiêu đề rất ngắn nên dễ gom nhầm.");
			confidence = cap(confidence, members.length === 2 ? "low" : "medium");
		}

		const span = spanDays(members.map((m) => m.post.date));
		if (span === 0) reasons.push("Đăng cùng một ngày.");
		else if (span <= 30) reasons.push(`Ngày đăng cách nhau tối đa ${span} ngày.`);
		else {
			reasons.push(`Ngày đăng cách nhau ${span} ngày (${vnDate(members.map((m) => m.post.date).sort()[0])} đến ${vnDate(members.map((m) => m.post.date).sort().at(-1) ?? "")}).`);
			confidence = cap(confidence, span > 400 ? "low" : "medium");
		}

		proposals.push(buildProposal(members, "dau-hieu", { reasons, confidence, numbered: true }));
		for (const m of members) used.add(m.post.id);
	}

	// 2. Cùng một tiêu đề lặp lại (bài không có dấu hiệu, cùng loại)
	const free = () => prepared.filter((p) => !used.has(p.post.id));
	const byTitle = new Map<string, Prepared[]>();
	for (const p of free()) {
		if (p.markers.length > 0 || tokensOf(p.raw).length < 2) continue;
		const k = `${p.kind}|${p.fullKey}`;
		byTitle.set(k, [...(byTitle.get(k) ?? []), p]);
	}
	for (const members of byTitle.values()) {
		if (members.length < 2) continue;
		const group = [...members];
		const reasons = [`${members.length} bài cùng loại ${KIND_NAMES[members[0].kind]} có cùng tiêu đề ("${members[0].fullKey}"), không có dấu hiệu số phần.`];
		// Bài có tiêu đề bắt đầu bằng tiêu đề này (ví dụ "Lời Thầy….Tình người Việt !") đi theo.
		const baseKey = members[0].fullKey;
		if (baseKey.split(" ").length >= 2) {
			for (const p of free()) {
				if (group.includes(p) || p.kind !== members[0].kind || p.markers.length > 0) continue;
				if (p.fullKey.startsWith(`${baseKey} `)) {
					group.push(p);
					reasons.push(`Thêm "${p.raw}" vì tiêu đề bắt đầu bằng "${baseKey}".`);
				}
			}
		}
		const span = spanDays(group.map((m) => m.post.date));
		let confidence: Confidence;
		if (span <= 30) {
			confidence = "medium";
			reasons.push(span === 0 ? "Đăng cùng một ngày." : `Đăng liên tiếp trong ${span} ngày, giống một loạt bài.`);
		} else {
			confidence = "low";
			reasons.push(`Ngày đăng cách nhau ${span} ngày: có thể là bài đăng lặp chứ không phải một bộ.`);
		}
		if (group.length === 2 && baseKey.split(" ").length <= 3) confidence = cap(confidence, "low");
		proposals.push(buildProposal(group, "tieu-de-lap", { reasons, confidence, numbered: false }));
		for (const m of group) used.add(m.post.id);
	}

	// 3. Cùng đoạn đầu trước dấu ngắt ("Kinh Pháp Cú – Phẩm Song Yếu", "Kinh Pháp Cú – Phẩm Không Phóng Dật")
	const byPrefix = new Map<string, Prepared[]>();
	for (const p of free()) {
		if (p.markers.length > 0) continue;
		const cut = /\s[–—-]\s|\s?:\s|\s?\|\s/.exec(p.raw);
		if (!cut) continue;
		const prefix = tidyPiece(p.raw.slice(0, cut.index));
		const k = keyOf(prefix);
		if (k.split(" ").length < 2) continue;
		const mapKey = `${p.kind}|${k}`;
		byPrefix.set(mapKey, [...(byPrefix.get(mapKey) ?? []), p]);
	}
	for (const members of byPrefix.values()) {
		if (members.length < 2) continue;
		const prefix = tidyPiece(members[0].raw.slice(0, /\s[–—-]\s|\s?:\s|\s?\|\s/.exec(members[0].raw)?.index ?? 0));
		const span = spanDays(members.map((m) => m.post.date));
		const reasons = [`${members.length} bài cùng loại ${KIND_NAMES[members[0].kind]} cùng mở đầu bằng "${prefix}" trước dấu ngắt.`];
		let confidence: Confidence = "medium";
		if (span <= 30) reasons.push(span === 0 ? "Đăng cùng một ngày." : `Đăng trong ${span} ngày.`);
		else {
			reasons.push(`Ngày đăng cách nhau ${span} ngày.`);
			confidence = "low";
		}
		proposals.push(buildProposal(members, "dau-chung", { title: prefix, reasons, confidence, numbered: false }));
		for (const m of members) used.add(m.post.id);
	}

	// Slug duy nhất trong section
	const slugs = new Set<string>();
	const series: Proposal[] = proposals.map((p) => {
		const base = slugify(p.title);
		let slug = base;
		for (let n = 2; slugs.has(slug); n++) slug = `${base}-${n}`;
		slugs.add(slug);
		return { ...p, slug };
	});
	series.sort((a, b) => rank[b.confidence] - rank[a.confidence] || a.title.localeCompare(b.title, "vi"));

	// Bài lẻ, kèm ghi chú
	const leftover = prepared.filter((p) => !used.has(p.post.id));
	const sameDay = new Map<string, number>();
	for (const p of leftover) sameDay.set(`${p.kind}|${p.post.date}`, (sameDay.get(`${p.kind}|${p.post.date}`) ?? 0) + 1);
	const loners: Loner[] = leftover
		.sort(byDateThenId)
		.map((p) => {
			const notes: string[] = [];
			if (p.markers.length > 0) notes.push(`có dấu hiệu nhiều phần (${p.markers.map((m) => m.label).join(", ")}) nhưng không tìm thấy phần còn lại cùng loại`);
			const others = (sameDay.get(`${p.kind}|${p.post.date}`) ?? 1) - 1;
			if (others >= 2) notes.push(`đăng cùng ngày với ${others} bài lẻ khác cùng loại (gợi ý phụ, chưa đủ để gom)`);
			return { id: p.post.id, title: p.raw, date: p.post.date, kind: p.kind, note: notes.join("; ") };
		});

	return { series, loners };
}

const CONFIDENCE_NAMES: Record<Confidence, string> = { high: "cao", medium: "trung bình", low: "thấp" };

const cell = (text: string) => text.replace(/\|/g, "\\|").replace(/\s+/g, " ").trim();

/** Bảng markdown cho chủ dự án duyệt. */
export function renderMarkdown(result: { series: Proposal[]; loners: Loner[] }, total: number, generatedFrom: string): string {
	const { series, loners } = result;
	const inSeries = series.reduce((sum, s) => sum + s.parts.length, 0);
	const count = (c: Confidence) => series.filter((s) => s.confidence === c).length;
	const lines: string[] = [];
	lines.push("# Đề xuất gom bài thành bộ: Trí Tuệ Phật Pháp", "");
	lines.push(`Sinh bởi \`scripts/de-xuat-bo.ts\` từ ${generatedFrom} (chỉ đọc). Đây là đề xuất để duyệt, chưa ghi gì vào D1.`, "");
	lines.push("## Tóm tắt", "");
	lines.push(`- Tổng số bài của section: ${total}`);
	lines.push(`- Số bộ đề xuất: ${series.length} (tin cậy cao ${count("high")}, trung bình ${count("medium")}, thấp ${count("low")})`);
	lines.push(`- Bài vào bộ: ${inSeries}; bài lẻ không gom: ${loners.length}`, "");
	lines.push("Cách duyệt: với mỗi bộ, giữ, sửa tên hoặc thứ tự, tách bài ra, hoặc bỏ cả bộ. Mức thấp nên xem kỹ nhất. Số ở cột \"Vị trí\" là thứ tự đề xuất trong bộ (bắt đầu từ 1).", "");
	lines.push("## Các bộ đề xuất", "");
	series.forEach((s, i) => {
		lines.push(`### ${i + 1}. ${s.title}`, "");
		lines.push(`- Slug gợi ý: \`${s.slug}\``);
		lines.push(`- Loại: ${KIND_NAMES[s.kind]}`);
		lines.push(`- Mức tin cậy: **${CONFIDENCE_NAMES[s.confidence]}**`);
		for (const r of s.reasons) lines.push(`- Lý do: ${r}`);
		lines.push("", "| Vị trí | Mã bài | Tiêu đề | Ngày |", "|---:|---|---|---|");
		for (const m of s.members) lines.push(`| ${m.position} | ${m.id} | ${cell(m.title)} | ${vnDate(m.date)} |`);
		lines.push("");
	});
	lines.push("## Bài lẻ không gom", "");
	lines.push(`${loners.length} bài. Cột Ghi chú nêu những bài có dấu hiệu nhiều phần mà không thấy phần còn lại.`, "");
	lines.push("| Mã bài | Tiêu đề | Loại | Ngày | Ghi chú |", "|---|---|---|---|---|");
	for (const l of loners) lines.push(`| ${l.id} | ${cell(l.title)} | ${KIND_NAMES[l.kind]} | ${vnDate(l.date)} | ${cell(l.note)} |`);
	lines.push("");
	return lines.join("\n");
}

/** JSON cho bước ghi sau khi duyệt: đúng dạng hợp đồng. */
export function toJson(series: Proposal[]): { title: string; slug: string; section: string; kind: Kind; confidence: Confidence; parts: { postId: string; position: number }[] }[] {
	return series.map((s) => ({ title: s.title, slug: s.slug, section: s.section, kind: s.kind, confidence: s.confidence, parts: s.parts }));
}

type RawPost = { id?: unknown; title?: unknown; publishedDate?: unknown; mainCategory?: unknown; subCategory?: unknown; status?: unknown; sourceBook?: unknown };

/** Các bài đang hiển thị của section trong một tệp posts.json của snapshot (dạng { posts: [...] } hoặc mảng). */
export function postsFromSnapshot(json: unknown, section = SECTION): PostInput[] {
	const list: RawPost[] = Array.isArray(json) ? json : ((json as { posts?: RawPost[] }).posts ?? []);
	const out: PostInput[] = [];
	for (const p of list) {
		if (p.mainCategory !== section || (p.status !== undefined && p.status !== "published")) continue;
		if (typeof p.id !== "string" || typeof p.title !== "string" || typeof p.publishedDate !== "string") continue;
		out.push({ id: p.id, title: p.title, date: p.publishedDate.slice(0, 10), subCategory: typeof p.subCategory === "string" ? p.subCategory : undefined, hasSourceBook: Boolean(p.sourceBook) });
	}
	return out;
}

function main() {
	const args = process.argv.slice(2);
	const wrong = args.filter((a) => a !== "--no-write" && !a.startsWith("--snapshot="));
	if (wrong.length) {
		console.error(`Tham số không hợp lệ: ${wrong.join(", ")}\nDùng: npx tsx scripts/de-xuat-bo.ts [--snapshot=<thư mục chứa posts.json>] [--no-write]`);
		process.exit(1);
	}
	const here = dirname(fileURLToPath(import.meta.url));
	const root = resolve(here, "..");
	const given = args.find((a) => a.startsWith("--snapshot="))?.slice("--snapshot=".length);
	const candidates = given ? [resolve(given)] : [resolve(root, "data/snapshot"), "E:\\tung-lam-hoa-phuc\\data\\snapshot"];
	const dir = candidates.find((d) => existsSync(resolve(d, "posts.json")));
	if (!dir) {
		console.error(`Không thấy posts.json trong: ${candidates.join(", ")}`);
		process.exit(1);
	}
	const posts = postsFromSnapshot(JSON.parse(readFileSync(resolve(dir, "posts.json"), "utf8")));
	const result = proposeSeries(posts);
	const inSeries = result.series.reduce((sum, s) => sum + s.parts.length, 0);
	const low = result.series.filter((s) => s.confidence === "low").length;
	console.log(`Bài của section ${SECTION}: ${posts.length}`);
	console.log(`Bộ đề xuất: ${result.series.length} (cao ${result.series.filter((s) => s.confidence === "high").length}, trung bình ${result.series.filter((s) => s.confidence === "medium").length}, thấp ${low})`);
	console.log(`Bài vào bộ: ${inSeries}; bài lẻ: ${result.loners.length}`);
	if (args.includes("--no-write")) return;
	const mdPath = resolve(root, "tasks/de-xuat-bo-bai.md");
	const jsonPath = resolve(root, "tasks/de-xuat-bo-bai.json");
	mkdirSync(dirname(mdPath), { recursive: true });
	writeFileSync(mdPath, renderMarkdown(result, posts.length, `${dir.replace(/\\/g, "/")}/posts.json`));
	writeFileSync(jsonPath, `${JSON.stringify(toJson(result.series), null, "\t")}\n`);
	console.log(`Đã ghi ${mdPath}\nĐã ghi ${jsonPath}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
