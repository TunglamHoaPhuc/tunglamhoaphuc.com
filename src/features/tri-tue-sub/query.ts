// Danh sách của các trang con: gom bài và bộ thành mục, lọc theo loại, tìm, sắp xếp và cắt trang 12 mục ở máy chủ.
// Cùng cách với src/lib/dong-chay.ts: trình duyệt chỉ nhận 12 mục mỗi lần.
import { imageSrcSet } from "@/lib/tlhp-content/media";
import type { CategoryCount, ContentRepository, PostSummary, SeriesSummary } from "@/lib/tlhp-content/types";
import { toPostRecord } from "@/lib/v3-data";
import { dmy, TRI_TUE_SECTION } from "@/lib/wisdom";
import { fitImage, getImageUrl } from "@/utils/image";
import { READER_GROUPS, readGroups, type ReaderGroup } from "@/lib/books/document";
import type { Shelf } from "@/lib/books/read";
import { loadShelf } from "@/lib/books/shelf";
import { bookHref, missingBooks, readersOf, type Readers } from "../tri-tue/readable-books";
import { IMAGE_BOX } from "./image-box";
import { kindOfPost } from "./kind";
import { seriesList } from "./source";
import { SUB_KINDS, type SubItem, type SubKind, type SubPageData } from "./types";

export const SUB_PAGE_SIZE = 12;
export const SUB_SORTS = ["moi-nhat", "xem-nhieu"] as const;
export type SubSort = (typeof SUB_SORTS)[number];
export const MAX_PAGE = 500;
export const MAX_Q = 80;

export type SubQuery = { kind?: string | null; muc?: string | null; sort?: string | null; q?: string | null; page?: number | null; /** Nhóm độc giả (RV-24.8), chỉ lọc sách. */ nhom?: string | null };
export type SubFilter = { kind: SubKind | "all"; muc: string; sort: SubSort; q: string; page: number };

/** Loại của một slug chuyên mục, theo đúng quy tắc mediaTypeOf của hợp đồng. */
export const kindOfSlug = (slug: string): SubKind => kindOfPost(slug);

const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/i;

/** Giới hạn tham số: loại lạ → tất cả, sắp xếp lạ → mới nhất, trang ngoài 1..MAX_PAGE → 1, tìm kiếm cắt còn MAX_Q ký tự. */
export function normalizeSubQuery(input: SubQuery): SubFilter {
	const kind = (SUB_KINDS as readonly string[]).includes(input.kind ?? "") ? (input.kind as SubKind) : "all";
	const sort = (SUB_SORTS as readonly string[]).includes(input.sort ?? "") ? (input.sort as SubSort) : "moi-nhat";
	const muc = input.muc && SLUG.test(input.muc) ? input.muc : "";
	const q = (input.q ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_Q);
	const n = Math.floor(Number(input.page));
	const page = Number.isFinite(n) && n >= 1 ? Math.min(n, MAX_PAGE) : 1;
	return { kind, muc, sort, q, page };
}

/** Chữ thường, bỏ dấu: "Pháp Âm" khớp "phap am". */
export const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();

/** Văn bản để tìm: bỏ dấu, chỉ còn chữ và số cách nhau một dấu cách, có dấu cách đầu để khớp đầu từ. */
const searchable = (s: string) => ` ${fold(s).replace(/[^a-z0-9]+/g, " ").trim()}`;

function toImage(url: string, position: string, kind: SubKind): SubItem["image"] {
	const src = getImageUrl(url);
	if (!src) return null;
	const box = IMAGE_BOX[kind];
	return { src: fitImage(src, box.width), srcSet: imageSrcSet(src, box.widths), position: position || "center center" };
}

const tagOf = (p: PostSummary) => p.subtitle || p.category.name || "Trí Tuệ Phật Pháp";
const excerptOf = (p: PostSummary) => p.summary || p.subtitle || "";

