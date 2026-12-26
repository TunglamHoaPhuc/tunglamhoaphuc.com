// Trang Kho Ảnh Tư Liệu: what the admin edits (setting keys page.kho-anh.header and page.kho-anh.moc, drafts at <key>.draft).
// The admin validates what it stores with the schemas; the public page reads the stored JSON with the tolerant readers
// below, so a missing or bad setting can never empty or break the page. This file is self-contained (it imports zod and
// nothing else) and is copied byte for byte to V3 (src/lib/tlhp-site/khoAnhSettings.ts); change both together.
//
// The readers take the parsed JSON of setting.value (pass null when there is no row or the JSON is broken):
//   readKhoAnh(rawHeader, rawMoc) -> { header, mocTheoNam }
//     header      every field filled: what was saved where it is valid, else the default.
//     mocTheoNam  { [year]: mốc }, the ENABLED mốc only. A year without an entry has no label, text or picture of its own;
//                 which years exist is decided by the pictures in the archive, not by this setting.
// A picture is a library media id (or null). The caller turns it into an address: the row of `media` with that id and
// deleted_at IS NULL, `/anh-goc/<bucket>/<r2_key>` when r2_key is set, else the site's mediaUrl(url), else url.
// No row means no picture.
import { z } from "zod";

export const KHO_ANH_KEYS = { header: "page.kho-anh.header", moc: "page.kho-anh.moc" } as const;

export const KHO_ANH_LIMITS = { title: 120, lead: 300, position: 30, label: 80, text: 600, rows: 80, yearFrom: 1900, yearTo: 2100 } as const;

const short = (max: number) => z.string().trim().max(max, `Tối đa ${max} ký tự.`);
const mediaId = z
	.string()
	.trim()
	.max(80)
	.nullable()
	.transform((value) => value || null);
const YEAR_MESSAGE = `Nhập năm từ ${KHO_ANH_LIMITS.yearFrom} đến ${KHO_ANH_LIMITS.yearTo}.`;
const year = z.number(YEAR_MESSAGE).int(YEAR_MESSAGE).min(KHO_ANH_LIMITS.yearFrom, YEAR_MESSAGE).max(KHO_ANH_LIMITS.yearTo, YEAR_MESSAGE);

export const khoAnhHeaderSchema = z.object({
	title: short(KHO_ANH_LIMITS.title).min(1, "Nhập tiêu đề."),
	text: short(KHO_ANH_LIMITS.lead),
	imageMediaId: mediaId,
	imagePosition: short(KHO_ANH_LIMITS.position),
});
export type KhoAnhHeader = z.infer<typeof khoAnhHeaderSchema>;

export const khoAnhMocItemSchema = z.object({
	year,
	label: short(KHO_ANH_LIMITS.label),
	text: short(KHO_ANH_LIMITS.text),
	imageMediaId: mediaId,
	enabled: z.boolean(),
});
export type KhoAnhMocSetting = z.infer<typeof khoAnhMocItemSchema>;

/** One mốc per year, stored oldest first. */
export const khoAnhMocSchema = z
	.array(khoAnhMocItemSchema)
	.max(KHO_ANH_LIMITS.rows, `Tối đa ${KHO_ANH_LIMITS.rows} mốc.`)
	.superRefine((rows, context) => {
		const seen = new Set<number>();
		rows.forEach((row, index) => {
			if (seen.has(row.year)) context.addIssue({ code: "custom", path: [index, "year"], message: "Năm này đã có mốc khác." });
			seen.add(row.year);
		});
	})
	.transform((rows) => [...rows].sort((a, b) => a.year - b.year));

export const KHO_ANH_BLOCKS = {
	header: { key: KHO_ANH_KEYS.header, schema: khoAnhHeaderSchema, label: "Đầu trang" },
	moc: { key: KHO_ANH_KEYS.moc, schema: khoAnhMocSchema, label: "Mốc thời gian" },
} as const;
export type KhoAnhBlock = keyof typeof KHO_ANH_BLOCKS;
export const isKhoAnhBlock = (value: string): value is KhoAnhBlock => Object.hasOwn(KHO_ANH_BLOCKS, value);

/** What the page shows when nothing is saved. The admin forms start from these too. */
export const KHO_ANH_DEFAULTS: { header: KhoAnhHeader; moc: KhoAnhMocSetting[] } = {
	header: { title: "Kho Ảnh Tư Liệu", text: "Hình ảnh các khóa tu, đại lễ và Phật sự tại Tùng Lâm Hòa Phúc, xếp theo từng năm.", imageMediaId: null, imagePosition: "center 50%" },
	moc: [],
};

// ------------------------------------------------------------------ tolerant readers (public site)

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

const valueOr = <T>(schema: z.ZodType<T>, raw: unknown, fallback: T): T => {
	const parsed = schema.safeParse(raw);
	return parsed.success ? parsed.data : fallback;
};

export function readKhoAnhHeader(raw: unknown): KhoAnhHeader {
	const saved = isObject(raw) ? raw : {};
	const shape = khoAnhHeaderSchema.shape;
	const base = KHO_ANH_DEFAULTS.header;
	return {
		title: valueOr(shape.title, saved.title, base.title),
		text: valueOr(shape.text, saved.text, base.text),
		imageMediaId: valueOr(shape.imageMediaId, saved.imageMediaId, base.imageMediaId),
		imagePosition: valueOr(shape.imagePosition, saved.imagePosition, base.imagePosition) || base.imagePosition,
	};
}

/** Every saved mốc that has a valid year (switched off ones too), oldest first, the first of a repeated year; a bad field is empty. */
export function readKhoAnhMoc(raw: unknown): KhoAnhMocSetting[] {
	const byYear = new Map<number, KhoAnhMocSetting>();
	const shape = khoAnhMocItemSchema.shape;
	for (const item of Array.isArray(raw) ? raw : []) {
		if (!isObject(item)) continue;
		const at = shape.year.safeParse(item.year);
		if (!at.success || byYear.has(at.data) || byYear.size >= KHO_ANH_LIMITS.rows) continue;
		byYear.set(at.data, {
			year: at.data,
			label: valueOr(shape.label, item.label, ""),
			text: valueOr(shape.text, item.text, ""),
			imageMediaId: valueOr(shape.imageMediaId, item.imageMediaId, null),
			enabled: item.enabled !== false,
		});
	}
	return [...byYear.values()].sort((a, b) => a.year - b.year);
}

/** The enabled mốc by year. */
export function readKhoAnhMocTheoNam(raw: unknown): Record<number, KhoAnhMocSetting> {
	return Object.fromEntries(
		readKhoAnhMoc(raw)
			.filter((row) => row.enabled)
			.map((row) => [row.year, row]),
	);
}

export const readKhoAnh = (rawHeader: unknown, rawMoc: unknown) => ({ header: readKhoAnhHeader(rawHeader), mocTheoNam: readKhoAnhMocTheoNam(rawMoc) });
