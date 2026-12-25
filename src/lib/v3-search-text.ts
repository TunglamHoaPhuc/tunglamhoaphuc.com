// Chữ trong thân bài, để /tim-kiem tìm được cả nội dung (PT-10) và để trợ lý có đoạn mà dẫn nguồn (RV-03.4).
// Chỉ có những trang đang công khai: bài, Tông Chỉ và bảo tượng đọc thẳng từ D1 với cùng điều kiện "đang hiện" như kho nội dung;
// Giới thiệu, khu vực và lịch lấy từ kho nội dung (đã đọc sẵn cả thân bài). Cả kho chữ khoảng 0,5 MB, nằm lại ở máy chủ một phút;
// trình duyệt không bao giờ nhận nó, chỉ nhận đoạn trích của kết quả đang hiện.
import { decodeHtmlEntities } from "@/lib/html-entities";
import { renewingAsync } from "@/lib/renew-async";
import { bare } from "@/lib/tlhp-content/normalize";
import { type D1Like, live } from "@/lib/tlhp-content/sources/d1";
import type { ContentRepository } from "@/lib/tlhp-content/types";
import { siteDb } from "@/lib/v3-db";
import type { SearchItem } from "@/lib/v3-search";
import { SEARCH_POST_SECTIONS } from "@/lib/v3-search-index";
import { hasMarks, WORD, wordKey, wordKeys } from "@/lib/vi-words";

export type SearchText = {
	/** Địa chỉ trang trên site; trùng với `href` của chỉ mục tìm kiếm. */
	href: string;
	/** Thân bài, chữ thường không thẻ, mỗi đoạn một dòng. */
	body: string;
	/** Tiêu đề, tóm tắt và thân bài, không dấu, giữa hai khoảng trắng: để so nguyên từ. */
	bareAll: string;
};

type Row = Record<string, unknown>;
const str = (value: unknown) => (typeof value === "string" ? value : "");

