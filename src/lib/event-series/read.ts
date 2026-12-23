// RV-33: dòng sự kiện và kỳ, đọc từ D1 của admin (migration 0009). Chỉ SELECT, chỉ `.all()`.
//
// Trang công khai chỉ thấy `published_json` của kỳ `published` chưa xóa, thuộc dòng `published` chưa xóa. Các cột title, start_date, end_date của
// event_instance theo bản NHÁP nên không câu nào ở đây chọn chúng; tên và ngày lấy từ bản đã xuất bản.
//
// Chưa có bảng (migration 0009 chưa áp) là "không có gì": trả rỗng hoặc null, không log. Lỗi D1 khác thì ném lên, để trang của kỳ báo lỗi
// chứ không thành một trang 404 bị giữ trong bộ nhớ đệm; nơi gọi từ trang cũ (source.ts) tự nuốt lỗi.
import { dateRange, publicPath, readEventDoc, type EventDoc, type EventLinked } from "@/lib/event-series/document";
import { hasHtml } from "@/lib/event-series/html";
import { cleanPosition, MEDIA_BASE, mediaUrl } from "@/lib/tlhp-content/media";
import { live, type D1Like } from "@/lib/tlhp-content/sources/d1";

type Row = Record<string, unknown>;
const text = (value: unknown) => (typeof value === "string" ? value : "");
const num = (value: unknown) => (typeof value === "number" ? value : 0);

export const ROOT_PATH = "/khoa-tu";

/** Một kỳ ở danh sách và dòng thời gian: không có bài dẫn nhập, bản chép lời hay album. */
export type HoldingSummary = {
	slug: string;
	path: string;
	title: string;
	startDate: string;
	endDate: string;
	/** "27/08/2026" hoặc "27/08/2026 – 28/08/2026". */
	dates: string;
	location: string;
	description: string;
	cover: string | null;
	/** Số bài pháp thoại có nội dung, số ảnh của album. */
	talks: number;
	photos: number;
	hasNews: boolean;
	publishedAt: string;
};
export type SeriesHoldings = { slug: string; path: string; title: string; description: string; cover: string | null; /** Mới nhất trước. */ holdings: HoldingSummary[] };

export type HoldingMedia = { src: string; width: number | null; height: number | null; alt: string };
export type LinkedItem = { type: EventLinked["type"]; id: string; title: string; href: string; date: string; summary: string; image: { src: string; position: string } | null };
export type Holding = {
	id: string;
	slug: string;
	path: string;
	series: { slug: string; title: string; path: string };
	doc: EventDoc;
	/** Ảnh của `doc` (bìa, album) theo mã; ảnh không còn trong thư viện thì vắng mặt. */
	media: Record<string, HoldingMedia>;
	linked: LinkedItem[];
	previous: HoldingSummary | null;
	next: HoldingSummary | null;
	/** null ở bản xem thử. */
	publishedAt: string | null;
};
export type HoldingRef = { title: string; seriesTitle: string; seriesPath: string; path: string; dates: string };

/** Bảng hay cột của migration chưa áp. */
export const isMissing = (error: unknown): boolean => /no such (table|column)/i.test(error instanceof Error ? `${error.message} ${error.cause instanceof Error ? error.cause.message : ""}` : String(error));

async function rows(db: D1Like, sql: string, ...params: unknown[]): Promise<Row[]> {
	try {
		return (await db.prepare(sql).bind(...params).all<Row>()).results;
	} catch (error) {
		if (isMissing(error)) return [];
		throw error;
	}
}

const srcOf = (key: unknown, url: unknown): string | null => (text(key) ? `${MEDIA_BASE}/${text(key)}` : text(url) ? mediaUrl(text(url)) : null);

