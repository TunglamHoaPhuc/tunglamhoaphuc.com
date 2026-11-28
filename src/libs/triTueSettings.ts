// Trang Trí Tuệ Phật Pháp: the blocks the admin edits (setting keys page.tri-tue.<block>, drafts at <key>.draft).
// The admin validates what it stores with these schemas; the public page reads the stored JSON with the tolerant
// readers below (every valid field kept, the rest dropped) and falls back to TRI_TUE_DEFAULTS, so a missing or bad
// setting can never empty or break the page. This file is copied to V3 (src/lib/tlhp-site/triTueSettings.ts) with
// a parity test; change both together. It imports nothing from homeSettings.ts: the two pages stay independent.
import { z } from "zod";

/** A link on this site ("/gioi-thieu") or an https address; nothing else (no javascript:, no //host). */
export const safeHref = (value: string) => value === "" || (value.startsWith("/") && !value.startsWith("//") && !/[\s\\]/.test(value)) || /^https:\/\/[^\s]+$/.test(value);

const short = (max: number) => z.string().trim().max(max, `Tối đa ${max} ký tự.`);
const href = z.string().trim().max(300).refine(safeHref, "Đường dẫn phải bắt đầu bằng / hoặc https://.");
const mediaId = z.string().trim().max(80).nullable();

/** The four kinds of a post, as `mediaTypeOf` tells them (V3 src/lib/wisdom.ts). */
export const KINDS = ["book", "article", "audio", "video"] as const;
export type Kind = (typeof KINDS)[number];

/** An item the editor pinned: a post or a series (bộ), by its id. A pin to something gone is skipped by the page. */
export const pinSchema = z.object({ type: z.enum(["post", "series"]), id: z.string().trim().min(1).max(80) });
export type Pin = z.infer<typeof pinSchema>;

export const headerSchema = z.object({
	title: short(120).min(1, "Nhập tiêu đề."),
	text: short(300),
	imageMediaId: mediaId,
	imagePosition: z.string().trim().max(30),
});
export type HeaderSetting = z.infer<typeof headerSchema>;

/** The blocks after the header and the kind bar, in the order the page shows them. */
export const SECTION_IDS = ["featured", "book", "article", "audio", "video", "reading", "invite"] as const;
export type SectionId = (typeof SECTION_IDS)[number];
export const layoutSchema = z
	.array(z.object({ id: z.enum(SECTION_IDS), enabled: z.boolean() }))
	.max(SECTION_IDS.length)
	.refine((rows) => new Set(rows.map((row) => row.id)).size === rows.length, "Có hai khối trùng nhau.");
export type LayoutSetting = z.infer<typeof layoutSchema>;

export const featuredSchema = z.object({ mode: z.enum(["auto", "pinned"]), pins: z.array(pinSchema).max(3, "Tối đa 3 mục ghim.") });
export type FeaturedSetting = z.infer<typeof featuredSchema>;

/** One block per kind (setting keys page.tri-tue.book / article / audio / video). */
export const kindBlockSchema = z.object({
	title: short(80).min(1, "Nhập tiêu đề."),
	lead: short(240),
	count: z.number().int().min(3).max(8),
	pins: z.array(pinSchema).max(4, "Tối đa 4 mục ghim."),
	moreLabel: short(40),
});
export type KindBlockSetting = z.infer<typeof kindBlockSchema>;

export const readingCardSchema = z.object({
	id: z.enum(["di-qua-kho-vui", "hoc-tieng-tang"]),
	enabled: z.boolean(),
	title: short(120),
	text: short(400),
	imageMediaId: mediaId,
	ctaLabel: short(40),
	ctaHref: href,
});
export const readingSchema = z.array(readingCardSchema).max(2);
export type ReadingCardSetting = z.infer<typeof readingCardSchema>;

export const inviteSchema = z.object({ title: short(120), text: short(300), ctaLabel: short(40), ctaHref: href });
export type InviteSetting = z.infer<typeof inviteSchema>;

export const TRI_TUE_BLOCKS = {
	header: { key: "page.tri-tue.header", schema: headerSchema, label: "Đầu trang" },
	layout: { key: "page.tri-tue.layout", schema: layoutSchema, label: "Bố cục" },
	featured: { key: "page.tri-tue.featured", schema: featuredSchema, label: "Nổi bật" },
	book: { key: "page.tri-tue.book", schema: kindBlockSchema, label: "Sách & Ấn phẩm" },
	article: { key: "page.tri-tue.article", schema: kindBlockSchema, label: "Bài viết" },
	audio: { key: "page.tri-tue.audio", schema: kindBlockSchema, label: "Pháp âm" },
	video: { key: "page.tri-tue.video", schema: kindBlockSchema, label: "Video" },
	reading: { key: "page.tri-tue.reading", schema: readingSchema, label: "Phòng đọc" },
	invite: { key: "page.tri-tue.invite", schema: inviteSchema, label: "Cuối trang" },
} as const;
export type TriTueBlock = keyof typeof TRI_TUE_BLOCKS;
export const isTriTueBlock = (value: string): value is TriTueBlock => Object.hasOwn(TRI_TUE_BLOCKS, value);

