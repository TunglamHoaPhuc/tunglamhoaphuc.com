// Nguồn dữ liệu của trang /tri-tue-phat-phap và bộ nạp trang. `TriTueSource` là đường ranh giữa trang và lớp đọc: trang chỉ hỏi
// qua nó, nên test đưa vào nguồn mẫu, còn chạy thật dùng `repositorySource` (hàm của agent 3 trong hợp đồng).
import { getContentRepository } from "@/lib/tlhp-content/repository";
import type { CategoryCount, ContentRepository, PostSummary, SeriesSummary } from "@/lib/tlhp-content/types";
import { TRI_TUE_SECTION } from "@/lib/wisdom";
import { KINDS, readFeatured, readHeader, readKindBlock, readReading, type Kind, type TriTueBlock } from "@/lib/tlhp-site/triTueSettings";
import { buildTriTuePage, type TriTueInput, type TtPage } from "./model";
import { EMPTY_SHELF, type Shelf } from "@/lib/books/read";
import { loadShelf } from "@/lib/books/shelf";
import { missingBooks, readersOf } from "./readable-books";

export type SourcePage = { items: PostSummary[]; total: number; pageCount: number };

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
	/** Sách nhập ở màn "Sách" của admin; nguồn mẫu không có thì thôi. */
	shelf?(): Promise<Shelf>;
};

/** Nguồn là kho nội dung của site; `draft` đặt bản nháp đè lên cài đặt đã xuất bản (xem thử). */
export function repositorySource(repo: ContentRepository, opts: { draft?: boolean } = {}): TriTueSource {
	return {
		settings: () => repo.getTriTueSettings({ draft: opts.draft }),
		series: () => repo.listSeries(TRI_TUE_SECTION),
		posts: async ({ kind, excludeSeriesParts, page, pageSize }) => {
			const result = await repo.listPosts({ section: TRI_TUE_SECTION, sort: "newest", page, pageSize, kind, excludeSeriesParts });
			return { items: result.items, total: result.total, pageCount: result.pageCount };
		},
		categories: () => repo.listCategories(TRI_TUE_SECTION),
		media: async (ids) => new Map(Object.entries(await repo.resolveMediaUrls(ids))),
		shelf: () => loadShelf(),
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

async function everyPost(source: TriTueSource): Promise<PostSummary[]> {
	const first = await source.posts({ page: 1, pageSize: PAGE_SIZE });
	const items = [...first.items];
	for (let page = 2; page <= first.pageCount; page++) items.push(...(await source.posts({ page, pageSize: PAGE_SIZE })).items);
	return items;
}

/** Dựng cả trang từ một nguồn. */
export async function loadTriTuePageFrom(source: TriTueSource): Promise<TtPage> {
	const [settings, series, categories, shelf] = await Promise.all([
		tolerant("cài đặt trang", () => source.settings(), {} as Partial<Record<TriTueBlock, unknown>>),
		tolerant("các bộ bài", () => source.series(), [] as SeriesSummary[]),
		tolerant("chuyên mục", () => source.categories(), [] as CategoryCount[]),
		tolerant("kệ sách", async () => (await source.shelf?.()) ?? EMPTY_SHELF, EMPTY_SHELF),
	]);

	const byKindEntries = await Promise.all(
		KINDS.map(async (kind) => {
			// Sách: nạp cả danh sách để biết sách nào có trình đọc mà kho chưa có bài (missingBooks), cho kệ và số đếm khớp với trang con.
			const [shown, all] = await Promise.all([source.posts({ kind, excludeSeriesParts: true, pageSize: kind === "book" ? PAGE_SIZE : MAX_ITEMS }), source.posts({ kind, pageSize: 1 })]);
			const extra = kind === "book" ? missingBooks(shown.items, shelf.books) : [];
			return [kind, { items: [...shown.items, ...extra], total: all.total + extra.length }] as const;
		}),
	);
	const byKind = Object.fromEntries(byKindEntries) as TriTueInput["byKind"];

	// Cả danh sách bài chỉ đọc khi có mục ghim cần tìm.
	const hasPins = readFeatured(settings.featured).pins.length > 0 || KINDS.some((kind) => readKindBlock(kind, settings[kind]).pins.length > 0);
	const pool = hasPins ? await everyPost(source) : [];

	const mediaIds = [readHeader(settings.header).imageMediaId, ...readReading(settings.reading).map((card) => card.imageMediaId)].filter((id): id is string => !!id);
	const media = await tolerant("ảnh của trang", () => source.media([...new Set(mediaIds)]), new Map<string, string>());

	return buildTriTuePage({ settings, series, byKind, pool, categories, media, readers: readersOf(shelf.books) });
}

/** Trang chạy thật: nguồn là kho nội dung của site (D1 khi chạy trên Worker). */
export async function loadTriTuePage(opts: { draft?: boolean } = {}): Promise<TtPage> {
	return loadTriTuePageFrom(repositorySource(await getContentRepository(), opts));
}