/** Kỳ và dòng đang được hiện trên trang công khai. */
const SHOWING = "i.status = 'published' and i.deleted_at is null and i.published_json is not null and s.status = 'published' and s.deleted_at is null";
/** Một trường của bản đã xuất bản; JSON hỏng thì null thay vì làm hỏng cả câu lệnh. */
const field = (path: string) => `case when json_valid(i.published_json) then json_extract(i.published_json, '${path}') end`;
const LIST = (path: string) => `json_each(case when json_valid(i.published_json) then i.published_json else '{}' end, '${path}')`;

/** Danh sách chỉ lấy phần đầu của bài tin, đủ để biết ô đó có nội dung hay không. */
const NEWS_HEAD = 2000;
const hasNews = (head: string) => hasHtml(head) || head.length >= NEWS_HEAD;

/** Bài có mã video đúng luật của readEventDoc (chuỗi 11 ký tự A-Z a-z 0-9 _ -); mã sai đọc ra rỗng nên không tính là nội dung. */
const VIDEO = "(json_type(t.value, '$.videoId') = 'text' and length(t.value ->> '$.videoId') = 11 and (t.value ->> '$.videoId') not glob '*[^A-Za-z0-9_-]*')";

const SUMMARIES = `
select s.slug as series_slug, s.title as series_title, s.description as series_description, sm.r2_key as series_key, sm.url as series_url,
  i.slug, i.published_at, ${field("$.title")} as title, ${field("$.startDate")} as start_date, ${field("$.endDate")} as end_date,
  ${field("$.location")} as location, ${field("$.description")} as description, substr(${field("$.newsHtml")}, 1, ${NEWS_HEAD}) as news_head,
  (select count(*) from ${LIST("$.gallery")}) as photos,
  (select count(*) from ${LIST("$.talks")} t where t.type = 'object' and (trim(coalesce(t.value ->> '$.title', '')) <> '' or coalesce(t.value ->> '$.audioUrl', '') <> '' or ${VIDEO} or trim(coalesce(t.value ->> '$.transcript', '')) <> '' or coalesce(json_array_length(t.value, '$.points'), 0) > 0 or coalesce(json_array_length(t.value, '$.quotes'), 0) > 0 or coalesce(json_array_length(t.value, '$.clips'), 0) > 0)) as talks,
  im.r2_key as cover_key, im.url as cover_url
from event_series s
join event_instance i on i.series_id = s.id
left join media sm on sm.id = s.cover_media_id
left join media im on im.id = coalesce(
  (select c.id from media c where c.id = ${field("$.coverMediaId")}),
  (select g.id from ${LIST("$.gallery")} a join media g on g.id = json_extract(case when a.type = 'object' then a.value end, '$.mediaId') order by a.key limit 1))
where ${SHOWING}`;

type Dated = Pick<HoldingSummary, "startDate" | "endDate" | "slug">;

function summaryOf(row: Row): HoldingSummary | null {
	// Cùng luật với trang của kỳ: thiếu tên hay ngày đầu thì không có gì để hiện.
	const doc = readEventDoc({ title: row.title, startDate: row.start_date, endDate: row.end_date });
	if (!doc) return null;
	return {
		slug: text(row.slug), path: publicPath(text(row.series_slug), text(row.slug)), title: doc.title, startDate: doc.startDate, endDate: doc.endDate, dates: dateRange(doc),
		location: text(row.location), description: text(row.description), cover: srcOf(row.cover_key, row.cover_url),
		talks: num(row.talks), photos: num(row.photos), hasNews: hasNews(text(row.news_head)), publishedAt: text(row.published_at),
	};
}

/** Một phép so cho cả danh sách lẫn kỳ trước, kỳ sau. */
const newestFirst = (a: Dated, b: Dated) => b.startDate.localeCompare(a.startDate) || b.endDate.localeCompare(a.endDate) || a.slug.localeCompare(b.slug);

function group(found: Row[]): SeriesHoldings[] {
	const bySlug = new Map<string, SeriesHoldings>();
	for (const row of found) {
		const holding = summaryOf(row);
		if (!holding) continue;
		const slug = text(row.series_slug);
		const entry = bySlug.get(slug) ?? { slug, path: publicPath(slug), title: text(row.series_title), description: text(row.series_description), cover: srcOf(row.series_key, row.series_url), holdings: [] };
		entry.holdings.push(holding);
		bySlug.set(slug, entry);
	}
	for (const entry of bySlug.values()) entry.holdings.sort(newestFirst);
	return [...bySlug.values()];
}