/** What the page shows when a block has no setting. The admin forms start from these too. */
export const TRI_TUE_DEFAULTS = {
	header: { title: "Trí Tuệ Phật Pháp", text: "Tổng hợp bài viết, câu chuyện, pháp âm & video lưu thông pháp bảo của Tùng Lâm Hòa Phúc.", imageMediaId: null, imagePosition: "center 25%" } as HeaderSetting,
	layout: SECTION_IDS.map((id) => ({ id, enabled: true })) as LayoutSetting,
	featured: { mode: "auto", pins: [] } as FeaturedSetting,
	book: { title: "Sách & Ấn phẩm", lead: "", count: 4, pins: [], moreLabel: "Xem tất cả sách" } as KindBlockSetting,
	article: { title: "Bài viết", lead: "", count: 5, pins: [], moreLabel: "Xem tất cả bài viết" } as KindBlockSetting,
	audio: { title: "Pháp âm", lead: "", count: 5, pins: [], moreLabel: "Xem tất cả pháp âm" } as KindBlockSetting,
	video: { title: "Video", lead: "", count: 4, pins: [], moreLabel: "Xem tất cả video" } as KindBlockSetting,
	reading: [
		{ id: "di-qua-kho-vui", enabled: true, title: "Đi Qua Khổ Vui Cuộc Đời", text: "Quyển 1 · Sa Môn Vô Trí (hiệu Thích Tâm Hòa). Đọc toàn văn trên trang.", imageMediaId: null, ctaLabel: "Đọc sách", ctaHref: "/tri-tue-phat-phap/di-qua-kho-vui-cuoc-doi" },
		{ id: "hoc-tieng-tang", enabled: true, title: "Học Tiếng Tạng (Sara Book)", text: "Học tiếng Tạng qua bộ giáo trình Sara Book, có giọng đọc và trợ lý AI.", imageMediaId: null, ctaLabel: "Vào học ngay", ctaHref: "/tri-tue-phat-phap/hoc-tieng-tang" },
	] as ReadingCardSetting[],
	invite: { title: "Tìm điều quý vị cần", text: "Gõ một từ trong tên bài, tên bộ hoặc nội dung; gõ không dấu cũng được.", ctaLabel: "Tìm trong kho", ctaHref: "/tim-kiem" } as InviteSetting,
};

/** Items per page on the four sub-pages (/tri-tue-phat-phap/<category>). */
export const SUBPAGE_SIZE = 12;

// ------------------------------------------------------------------ tolerant readers (public site)
// Each returns the block with every invalid field replaced by its default, so the page always has a full value.

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

function mergeFields<T extends Record<string, unknown>>(raw: unknown, schema: z.ZodObject<z.ZodRawShape>, defaults: T): T {
	if (!isObject(raw)) return defaults;
	const out: Record<string, unknown> = { ...defaults };
	for (const [name, field] of Object.entries(schema.shape)) {
		const parsed = (field as z.ZodType).safeParse(raw[name]);
		if (parsed.success) out[name] = parsed.data;
	}
	return out as T;
}

const validPins = (raw: unknown, max: number): Pin[] => (Array.isArray(raw) ? raw.flatMap((item) => (pinSchema.safeParse(item).success ? [item as Pin] : [])).slice(0, max) : []);

export const readHeader = (raw: unknown): HeaderSetting => mergeFields(raw, headerSchema, TRI_TUE_DEFAULTS.header);

/** The saved order first, then any block the saved list lacks (a block added later still shows), each on unless saved off. */
export function readLayout(raw: unknown): LayoutSetting {
	const saved = Array.isArray(raw) ? raw.flatMap((row) => (isObject(row) && (SECTION_IDS as readonly unknown[]).includes(row.id) ? [{ id: row.id as SectionId, enabled: row.enabled !== false }] : [])) : [];
	const seen = new Set<SectionId>();
	const rows = saved.filter((row) => (seen.has(row.id) ? false : (seen.add(row.id), true)));
	return [...rows, ...SECTION_IDS.filter((id) => !seen.has(id)).map((id) => ({ id, enabled: true }))];
}

export function readFeatured(raw: unknown): FeaturedSetting {
	if (!isObject(raw)) return TRI_TUE_DEFAULTS.featured;
	return { mode: raw.mode === "pinned" ? "pinned" : "auto", pins: validPins(raw.pins, 3) };
}

export function readKindBlock(kind: Kind, raw: unknown): KindBlockSetting {
	const base = mergeFields(raw, kindBlockSchema.omit({ pins: true }), TRI_TUE_DEFAULTS[kind]);
	return { ...base, pins: isObject(raw) ? validPins(raw.pins, 4) : [] };
}

export function readReading(raw: unknown): ReadingCardSetting[] {
	const saved = Array.isArray(raw) ? raw : [];
	return TRI_TUE_DEFAULTS.reading.map((card) => {
		const mine = saved.find((item) => isObject(item) && item.id === card.id);
		return mine ? mergeFields(mine, readingCardSchema, card) : card;
	});
}

export const readInvite = (raw: unknown): InviteSetting => mergeFields(raw, inviteSchema, TRI_TUE_DEFAULTS.invite);
