// Mô hình của trang /tri-tue-phat-phap: hàm thuần biến cài đặt (đã đọc khoan dung), bài, bộ thành các khối theo đúng thứ tự
// và bật tắt của admin. Không đọc cơ sở dữ liệu ở đây, nên kiểm bằng dữ liệu mẫu được.
import { fitImage, getImageUrl, PLACEHOLDER_IMAGE } from "@/utils/image";
import { imageSrcSet } from "@/lib/tlhp-content/media";
import type { CategoryCount } from "@/lib/tlhp-content/types";
import { dmy } from "@/lib/wisdom";
import { kindOfPost as kindOfSlug } from "../tri-tue-sub/kind";
import {
	KINDS,
	readFeatured,
	readHeader,
	readInvite,
	readKindBlock,
	readLayout,
	readReading,
	type FeaturedSetting,
	type InviteSetting,
	type Kind,
	type KindBlockSetting,
	type Pin,
	type TriTueBlock,
} from "@/lib/tlhp-site/triTueSettings";
import type { PostSummary, SeriesSummary } from "@/lib/tlhp-content/types";
import { bookHref, isShelfOnlyId, type Readers } from "./readable-books";

export const TRI_TUE_PATH = "/tri-tue-phat-phap";

export type TtImage = { src: string; srcSet?: string; sizes: string; width: number; height: number; position: string };

export type TtItem = {
	key: string;
	kind: Kind;
	isSeries: boolean;
	title: string;
	href: string;
	/** Địa chỉ ảnh gốc của mục (đã chuẩn hóa); `ttImage` dựng ảnh đúng khung từ đây. */
	source: string;
	position: string;
	excerpt: string;
	/** dd/mm/yyyy, rỗng khi không rõ. */
	date: string;
	author: string;
	/** Chỉ bộ: số phần. */
	partCount: number;
	/** Chỉ bài pháp âm có ghi thời lượng. */
	duration: string;
	/** "vi" ở bản dịch khi mục chưa có bản dịch đã duyệt. */
	lang?: string;
};

export type TtKindEntry = { kind: Kind; label: string; count: number; anchor: string; href: string; enabled: boolean };

export type TtReadingCard = { id: string; title: string; text: string; ctaLabel: string; ctaHref: string; image: TtImage | null; lang?: string };

export type TtSection =
	| { id: "featured"; items: TtItem[] }
	| { id: Kind; block: KindBlockSetting; items: TtItem[]; moreHref: string; anchor: string }
	| { id: "reading"; cards: TtReadingCard[] }
	| { id: "invite"; invite: InviteSetting };

export type TtPage = {
	header: { title: string; text: string; image: TtImage };
	kinds: TtKindEntry[];
	sections: TtSection[];
};

export type TriTueInput = {
	/** Giá trị thô của getTriTueSettings (thiếu khóa → mặc định). */
	settings: Partial<Record<TriTueBlock, unknown>>;
	series: SeriesSummary[];
	/** Mỗi loại: các bài không thuộc bộ nào (đã sắp mới nhất, ít nhất 8 bài) và tổng số bài của loại (cả phần của bộ). */
	byKind: Record<Kind, { items: PostSummary[]; total: number }>;
	/** Mọi bài của chuyên mục, chỉ cần để tìm mục ghim (rỗng nếu không có ghim). */
	pool: PostSummary[];
	categories: CategoryCount[];
	/** id ảnh thư viện → địa chỉ ảnh. */
	media: ReadonlyMap<string, string>;
	/** Trình đọc của các sách nhập ở admin, theo tên sách. */
	readers?: Readers;
};

export const ANCHORS: Record<Kind, string> = { book: "sach", article: "bai-viet", audio: "phap-am", video: "video" };
const DEFAULT_CATEGORY: Record<Kind, string> = { book: "an-pham-sach", article: "bai-viet", audio: "phap-am", video: "video" };

/** Trang "Xem tất cả" của một loại: slug chuyên mục có trong D1, hoặc slug quen thuộc khi chưa có. */
export function kindHref(kind: Kind, categories: readonly CategoryCount[]): string {
	const hit = categories.filter((c) => kindOfSlug(c.slug) === kind).sort((a, b) => b.count - a.count)[0];
	return `${TRI_TUE_PATH}/${hit?.slug ?? DEFAULT_CATEGORY[kind]}`;
}

// ------------------------------------------------------------------ ảnh