/** Các dòng có ít nhất một kỳ đang hiện, theo thứ tự admin xếp. */
export async function listSeries(db: D1Like): Promise<SeriesHoldings[]> {
	return group(await rows(db, `${SUMMARIES} order by s.position, s.title, s.id`));
}

/** Một dòng và các kỳ đang hiện, hoặc null. */
export async function getSeries(db: D1Like, slug: string): Promise<SeriesHoldings | null> {
	return slug ? (group(await rows(db, `${SUMMARIES} and s.slug = ?`, slug))[0] ?? null) : null;
}

/** Mọi địa chỉ công khai của tính năng cho sitemap; rỗng khi chưa có kỳ nào hiện. */
export async function holdingPaths(db: D1Like): Promise<{ path: string; lastModified?: string }[]> {
	const all = await listSeries(db);
	if (!all.length) return [];
	return [
		{ path: ROOT_PATH },
		...all.flatMap((series) => [{ path: series.path }, ...series.holdings.map((h) => ({ path: h.path, ...(h.publishedAt ? { lastModified: h.publishedAt.slice(0, 10) } : {}) }))]),
	];
}

async function mediaOf(db: D1Like, doc: EventDoc): Promise<Record<string, HoldingMedia>> {
	const ids = [...new Set([doc.coverMediaId, ...doc.gallery.map((item) => item.mediaId)].filter(Boolean))];
	if (!ids.length) return {};
	// Album tới 300 ảnh, D1 cho tối đa 100 tham số: gửi một mảng JSON.
	const found = await rows(db, "select id, r2_key, url, width, height, alt from media where id in (select value from json_each(?))", JSON.stringify(ids));
	return Object.fromEntries(found.flatMap((row) => {
		const src = srcOf(row.r2_key, row.url);
		return src ? [[text(row.id), { src, width: num(row.width) || null, height: num(row.height) || null, alt: text(row.alt) }]] : [];
	}));
}

const POST_PATHS: Record<string, string> = { "dong-chay-hoang-phap": "/dong-chay-hoang-phap", "tri-tue-phat-phap": "/tri-tue-phat-phap" };

/** Bài và sự kiện gắn sẵn còn đang hiện trên trang, theo thứ tự trong tài liệu. */
async function linkedOf(db: D1Like, doc: EventDoc): Promise<LinkedItem[]> {
	const idsOf = (type: EventLinked["type"]) => doc.linked.filter((item) => item.type === type).map((item) => item.id);
	const [posts, events] = [idsOf("post"), idsOf("event")];
	const [postRows, eventRows] = await Promise.all([
		posts.length
			? rows(db, `select p.id, p.slug, p.title, p.section, p.published_date as date, p.summary, p.thumbnail_position as position, m.r2_key, m.url from post p left join media m on m.id = coalesce(p.thumbnail_media_id, p.banner_media_id) where p.id in (select value from json_each(?)) and ${live("p")}`, JSON.stringify(posts))
			: [],
		events.length
			? rows(db, "select e.id, e.slug, e.title, e.start_date as date, e.description as summary, e.image_position as position, m.r2_key, m.url from calendar_event e left join media m on m.id = e.image_media_id where e.id in (select value from json_each(?)) and e.deleted_at is null and e.status = 'published'", JSON.stringify(events))
			: [],
	]);
	const found = new Map<string, LinkedItem>();
	const add = (type: EventLinked["type"], row: Row, base: string | undefined) => {
		if (!base) return;
		const src = srcOf(row.r2_key, row.url);
		found.set(`${type}:${text(row.id)}`, { type, id: text(row.id), title: text(row.title), href: `${base}/${text(row.slug)}`, date: text(row.date).slice(0, 10), summary: text(row.summary), image: src ? { src, position: cleanPosition(text(row.position)) } : null });
	};
	for (const row of postRows) add("post", row, POST_PATHS[text(row.section)]);
	for (const row of eventRows) add("event", row, "/lich-tu-hoc");
	return doc.linked.flatMap((item) => found.get(`${item.type}:${item.id}`) ?? []);
}