export function postToItem(p: PostSummary, kind: SubKind, order?: number, readers?: Readers): SubItem {
	const rec = toPostRecord(p);
	const cover = kind === "book" ? p.media?.cover : null;
	return {
		key: `p-${p.id}`,
		title: p.title,
		href: kind === "book" ? bookHref(p.id, p.title, `/tri-tue-phat-phap/${p.slug}`, readers) : `/tri-tue-phat-phap/${p.slug}`,
		kind,
		tag: tagOf(p),
		date: dmy(p.publishedDate || ""),
		views: p.views > 0 ? p.views : 0,
		excerpt: excerptOf(p),
		image: cover ? toImage(cover, "center center", kind) : toImage(rec.thumbnailUrl, rec.thumbnailPosition, kind),
		...(p.media?.duration && kind === "audio" ? { duration: p.media.duration } : {}),
		...(p.media?.bookAuthor && kind === "book" ? { author: p.media.bookAuthor } : {}),
		...(order ? { order } : {}),
	};
}

export function seriesToItem(s: SeriesSummary): SubItem {
	return {
		key: `s-${s.id}`,
		title: s.title,
		href: `/tri-tue-phat-phap/bo/${s.slug}`,
		kind: s.kind,
		tag: "Bộ bài",
		date: dmy(s.latestDate || ""),
		views: s.viewsTotal > 0 ? s.viewsTotal : 0,
		excerpt: s.description,
		image: s.coverUrl ? toImage(s.coverUrl, "center center", s.kind) : null,
		isSeries: true,
		partCount: s.partCount,
	};
}

/** Một dòng để lọc và sắp xếp: chỉ giữ thứ cần cho việc đó; thẻ (SubItem, có ảnh srcset) chỉ dựng cho 12 mục của trang được chọn. */
type Entry = { title: string; date: string; views: number; text: string; /** Nhóm độc giả của sách; loại khác không có. */ groups?: readonly ReaderGroup[]; build: () => SubItem };

const collator = new Intl.Collator("vi", { sensitivity: "base", numeric: true });

async function allSummaries(repo: ContentRepository, kind: SubKind | "all"): Promise<PostSummary[]> {
	const base = { section: TRI_TUE_SECTION, sort: "newest" as const, pageSize: 60, excludeSeriesParts: true, ...(kind === "all" ? {} : { kind }) };
	const first = await repo.listPosts({ ...base, page: 1 });
	const items = [...first.items];
	for (let p = 2; p <= first.pageCount; p++) items.push(...(await repo.listPosts({ ...base, page: p })).items);
	return items;
}

export async function subEntries(repo: ContentRepository, kind: SubKind | "all", muc: string, shelfOf: () => Promise<Shelf> = loadShelf): Promise<Entry[]> {
	const withBooks = !muc && (kind === "all" || kind === "book");
	const [posts, shelf] = await Promise.all([allSummaries(repo, kind), withBooks ? shelfOf() : null]);
	const readers = readersOf(shelf?.books ?? []);
	const groups: Record<string, readonly ReaderGroup[]> = { ...shelf?.oldGroups, ...Object.fromEntries((shelf?.books ?? []).map((book) => [book.slug, book.audiences])) };
	const groupsOf = (p: PostSummary) => groups[bookHref(p.id, p.title, p.slug, readers).split("/").pop() ?? ""];
	const kindOf = (p: PostSummary) => p.kind ?? kindOfPost(p.category.slug, p.title);
	const entries: Entry[] = [];
	// Sách có trình đọc mà kho chưa có bài đi cùng các sách của kho, trước khi lọc, tìm và cắt trang.
	for (const p of [...posts, ...missingBooks(posts.filter((p) => !p.series && kindOf(p) === "book"), shelf?.books)]) {
		const k = kindOf(p);
		// Phần của một bộ hiện trong bộ, không hiện lẻ.
		if (p.series) continue;
		if (kind !== "all" && k !== kind) continue;
		if (muc && k === "article" && p.category.slug !== muc) continue;
		entries.push({ title: p.title, date: p.publishedDate || "", views: p.views, text: searchable(`${p.title} ${tagOf(p)} ${excerptOf(p)}`), ...(k === "book" ? { groups: groupsOf(p) } : {}), build: () => postToItem(p, k, undefined, readers) });
	}
	// Bộ hiện thành một mục; trang của một chuyên mục bài viết cụ thể (muc) không kèm bộ.
	if (!muc) {
		for (const s of await seriesList(repo)) {
			if (kind !== "all" && s.kind !== kind) continue;
			entries.push({ title: s.title, date: s.latestDate || "", views: s.viewsTotal, text: searchable(`${s.title} ${s.description}`), build: () => seriesToItem(s) });
		}
	}
	return entries;
}

