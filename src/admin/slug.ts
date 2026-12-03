/** The longest slug the editor accepts when one is typed or made from a title (the old site's own slugs may be longer: they are kept as they are). */
export const SLUG_MAX = 80;

/** A Vietnamese text as a URL-safe slug: no accents, đ as d, lower case, dashes between words, at most `max` characters. */
export function slugify(text: string, max = SLUG_MAX): string {
	const plain = text
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "")
		.replace(/đ/g, "d")
		.replace(/Đ/g, "D")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
	return plain.slice(0, max).replace(/-+$/g, "");
}

/**
 * Addresses under /tri-tue-phat-phap that belong to fixed pages (and to the series pages): a category or an article of that section with one
 * of these slugs would be hidden by the page, so the admin refuses them.
 */
export const TRI_TUE_RESERVED_SLUGS = ["bo", "xem-thu", "hoc-tieng-tang", "di-qua-kho-vui-cuoc-doi"] as const;

/** The message when `slug` of something in `section` would be hidden by a fixed address; null when it is free to use. */
export function reservedSlugMessage(section: string | null | undefined, slug: string): string | null {
	if (section !== "tri-tue-phat-phap" || !(TRI_TUE_RESERVED_SLUGS as readonly string[]).includes(slug)) return null;
	return `Địa chỉ "${slug}" đã dành cho trang cố định của chuyên trang Trí Tuệ Phật Pháp. Hãy chọn địa chỉ khác.`;
}