type HoldingSource = { id: string; slug: string; series: { slug: string; title: string }; doc: EventDoc; publishedAt: string | null };

/** Phần còn lại của trang một kỳ quanh tài liệu `doc`: ảnh, mục gắn sẵn đang hiện, kỳ trước và kỳ sau đang hiện của cùng dòng. */
export async function completeHolding(db: D1Like, { id, slug, series, doc, publishedAt }: HoldingSource): Promise<Holding> {
	const [media, linked, siblings] = await Promise.all([mediaOf(db, doc), linkedOf(db, doc), getSeries(db, series.slug)]);
	const others = (siblings?.holdings ?? []).filter((h) => h.slug !== slug);
	const isLater = (h: HoldingSummary) => newestFirst(h, { startDate: doc.startDate, endDate: doc.endDate, slug }) < 0;
	const later = others.filter(isLater); // vẫn mới nhất trước: kỳ kế tiếp là phần tử cuối
	return {
		id, slug, path: publicPath(series.slug, slug), series: { ...series, path: publicPath(series.slug) }, doc, media, linked,
		previous: others.find((h) => !isLater(h)) ?? null,
		next: later[later.length - 1] ?? null,
		publishedAt,
	};
}

/** Một kỳ đang hiện với đủ nội dung đã xuất bản, hoặc null. */
export async function getHolding(db: D1Like, seriesSlug: string, slug: string): Promise<Holding | null> {
	if (!seriesSlug || !slug) return null;
	const [row] = await rows(db, `select i.id, i.slug, i.published_json, i.published_at, s.slug as series_slug, s.title as series_title from event_series s join event_instance i on i.series_id = s.id where ${SHOWING} and s.slug = ? and i.slug = ?`, seriesSlug, slug);
	const doc = row ? readEventDoc(row.published_json) : null;
	if (!row || !doc) return null;
	return completeHolding(db, { id: text(row.id), slug: text(row.slug), series: { slug: text(row.series_slug), title: text(row.series_title) }, doc, publishedAt: text(row.published_at) || null });
}

/** Kỳ đang hiện mà một bài hoặc sự kiện thuộc về, hoặc null. Tìm bằng khóa chính của bảng nối. */
export async function holdingOf(db: D1Like, type: EventLinked["type"], id: string): Promise<HoldingRef | null> {
	if (!id) return null;
	const [row] = await rows(
		db,
		`select l.managed, i.slug, s.slug as series_slug, s.title as series_title, ${field("$.title")} as title, ${field("$.startDate")} as start_date, ${field("$.endDate")} as end_date, ${field("$.linked")} as linked
		from event_instance_link l join event_instance i on i.id = l.instance_id join event_series s on s.id = i.series_id
		where l.entity_type = ? and l.entity_id = ? and ${SHOWING}`,
		type === "event" ? "calendar_event" : "post",
		id,
	);
	const holding = row ? summaryOf(row) : null;
	if (!row || !holding) return null;
	// Mục gắn sẵn chỉ tính khi bản đã xuất bản có nó: gắn thêm ở bản nháp thì trang công khai chưa biết.
	if (num(row.managed) !== 1 && !readEventDoc({ title: "x", startDate: holding.startDate, linked: parseList(row.linked) })?.linked.some((item) => item.type === type && item.id === id)) return null;
	return { title: holding.title, seriesTitle: text(row.series_title), seriesPath: publicPath(text(row.series_slug)), path: holding.path, dates: holding.dates };
}

function parseList(value: unknown): unknown {
	try {
		return JSON.parse(text(value));
	} catch {
		return [];
	}
}
