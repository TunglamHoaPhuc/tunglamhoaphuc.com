// RV-33: nơi các trang lấy dòng sự kiện và kỳ: đúng D1 mà V3 đang đọc (siteDb), không có D1 thì không có gì.
// `cache` để generateMetadata và trang cùng một lượt dựng chỉ đọc một lần.
import { cache } from "react";
import type { EventLinked } from "@/lib/event-series/document";
import { readDraftHolding } from "@/lib/event-series/preview";
import { getHolding, getSeries, holdingOf, holdingPaths, listSeries, type Holding, type HoldingRef, type SeriesHoldings } from "@/lib/event-series/read";
import type { D1Like } from "@/lib/tlhp-content/sources/d1";
import { workerSecret } from "@/lib/tlhp-site/triTuePreview";
import { siteDb } from "@/lib/v3-db";

export const loadSeriesList = cache(async (): Promise<SeriesHoldings[]> => {
	const db = await siteDb();
	return db ? listSeries(db) : [];
});

export const loadSeries = cache(async (slug: string): Promise<SeriesHoldings | null> => {
	const db = await siteDb();
	return db ? getSeries(db, slug) : null;
});

export const loadHolding = cache(async (series: string, slug: string): Promise<Holding | null> => {
	const db = await siteDb();
	return db ? getHolding(db, series, slug) : null;
});

/** Bản nháp của mã xem thử; mã không dùng được thì null. Không lưu đệm. */
export async function loadDraft(token: string | undefined): Promise<Holding | null> {
	const db = token ? await siteDb() : null;
	return db ? readDraftHolding(db, token, { secret: await workerSecret() }) : null;
}

type Options = { db?: D1Like | null; timeoutMs?: number };

/**
 * Kỳ của một bài hay sự kiện, cho khối nhỏ ở trang chi tiết đã có từ trước. Trang đó không được hỏng hay chậm vì khối này: lỗi nào cũng
 * thành null (có ghi log), và quá `timeoutMs` thì thôi không đợi. Gọi sớm, đợi sau, để chạy song song với các lượt đọc khác của trang.
 */
export async function holdingOfItem(type: EventLinked["type"], id: string, { db, timeoutMs = 1000 }: Options = {}): Promise<HoldingRef | null> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const late = new Promise<null>((resolve) => {
		timer = setTimeout(() => resolve(null), timeoutMs);
	});
	const read = (async () => {
		const source = db === undefined ? await siteDb() : db;
		return source ? holdingOf(source, type, id) : null;
	})().catch((error: unknown) => {
		console.error("[khoa-tu] không đọc được kỳ của bài", error);
		return null;
	});
	try {
		return await Promise.race([read, late]);
	} finally {
		clearTimeout(timer);
	}
}

/** Địa chỉ của tính năng cho sitemap. D1 lỗi thì đọc lại một lần (lỗi thường thoáng qua, mà sitemap được lưu đệm); vẫn lỗi thì bỏ phần này, sitemap vẫn đủ các trang khác. */
export async function eventSeriesPaths(db?: D1Like | null): Promise<{ path: string; lastModified?: string }[]> {
	try {
		const source = db === undefined ? await siteDb() : db;
		return source ? await holdingPaths(source).catch(() => holdingPaths(source)) : [];
	} catch (error) {
		console.error("[khoa-tu] không đọc được địa chỉ cho sitemap", error);
		return [];
	}
}
