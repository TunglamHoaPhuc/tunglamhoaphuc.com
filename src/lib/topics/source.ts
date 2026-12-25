// RV-30, RV-28: nơi các trang lấy chủ đề và chùa của bài: đúng D1 mà V3 đang đọc (siteDb), không có D1 thì không có gì.
// `cache` để generateMetadata và trang cùng một lượt dựng chỉ đọc một lần.
import { cache } from "react";
import type { D1Like } from "@/lib/tlhp-content/sources/d1";
import { getTopic, listOpenTopics, mergedTopicPath, relatedTalks, ROOT_PATH, templeNames, topicsOfItem, type OpenTopic, type TalkCard, type TopicDetail, type TopicRef, type TopicType } from "@/lib/topics/read";
import { siteDb } from "@/lib/v3-db";

export const loadOpenTopics = cache(async (): Promise<OpenTopic[]> => {
	const db = await siteDb();
	return db ? listOpenTopics(db) : [];
});

export const loadTopic = cache(async (slug: string): Promise<TopicDetail | null> => {
	const db = await siteDb();
	return db ? getTopic(db, slug) : null;
});

export async function movedTopic(slug: string): Promise<string | null> {
	const db = await siteDb();
	return db ? mergedTopicPath(db, slug) : null;
}

type Options = { db?: D1Like | null; timeoutMs?: number };

/** Phần gắn thêm vào một trang đã có: lỗi nào cũng thành `empty` (có ghi log), quá `timeoutMs` thì thôi không đợi. */
async function lenient<T>(what: string, empty: T, read: (db: D1Like) => Promise<T>, { db, timeoutMs = 1000 }: Options): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const late = new Promise<T>((resolve) => {
		timer = setTimeout(() => resolve(empty), timeoutMs);
	});
	const work = (async () => {
		const source = db === undefined ? await siteDb() : db;
		return source ? read(source) : empty;
	})().catch((error: unknown) => {
		console.error(`[chu-de] không đọc được ${what}`, error);
		return empty;
	});
	try {
		return await Promise.race([work, late]);
	} finally {
		clearTimeout(timer);
	}
}

export type EndOfItem = { topics: TopicRef[]; talks: TalkCard[] };

/** Chủ đề và pháp thoại liên quan cho cuối trang của một bài hay bảo tượng. `shown`: địa chỉ các thẻ trang đã có ở "Tìm hiểu thêm". */
export function endOfItem(type: TopicType, id: string, shown: readonly string[] = [], options: Options = {}): Promise<EndOfItem> {
	return lenient("chủ đề của bài", { topics: [], talks: [] }, async (db) => {
		const [topics, talks] = await Promise.all([topicsOfItem(db, type, id), relatedTalks(db, type, id, { exclude: shown })]);
		return { topics, talks };
	}, options);
}

/** Tên ngắn của chùa theo mã bài, cho dấu ở góc thẻ. */
export const templeMarks = (options: Options = {}): Promise<Map<string, string>> => lenient("chùa của bài", new Map<string, string>(), templeNames, options);

/** Thêm `templeMark` vào thẻ của bài đã gắn chùa; thẻ khác giữ nguyên. */
export function markTemples<T extends { id: string }>(items: T[], marks: ReadonlyMap<string, string>): (T & { templeMark?: string })[] {
	return marks.size ? items.map((item) => (marks.has(item.id) ? { ...item, templeMark: marks.get(item.id) } : item)) : items;
}

/** Địa chỉ của tính năng cho sitemap. D1 lỗi thì đọc lại một lần; vẫn lỗi thì bỏ phần này, sitemap vẫn đủ các trang khác. */
export async function topicPaths(db?: D1Like | null): Promise<{ path: string }[]> {
	try {
		const source = db === undefined ? await siteDb() : db;
		const topics = source ? await listOpenTopics(source).catch(() => listOpenTopics(source)) : [];
		return topics.length ? [{ path: ROOT_PATH }, ...topics.map(({ path }) => ({ path }))] : [];
	} catch (error) {
		console.error("[chu-de] không đọc được địa chỉ cho sitemap", error);
		return [];
	}
}