const byDate = (a: Entry, b: Entry) => b.date.localeCompare(a.date) || collator.compare(a.title, b.title);
const byViews = (a: Entry, b: Entry) => b.views - a.views || byDate(a, b);

/** Nhóm độc giả còn ít nhất một sách ở trang Ấn Phẩm & Sách, theo thứ tự của READER_GROUPS. Rỗng thì trang không hiện bộ lọc. */
export async function subGroups(repo: ContentRepository, shelfOf?: () => Promise<Shelf>): Promise<{ key: ReaderGroup; name: string }[]> {
	const used = new Set((await subEntries(repo, "book", "", shelfOf)).flatMap((entry) => entry.groups ?? []));
	return READER_GROUPS.filter((group) => used.has(group.key));
}

export async function subPage(input: SubQuery, repo: ContentRepository, shelfOf?: () => Promise<Shelf>): Promise<SubPageData> {
	const f = normalizeSubQuery(input);
	let list = await subEntries(repo, f.kind, f.muc, shelfOf);
	const [group] = f.kind === "book" ? readGroups([input.nhom]) : [];
	if (group) list = list.filter((entry) => entry.groups?.includes(group));
	if (f.q) {
		// Mỗi từ khóa phải là đầu của một từ ("vu" khớp "vu lan", không khớp "nhu").
		const terms = fold(f.q).replace(/[^a-z0-9]+/g, " ").split(" ").filter(Boolean);
		list = list.filter((e) => terms.every((t) => e.text.includes(` ${t}`)));
	}
	list.sort(f.sort === "xem-nhieu" ? byViews : byDate);
	const pageCount = Math.max(1, Math.ceil(list.length / SUB_PAGE_SIZE));
	const page = Math.min(f.page, pageCount);
	return { items: list.slice((page - 1) * SUB_PAGE_SIZE, page * SUB_PAGE_SIZE).map((e) => e.build()), total: list.length, pageCount, page };
}

// ── Chuyên mục có trang con ─────────────────────────────────────────────────

export type SubCategory = CategoryCount & { kind: SubKind; muc: string };

/**
 * Chuyên mục của section có slug này và còn bài hiển thị, hoặc null. Slug trùng slug bài thì chuyên mục thắng (tuyến [slug] hỏi đây trước).
 * `muc` khác rỗng khi có nhiều chuyên mục cùng loại "article": mỗi trang chỉ liệt kê bài của chuyên mục đó.
 */
export async function findSubCategory(repo: ContentRepository, slug: string): Promise<SubCategory | null> {
	let cats: CategoryCount[];
	try {
		cats = await repo.listCategories(TRI_TUE_SECTION);
	} catch {
		return null;
	}
	const cat = cats.find((c) => c.slug === slug && c.count > 0);
	if (!cat) return null;
	const kind = kindOfSlug(cat.slug);
	const sameKind = cats.filter((c) => c.count > 0 && kindOfSlug(c.slug) === kind);
	return { ...cat, kind, muc: kind === "article" && sameKind.length > 1 ? cat.slug : "" };
}

/**
 * `muc` của API công khai phải là slug một chuyên mục của section còn bài hiển thị; slug lạ là yêu cầu sai (route trả 400), không để nó
 * đi tiếp vào việc dựng danh sách. Rỗng nghĩa là không lọc theo chuyên mục.
 */
export async function isKnownMuc(repo: ContentRepository, muc: string): Promise<boolean> {
	if (!muc) return true;
	try {
		return (await repo.listCategories(TRI_TUE_SECTION)).some((c) => c.slug === muc && c.count > 0);
	} catch {
		return false;
	}
}