/** Chữ của một đoạn HTML hoặc Markdown nhẹ, mỗi khối một dòng. Ảnh và địa chỉ liên kết bị bỏ, chữ của liên kết được giữ. */
export function plainText(source: string): string {
	const text = source
		.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
		.replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|blockquote|tr|figcaption|section|ul|ol)>/gi, "\n")
		.replace(/<[^>]*>/g, "")
		.replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
		.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
		.replace(/^\s{0,3}(#{1,6}|>+|[-*+])\s+/gm, "")
		.replace(/\*{1,3}|_{2,3}/g, "");
	return decodeHtmlEntities(text)
		.split("\n")
		.map((line) => line.replace(/\s+/g, " ").trim())
		.filter(Boolean)
		.join("\n");
}

/** Nối các phần, bỏ phần đã nằm sẵn trong phần trước hoặc sau (tóm tắt của nhiều bài chỉ chép lại mấy dòng đầu). */
function joinParts(parts: string[]): string {
	let kept: { part: string; key: string }[] = [];
	for (const part of parts) {
		const key = bare(part);
		if (!key || kept.some((other) => other.key.includes(key))) continue;
		// Tóm tắt thường bị cắt giữa chừng ở cuối: so phần đầu, bỏ qua một hai từ cuối.
		kept = kept.filter((other) => !key.includes(other.key.length > 60 ? other.key.slice(0, -20) : other.key));
		kept.push({ part, key });
	}
	return kept.map(({ part }) => part).join("\n");
}

function searchText(href: string, title: string, parts: string[]): SearchText {
	const body = joinParts(parts.map(plainText));
	return { href, body, bareAll: ` ${bare(`${title} ${body}`)} ` };
}

const POSTS = `select p.section, p.slug, p.title, p.subtitle, p.summary, p.intro, p.content_html from post p where ${live("p")} and p.section in (${SEARCH_POST_SECTIONS.map(() => "?").join(", ")}) order by p.rowid`;
const TEACHINGS = `select a.slug, a.title, a.name, a.subtitle, a.excerpt, a.body, a.content_html from teaching_article a where ${live("a")}`;
const STATUES = "select s.slug, s.name, s.subtitle, s.body from statue s where s.deleted_at is null and s.status = 'published' and s.body <> ''";

/** Một lượt đọc hỏng (bảng chưa có, D1 lỗi) thì bỏ phần đó: tìm kiếm vẫn chạy theo tiêu đề và tóm tắt như trước. */
async function read(db: D1Like, name: string, sql: string, ...values: unknown[]): Promise<Row[]> {
	try {
		return (await db.prepare(sql).bind(...values).all<Row>()).results;
	} catch (error) {
		console.error(`v3-search-text: không đọc được ${name}`, error);
		return [];
	}
}

/** Kho chữ của mọi trang đang công khai (hàm mà test gọi thẳng; trang dùng `searchTexts`). */
export async function loadSearchTexts(repo: ContentRepository, db: D1Like | null): Promise<SearchText[]> {
	const [posts, teachings, statues, topics, areas, schedule] = await Promise.all([
		db ? read(db, "bài viết", POSTS, ...SEARCH_POST_SECTIONS) : [],
		db ? read(db, "Tông Chỉ", TEACHINGS) : [],
		db ? read(db, "bảo tượng", STATUES) : [],
		repo.listAboutTopics(),
		repo.listAreas(),
		repo.getSchedule(),
	]);
	const out = new Map<string, SearchText>();
	// Hai bài cùng địa chỉ thì trang mở bài đứng trước (như kho nội dung): bài sau không được góp chữ vào địa chỉ đó.
	const add = (text: SearchText) => {
		if (!out.has(text.href)) out.set(text.href, text);
	};
	for (const row of posts) add(searchText(`/${str(row.section)}/${str(row.slug)}`, `${str(row.title)} ${str(row.subtitle)}`, [str(row.summary), str(row.intro), str(row.content_html)]));
	for (const row of teachings) add(searchText(`/tong-chi-tu-hoc/${str(row.slug)}`, str(row.name) || `${str(row.title)} ${str(row.subtitle)}`, [str(row.excerpt), str(row.content_html) || str(row.body)]));
	for (const row of statues) add(searchText(`/bao-tuong/${str(row.slug)}`, `${str(row.name)} ${str(row.subtitle)}`, [str(row.body)]));
	for (const topic of topics) {
		const steps = topic.milestones.map((step) => [step.label, step.title, step.description].filter(Boolean).join(": "));
		add(searchText(`/gioi-thieu/${topic.slug}`, `${topic.title} ${topic.subtitle}`, [topic.overview, topic.contentHtml, steps.join("\n")]));
	}
	for (const area of areas) add(searchText(`/vu-tru-phat-giao/${area.slug}`, `${area.name} ${area.subtitle}`, [area.intro, area.contentHtml]));
	for (const event of schedule.events) {
		if (event.programId) continue;
		const day = (iso: string) => iso.split("-").reverse().join("/");
		const when = event.end && event.end !== event.start ? `Từ ngày ${day(event.start)} đến ngày ${day(event.end)}.` : `Ngày ${day(event.start)}.`;
		const times = event.times.map((time) => `${time.label}: ${time.time}`).join("; ");
		add(searchText(`/lich-tu-hoc/${event.slug}`, `${event.title} ${event.subtitle}`, [when, event.description, times, event.location && `Địa điểm: ${event.location}`, event.notes]));
	}
	return [...out.values()];
}

const TEXTS_TTL_MS = 60_000;
/** Giữ giá trị ĐÃ ĐẾN trong một phút (renewingAsync), không bao giờ giữ lượt đọc còn dở của yêu cầu khác. */
let current: { db: D1Like | null; get: (repo: ContentRepository) => Promise<SearchText[]> } | undefined;

export async function searchTexts(repo: ContentRepository): Promise<SearchText[]> {
	const db = await siteDb();
	if (!current || current.db !== db) {
		let latest = repo;
		const get = renewingAsync(() => loadSearchTexts(latest, db), TEXTS_TTL_MS, { name: "searchTexts" });
		current = {
			db,
			get: (next) => {
				latest = next;
				return get();
			},
		};
	}
	return current.get(repo);
}

// ── Tìm trong thân bài ───────────────────────────────────────────────────────

/** Một kết quả chỉ khớp trong thân bài: mục của chỉ mục, kèm thân bài để trang cắt đoạn trích. */
export type BodyHit = SearchItem & { body: string };
export const isBodyHit = (item: SearchItem): item is BodyHit => typeof (item as Partial<BodyHit>).body === "string";

const wordsOf = (q: string) => [...new Set(bare(q).split(" ").filter(Boolean))];

/** Các từ gõ có dấu, theo khóa có dấu (từ gõ không dấu thì khớp mọi cách viết). */
const markedKeys = (q: string) => (q.match(WORD) ?? []).filter(hasMarks).map(wordKey);

/**
 * Các trang có đủ mọi từ khi tính cả thân bài mà `found` (kết quả theo tiêu đề và tóm tắt) chưa có. Trang chứa nguyên cụm đứng trước,
 * cùng hạng thì mới nhất trước. Từ nằm rải rác trong bài dài rất dễ khớp nhầm khi bỏ dấu ("tử" với "tu"), nên khi không có nguyên cụm thì
 * từ gõ có dấu phải khớp cả dấu. Chỉ trả trang có trong chỉ mục, nên không thể ra địa chỉ mà site không phục vụ.
 */
export function searchBodies(index: SearchItem[], texts: SearchText[], q: string, found: SearchItem[]): BodyHit[] {
	const words = wordsOf(q).map((word) => ` ${word} `);
	if (!words.length) return [];
	const phrase = ` ${bare(q)} `;
	const marked = markedKeys(q);
	const seen = new Set(found.map((item) => item.href));
	const byHref = new Map(index.map((item) => [item.href, item]));
	const hits: { hit: BodyHit; whole: boolean }[] = [];
	for (const text of texts) {
		const item = byHref.get(text.href);
		if (!item || seen.has(text.href) || !words.every((word) => text.bareAll.includes(word))) continue;
		const whole = text.bareAll.includes(phrase);
		if (!whole && marked.length) {
			const keys = new Set(wordKeys(`${item.title} ${item.text} ${text.body}`));
			if (!marked.every((key) => keys.has(key))) continue;
		}
		hits.push({ hit: { ...item, body: text.body }, whole });
	}
	return hits.sort((a, b) => Number(b.whole) - Number(a.whole) || b.hit.date.localeCompare(a.hit.date)).map(({ hit }) => hit);
}

export type ExcerptPart = { text: string; mark: boolean };

/** Số từ của một đoạn trích, khoảng ba dòng trên điện thoại. */
const EXCERPT_WORDS = 34;

/** Đoạn của `body` chứa nhiều từ khóa nhất (ưu tiên chỗ các từ đứng liền nhau), từ khớp được đánh dấu. */
export function excerptOf(body: string, q: string, size = EXCERPT_WORDS): ExcerptPart[] {
	const wanted = new Set(wordsOf(q));
	const marked = new Map((q.match(WORD) ?? []).filter(hasMarks).map((word) => [bare(word), wordKey(word)]));
	const order = bare(q).split(" ").filter(Boolean);
	const tokens = [...body.matchAll(WORD)].map((match) => ({ at: match.index, end: match.index + match[0].length, raw: match[0], word: bare(match[0]) }));
	if (!tokens.length) return [];
	const hits = (exact: boolean) => tokens.map((token) => wanted.has(token.word) && (!exact || !marked.has(token.word) || marked.get(token.word) === wordKey(token.raw)));
	// Gõ có dấu thì chỉ đánh dấu từ đúng dấu; bài không có từ nào đúng dấu (chữ gốc viết khác) thì đánh dấu theo chữ không dấu.
	const exact = hits(true);
	const hit = exact.includes(true) ? exact : hits(false);
	// Điểm mỗi cửa sổ: số từ khóa khác nhau, cộng thêm khi cả cụm bắt đầu trong cửa sổ.
	const phraseAt = tokens.findIndex((_, i) => order.length > 1 && order.every((word, k) => tokens[i + k]?.word === word && hit[i + k]));
	let from = Math.max(0, hit.indexOf(true));
	if (phraseAt >= 0) from = phraseAt;
	else {
		let best = 0;
		for (let i = 0; i < tokens.length; i++) {
			if (!hit[i]) continue;
			const distinct = new Set<string>();
			for (let j = i; j < Math.min(tokens.length, i + size - 6); j++) if (hit[j]) distinct.add(tokens[j].word);
			if (distinct.size > best) {
				best = distinct.size;
				from = i;
			}
		}
	}
	const start = Math.max(0, Math.min(from - 6, tokens.length - size));
	const stop = Math.min(tokens.length, start + size);
	const parts: ExcerptPart[] = [];
	const push = (text: string, mark: boolean) => {
		if (!text) return;
		const last = parts[parts.length - 1];
		if (last && last.mark === mark) last.text += text;
		else parts.push({ text, mark });
	};
	if (start > 0) push("… ", false);
	let at = tokens[start].at;
	for (let i = start; i < stop; i++) {
		push(body.slice(at, tokens[i].at).replace(/\s+/g, " "), false);
		push(body.slice(tokens[i].at, tokens[i].end), hit[i]);
		at = tokens[i].end;
	}
	push(stop < tokens.length ? " …" : body.slice(at).replace(/\s+/g, " "), false);
	// Dấu cách giữa hai từ khớp liền nhau thuộc về phần đánh dấu, để cụm hiện liền một vệt.
	return parts.reduce<ExcerptPart[]>((out, part, i) => {
		const last = out[out.length - 1];
		const bridge = !part.mark && part.text === " " && last?.mark && parts[i + 1]?.mark;
		if (last && (bridge || (part.mark && last.mark))) last.text += part.text;
		else out.push({ ...part });
		return out;
	}, []);
}
