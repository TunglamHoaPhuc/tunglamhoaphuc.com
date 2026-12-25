// RV-13: các bản dịch ĐÃ DUYỆT, đọc từ bảng `translation` của D1. Tệp này chỉ hỏi cột `approved`, không bao giờ hỏi `draft`: bản chưa duyệt
// không rời khỏi D1. Bảng chưa có, đọc hỏng, dữ liệu sai: coi như chưa có bản dịch nào, trang tiếng Việt không đổi.
import { cache } from "react";
import type { D1Like } from "@/lib/tlhp-content/sources/d1";
import { contentSource } from "@/lib/tlhp-content/repository";
import { renewingAsync } from "@/lib/renew-async";
import { siteDb } from "@/lib/v3-db";
import { interfaceIsComplete, isLang, LANGS, type Lang, type Strings } from "./giao-dien";

export type OpenLanguages = Partial<Record<Lang, Strings>>;
export type ArticleKind = "page" | "post";
export type ApprovedArticle = {
	title: string;
	subtitle: string;
	kicker: string;
	summary: string;
	intro: string;
	quoteTitle: string;
	quoteLines: string[];
	quoteAuthor: string;
	milestones: { label: string; title: string; description: string }[];
	contentHtml: string;
	seoTitle: string;
	seoDescription: string;
};

type Row = Record<string, unknown>;
const isObject = (value: unknown): value is Row => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const parse = (value: unknown): unknown => {
	try {
		return JSON.parse(text(value));
	} catch {
		return null;
	}
};

/** Bộ chữ giao diện của các ngôn ngữ được mở: đã duyệt, và đủ mọi chữ mà mã hiện nay viết ra (thiếu một chữ là đóng cả ngôn ngữ). */
export async function readOpenLanguages(db: D1Like): Promise<OpenLanguages> {
	const { results } = await db.prepare("select lang, approved from translation where kind = 'interface' and ref_id = 'ui' and approved is not null").all<Row>();
	const open: OpenLanguages = {};
	for (const row of results) {
		const doc = parse(row.approved);
		if (!isLang(row.lang) || !isObject(doc) || !isObject(doc.strings)) continue;
		const strings = Object.fromEntries(Object.entries(doc.strings).filter((entry): entry is [string, string] => typeof entry[1] === "string" && !!entry[1].trim()));
		if (interfaceIsComplete(strings)) open[row.lang] = strings;
	}
	return open;
}

export function toArticle(value: unknown): ApprovedArticle | null {
	if (!isObject(value) || !text(value.title)) return null;
	const lines = (list: unknown) => (Array.isArray(list) ? list.map(text).filter(Boolean) : []);
	return {
		title: text(value.title),
		subtitle: text(value.subtitle),
		kicker: text(value.kicker),
		summary: text(value.summary),
		intro: text(value.intro),
		quoteTitle: text(value.quoteTitle),
		quoteLines: lines(value.quoteLines),
		quoteAuthor: text(value.quoteAuthor),
		milestones: (Array.isArray(value.milestones) ? value.milestones : []).filter(isObject).map((item) => ({ label: text(item.label), title: text(item.title), description: text(item.description) })),
		// Admin đã lọc khi lưu; RichHtmlBody lọc lại ngay trước khi hiển thị.
		contentHtml: text(value.contentHtml),
		seoTitle: text(value.seoTitle),
		seoDescription: text(value.seoDescription),
	};
}

export async function readArticles(db: D1Like, kind: ArticleKind, ids: readonly string[], lang: Lang): Promise<Map<string, ApprovedArticle>> {
	const out = new Map<string, ApprovedArticle>();
	if (!ids.length) return out;
	const { results } = await db
		.prepare(`select ref_id, approved from translation where kind = ? and lang = ? and approved is not null and ref_id in (${ids.map(() => "?").join(", ")})`)
		.bind(kind, lang, ...ids)
		.all<Row>();
	for (const row of results) {
		const article = toArticle(parse(row.approved));
		if (article) out.set(text(row.ref_id), article);
	}
	return out;
}

const quiet = async <V>(what: string, read: () => Promise<V>, otherwise: V): Promise<V> => {
	try {
		return await read();
	} catch (error) {
		// Bảng chưa có là chuyện thường trước khi áp migration: không ghi lỗi cho từng lượt xem.
		if (!/no such table/i.test(String(error))) console.error(`[ngon-ngu] không đọc được ${what}`, error);
		return otherwise;
	}
};

const openNow = renewingAsync(async (): Promise<OpenLanguages> => {
	const db = await siteDb();
	return db ? quiet("bộ chữ giao diện", () => readOpenLanguages(db), {}) : {};
}, 60_000, { name: "ngon-ngu" });

/** Các ngôn ngữ đang mở, đọc lại mỗi phút. V3 không đọc D1 thì không có. */
export async function openLanguages(): Promise<OpenLanguages> {
	return contentSource() === "d1" ? openNow() : {};
}

/** Bộ chữ của một ngôn ngữ đang mở; `null` khi không có ngôn ngữ đó hoặc chưa duyệt đủ. */
export async function openStrings(lang: string): Promise<Strings | null> {
	return isLang(lang) ? ((await openLanguages())[lang] ?? null) : null;
}

export async function approvedArticles(kind: ArticleKind, ids: readonly string[], lang: Lang): Promise<Map<string, ApprovedArticle>> {
	const db = await siteDb();
	return db ? quiet("bản dịch của bài", () => readArticles(db, kind, ids, lang), new Map()) : new Map();
}

export const approvedArticle = cache(async (kind: ArticleKind, id: string, lang: Lang): Promise<ApprovedArticle | null> => (await approvedArticles(kind, [id], lang)).get(id) ?? null);

/** Các ngôn ngữ đang mở mà mục này có bản đã duyệt (cho hreflang). */
export const languagesOf = cache(async (kind: ArticleKind, id: string): Promise<Lang[]> => {
	const open = await openLanguages();
	if (!Object.keys(open).length) return [];
	const db = await siteDb();
	if (!db) return [];
	const rows = await quiet("ngôn ngữ của bài", async () => (await db.prepare("select lang from translation where kind = ? and ref_id = ? and approved is not null").bind(kind, id).all<Row>()).results, []);
	return LANGS.filter((lang) => open[lang] && rows.some((row) => row.lang === lang));
});

/** Mọi bản dịch đã duyệt của các ngôn ngữ đang mở (cho sitemap). */
export async function approvedRefs(): Promise<{ kind: ArticleKind; id: string; lang: Lang }[]> {
	const open = await openLanguages();
	if (!Object.keys(open).length) return [];
	const db = await siteDb();
	if (!db) return [];
	const rows = await quiet("danh sách bản dịch", async () => (await db.prepare("select kind, ref_id, lang from translation where kind in ('page', 'post') and approved is not null").all<Row>()).results, []);
	return rows.flatMap((row) => (isLang(row.lang) && open[row.lang] ? [{ kind: row.kind as ArticleKind, id: text(row.ref_id), lang: row.lang }] : []));
}