/** Khung ảnh của từng chỗ dùng: bề rộng, chiều cao (tỉ lệ cố định nên CLS 0) và các bậc cho srcset. */
export const SLOTS = {
	large: { w: 800, h: 500, widths: [480, 800, 1200], sizes: "(min-width: 992px) 640px, 100vw" },
	small: { w: 400, h: 250, widths: [320, 480], sizes: "(min-width: 992px) 240px, 40vw" },
	cover: { w: 300, h: 450, widths: [240, 360], sizes: "(min-width: 992px) 220px, 44vw" },
	thumb: { w: 160, h: 160, widths: [160, 320], sizes: "88px" },
	wide: { w: 640, h: 360, widths: [480, 800, 1200], sizes: "(min-width: 992px) 700px, 100vw" },
	card: { w: 640, h: 400, widths: [480, 800], sizes: "(min-width: 992px) 600px, 100vw" },
} as const;
export type Slot = keyof typeof SLOTS;

/** Ảnh của một địa chỉ trong một khung; `null` khi không có địa chỉ. */
export function ttImage(source: string | null | undefined, position: string | undefined, slot: Slot): TtImage | null {
	const raw = getImageUrl(source || "");
	if (!raw) return null;
	const { w, h, widths, sizes } = SLOTS[slot];
	return { src: fitImage(raw, widths[Math.min(1, widths.length - 1)]), srcSet: imageSrcSet(raw, widths), sizes, width: w, height: h, position: position || "center center" };
}

/** Ảnh của một mục, trong khung cần dùng. */
export const itemImage = (item: TtItem, slot: Slot): TtImage | null => ttImage(item.source, item.position, slot);

// ------------------------------------------------------------------ mục

function postItem(post: PostSummary, kind: Kind): TtItem {
	const cover = kind === "book" ? post.media?.cover : null;
	return {
		key: `post:${post.id}`,
		kind,
		isSeries: false,
		title: post.title,
		href: `${TRI_TUE_PATH}/${post.slug}`,
		source: cover || post.thumbnail?.src || post.banner?.src || PLACEHOLDER_IMAGE,
		position: (cover ? "center center" : post.thumbnail?.position || post.banner?.position) || "center center",
		excerpt: post.summary || post.subtitle || "",
		date: dmy(post.publishedDate),
		author: post.media?.bookAuthor || post.author || "",
		partCount: 0,
		duration: post.media?.duration ?? "",
	};
}

function seriesItem(series: SeriesSummary): TtItem {
	return {
		key: `series:${series.id}`,
		kind: series.kind,
		isSeries: true,
		title: series.title,
		href: `${TRI_TUE_PATH}/bo/${series.slug}`,
		source: series.coverUrl || PLACEHOLDER_IMAGE,
		position: "center center",
		excerpt: series.description,
		date: dmy(series.latestDate),
		author: "",
		partCount: series.partCount,
		duration: "",
	};
}

type Candidate = { item: TtItem; date: string };

/** Bài (không thuộc bộ) và bộ của một loại, mới nhất trước. */
function candidatesOf(kind: Kind, input: TriTueInput): Candidate[] {
	const posts = input.byKind[kind].items.filter((p) => !p.series).map((p) => ({ item: postItem(p, kind), date: p.publishedDate }));
	const series = input.series.filter((s) => s.kind === kind && s.partCount > 0).map((s) => ({ item: seriesItem(s), date: s.latestDate }));
	return [...posts, ...series].sort((a, b) => b.date.localeCompare(a.date) || a.item.title.localeCompare(b.item.title, "vi"));
}

function kindOfPost(post: PostSummary, input: TriTueInput): Kind {
	return KINDS.find((k) => input.byKind[k].items.some((p) => p.id === post.id)) ?? post.kind ?? kindOfSlug(post.category.slug);
}

/** Mục ghim còn tồn tại, theo thứ tự đã ghim; mục trỏ tới thứ không còn (hoặc bộ chưa có phần nào) bị bỏ qua. */
function resolvePins(pins: readonly Pin[], input: TriTueInput): TtItem[] {
	const out: TtItem[] = [];
	for (const pin of pins) {
		if (pin.type === "series") {
			const series = input.series.find((s) => s.id === pin.id && s.partCount > 0);
			if (series) out.push(seriesItem(series));
			continue;
		}
		const post = input.pool.find((p) => p.id === pin.id) ?? KINDS.flatMap((k) => input.byKind[k].items).find((p) => p.id === pin.id);
		if (post) out.push(postItem(post, kindOfPost(post, input)));
	}
	return out;
}

