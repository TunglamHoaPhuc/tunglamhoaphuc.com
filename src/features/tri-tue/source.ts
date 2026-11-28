// Nguồn dữ liệu của trang /tri-tue-phat-phap và bộ nạp trang. `TriTueSource` là đường ranh giữa trang và lớp đọc: trang chỉ hỏi
// qua nó, nên test đưa vào nguồn mẫu, còn chạy thật dùng `repositorySource` (hàm của agent 3 trong hợp đồng).
import { MEDIA_BASE, mediaUrl } from "@/lib/tlhp-content/media";
import { getContentRepository } from "@/lib/tlhp-content/repository";
import type { D1Like } from "@/lib/tlhp-content/sources/d1";
import type { CategoryCount, ContentRepository } from "@/lib/tlhp-content/types";
import { siteDb } from "@/lib/v3-db";
import { TRI_TUE_SECTION } from "@/lib/wisdom";
import { KINDS, readFeatured, readHeader, readKindBlock, readReading, type Kind, type TriTueBlock } from "@/lib/tlhp-site/triTueSettings";
import type { SeriesSummary, TriTuePost } from "./contract";
import { buildTriTuePage, type TriTueInput, type TtPage } from "./model";

export type SourcePage = { items: TriTuePost[]; total: number; pageCount: number };

export type TriTueSource = {
	/** Giá trị thô của các khối cài đặt (thiếu khóa → không có trong kết quả). */
	settings(): Promise<Partial<Record<TriTueBlock, unknown>>>;
	/** Bộ đã xuất bản, còn ít nhất một phần hiển thị. Chưa có bảng bộ → rỗng. */
	series(): Promise<SeriesSummary[]>;
	/** Bài mới nhất trước; `kind` lọc theo loại, `excludeSeriesParts` bỏ các bài là phần của một bộ. */
	posts(query: { kind?: Kind; excludeSeriesParts?: boolean; page?: number; pageSize: number }): Promise<SourcePage>;
	categories(): Promise<CategoryCount[]>;
	/** id ảnh thư viện → địa chỉ ảnh (id không còn thì không có trong kết quả). */
	media(ids: string[]): Promise<Map<string, string>>;
};

type Row = Record<string, unknown>;

/** Địa chỉ ảnh của các dòng bảng `media`: khóa R2 qua /anh-goc/, hoặc địa chỉ cũ đã chuẩn hóa. */
export async function mediaFromDb(db: D1Like | null, ids: string[]): Promise<Map<string, string>> {
	const out = new Map<string, string>();
	if (!db || !ids.length) return out;
	const marks = ids.map(() => "?").join(",");
	const rows = (await db.prepare(`select id, r2_key, url from media where id in (${marks}) and deleted_at is null`).bind(...ids).all<Row>()).results;
	for (const row of rows) {
		const src = typeof row.r2_key === "string" && row.r2_key ? `${MEDIA_BASE}/${row.r2_key}` : typeof row.url === "string" ? mediaUrl(row.url) : null;
		if (typeof row.id === "string" && src) out.set(row.id, src);
	}
	return out;
}

/** Các hàm của hợp đồng nằm trên ContentRepository; thiếu (lớp đọc cũ) thì coi như không có bộ và không có cài đặt. */
type ContractRepository = ContentRepository & {
	getTriTueSettings?(opts?: { draft?: boolean }): Promise<Partial<Record<TriTueBlock, unknown>>>;
	listSeries?(section: string): Promise<SeriesSummary[]>;
};

export function repositorySource(repo: ContractRepository, db: D1Like | null, opts: { draft?: boolean } = {}): TriTueSource {
	return {
		settings: async () => (typeof repo.getTriTueSettings === "function" ? await repo.getTriTueSettings({ draft: opts.draft }) : {}),
		series: async () => (typeof repo.listSeries === "function" ? await repo.listSeries(TRI_TUE_SECTION) : []),
		posts: async ({ kind, excludeSeriesParts, page, pageSize }) => {
			const query = { section: TRI_TUE_SECTION, sort: "newest", page, pageSize, kind, excludeSeriesParts } as Parameters<ContentRepository["listPosts"]>[0];
			const result = await repo.listPosts(query);
			return { items: result.items as TriTuePost[], total: result.total, pageCount: result.pageCount };
		},
		categories: () => repo.listCategories(TRI_TUE_SECTION),
		media: (ids) => mediaFromDb(db, ids),
	};
}

const failed = (what: string, error: unknown) => console.error(`tri-tue: không đọc được ${what}, dùng mặc định`, error);

/** Chỉ cài đặt, bộ và ảnh được phép hỏng (trang rơi về mặc định); bài viết hỏng thì lỗi đi lên như mọi trang khác. */
const tolerant = async <T>(what: string, work: () => Promise<T>, fallback: T): Promise<T> => {
	try {
		return await work();
	} catch (error) {
		failed(what, error);
		return fallback;
	}
};

const PAGE_SIZE = 60;
const MAX_ITEMS = 8;

async function everyPost(source: TriTueSource): Promise<TriTuePost[]> {
	const first = await source.posts({ page: 1, pageSize: PAGE_SIZE });
	const items = [...first.items];
	for (let page = 2; page <= first.pageCount; page++) items.push(...(await source.posts({ page, pageSize: PAGE_SIZE })).items);
	return items;
}

/** Dựng cả trang từ một nguồn. */
export async function loadTriTuePageFrom(source: TriTueSource): Promise<TtPage> {
	const [settings, series, categories] = await Promise.all([
		tolerant("cài đặt trang", () => source.settings(), {} as Partial<Record<TriTueBlock, unknown>>),
		tolerant("các bộ bài", () => source.series(), [] as SeriesSummary[]),
		tolerant("chuyên mục", () => source.categories(), [] as CategoryCount[]),
	]);

	const byKindEntries = await Promise.all(
		KINDS.map(async (kind) => {
			const [shown, all] = await Promise.all([source.posts({ kind, excludeSeriesParts: true, pageSize: MAX_ITEMS }), source.posts({ kind, pageSize: 1 })]);
			return [kind, { items: shown.items, total: all.total }] as const;
		}),
	);
	const byKind = Object.fromEntries(byKindEntries) as TriTueInput["byKind"];

	// Cả danh sách bài chỉ đọc khi có mục ghim cần tìm.
	const hasPins = readFeatured(settings.featured).pins.length > 0 || KINDS.some((kind) => readKindBlock(kind, settings[kind]).pins.length > 0);
	const pool = hasPins ? await everyPost(source) : [];

	const mediaIds = [readHeader(settings.header).imageMediaId, ...readReading(settings.reading).map((card) => card.imageMediaId)].filter((id): id is string => !!id);
	const media = await tolerant("ảnh của trang", () => source.media([...new Set(mediaIds)]), new Map<string, string>());

	return buildTriTuePage({ settings, series, byKind, pool, categories, media });
}

/** Trang chạy thật: nguồn là kho nội dung của site (D1 khi chạy trên Worker). */
export async function loadTriTuePage(opts: { draft?: boolean } = {}): Promise<TtPage> {
	const repo = (await getContentRepository()) as ContractRepository;
	const db = await siteDb().catch(() => null);
	const { withInterimData } = await import("./sample");
	return loadTriTuePageFrom(withInterimData(repositorySource(repo, db, opts), repo));
}