const dedupe = (items: TtItem[]) => {
	const seen = new Set<string>();
	return items.filter((item) => (seen.has(item.key) ? false : (seen.add(item.key), true)));
};

const postId = (item: TtItem) => item.key.replace(/^post:/, "");

/** Kệ sách mở thẳng trình đọc (RV-24.1; khối Nổi bật vẫn dẫn tới bài giới thiệu). `count` của admin chỉ cắt sách của kho, sách nối thêm luôn đứng sau. */
function shelfItems(all: TtItem[], count: number, readers?: Readers): TtItem[] {
	const own = all.filter((item) => !isShelfOnlyId(postId(item))).slice(0, count);
	return [...own.map((item) => ({ ...item, href: bookHref(postId(item), item.title, item.href, readers) })), ...all.filter((item) => isShelfOnlyId(postId(item)))];
}

type KindSection = Extract<TtSection, { id: Kind }>;

function kindSection(kind: Kind, input: TriTueInput): KindSection {
	const block = readKindBlock(kind, input.settings[kind]);
	const pinned = resolvePins(block.pins, input).filter((item) => item.kind === kind);
	const all = dedupe([...pinned, ...candidatesOf(kind, input).map((c) => c.item)]);
	const items = kind === "book" ? shelfItems(all, block.count, input.readers) : all.slice(0, block.count);
	return { id: kind, block, items, moreHref: kindHref(kind, input.categories), anchor: ANCHORS[kind] };
}

function featuredSection(featured: FeaturedSetting, input: TriTueInput): Extract<TtSection, { id: "featured" }> {
	const pinned = featured.mode === "pinned" ? resolvePins(featured.pins, input) : [];
	// Tự động, hoặc ghim chưa đủ ba mục còn sống: lấy mới nhất trong cả bốn loại cho đủ.
	const newest = KINDS.flatMap((kind) => candidatesOf(kind, input)).sort((a, b) => b.date.localeCompare(a.date));
	return { id: "featured", items: dedupe([...pinned, ...newest.map((c) => c.item)]).slice(0, 3) };
}

const isKind = (id: string): id is Kind => (KINDS as readonly string[]).includes(id);

// ------------------------------------------------------------------ cả trang

export function buildTriTuePage(input: TriTueInput): TtPage {
	const header = readHeader(input.settings.header);
	const headerSource = (header.imageMediaId && input.media.get(header.imageMediaId)) || PLACEHOLDER_IMAGE;
	const headerImage = {
		...(ttImage(headerSource, header.imagePosition, "wide") as TtImage),
		src: fitImage(getImageUrl(headerSource), 1280),
		srcSet: imageSrcSet(getImageUrl(headerSource), [640, 1280, 1920]),
		sizes: "100vw",
		width: 1280,
		height: 480,
	};

	const layout = readLayout(input.settings.layout);
	const blocks = new Map(KINDS.map((kind) => [kind, kindSection(kind, input)] as const));

	const kinds: TtKindEntry[] = [];
	for (const row of layout) {
		if (!isKind(row.id)) continue;
		const block = blocks.get(row.id)!;
		kinds.push({
			kind: row.id,
			label: block.block.title,
			count: input.byKind[row.id].total,
			anchor: ANCHORS[row.id],
			// Khối tắt hoặc không có mục nào: thanh dẫn thẳng tới trang con thay vì một mốc không có.
			href: row.enabled && block.items.length ? `#${ANCHORS[row.id]}` : block.moreHref,
			enabled: row.enabled,
		});
	}

	const sections: TtSection[] = [];
	for (const row of layout) {
		if (!row.enabled) continue;
		if (row.id === "featured") {
			const featured = featuredSection(readFeatured(input.settings.featured), input);
			if (featured.items.length) sections.push(featured);
		} else if (isKind(row.id)) {
			const block = blocks.get(row.id)!;
			if (block.items.length) sections.push(block);
		} else if (row.id === "reading") {
			const cards = readReading(input.settings.reading)
				.filter((card) => card.enabled && card.title.trim())
				.map((card) => ({
					id: card.id,
					title: card.title,
					text: card.text,
					ctaLabel: card.ctaLabel,
					ctaHref: card.ctaHref,
					image: ttImage(card.imageMediaId ? input.media.get(card.imageMediaId) : null, "center center", "card"),
				}));
			if (cards.length) sections.push({ id: "reading", cards });
		} else if (row.id === "invite") {
			sections.push({ id: "invite", invite: readInvite(input.settings.invite) });
		}
	}

	return { header: { title: header.title, text: header.text, image: headerImage }, kinds, sections };
}
