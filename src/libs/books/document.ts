// Sách (RV-24): what a book holds, as the admin writes it and the public site reads it. The public site (V3) keeps the same file at
// src/lib/books/document.ts; its test compares the two, so a change here is made there too.

/**
 * The five groups of readers (RV-24.8). TEMPORARY names: the pagoda has not named them yet. This is the one place that holds them; change
 * only `name` (a `key` is stored with each book). A group no book belongs to is not shown.
 */
export const READER_GROUPS = [
	{ key: "nguoi-moi", name: "Người mới tìm hiểu" },
	{ key: "nguoi-tre", name: "Người trẻ" },
	{ key: "nguoi-ban-ron", name: "Người bận rộn" },
	{ key: "nguoi-chuyen-tu", name: "Người chuyên tu" },
	{ key: "gia-dinh", name: "Gia đình và thiếu nhi" },
] as const;
export type ReaderGroup = (typeof READER_GROUPS)[number]["key"];

/** The five books the public site carries in its own code (they are not rows of `book`); the screen Sách only sorts them into groups. */
export const OLD_BOOKS = [
	{ slug: "di-qua-kho-vui-cuoc-doi", title: "Đi Qua Khổ Vui Cuộc Đời" },
	{ slug: "khuyen-phat-bo-de-tam-giang-luan", title: "Khuyến Phát Bồ Đề Tâm Giảng Luận" },
	{ slug: "37-pham-tro-dao-dien-tho", title: "37 Phẩm Trợ Đạo Diễn Thơ" },
	{ slug: "loi-day-cua-duc-phat", title: "Lời Dạy Của Đức Phật" },
	{ slug: "ba-nuong-tua-va-nam-thuc-hanh", title: "Ba Nương Tựa Và Năm Thực Hành" },
] as const;

/** `setting` key of the groups of the old books; the draft is at "<key>.draft" and the public never reads it. */
export const OLD_GROUPS_KEY = "sach.nhom-doc-gia";

export type BookPdf = { key: string; name: string; size: number };
export type BookMeta = {
	title: string;
	subtitle: string;
	author: string;
	description: string;
	coverMediaId: string | null;
	audiences: ReaderGroup[];
	pdf: BookPdf | null;
	/** "Cho tải PDF": off unless somebody turns it on. */
	pdfAllowed: boolean;
};
export type TocChapter = { id: string; slug: string; title: string };
export type TocVolume = { id: string; title: string; chapters: TocChapter[] };
/** `book.published_json`: all the public needs of a book except the texts, which sit one by one in `book_chapter.published_html`. */
export type PublishedBook = BookMeta & { volumes: TocVolume[] };

/** The only R2 keys a book's PDF may have, so neither side ever opens another file of the bucket. */
export const PDF_KEY = /^sach\/\d{4}\/\d{2}\/[a-z0-9]+(?:-[a-z0-9]+)*-[0-9a-f]{8}\.pdf$/;

export const emptyMeta = (title: string): BookMeta => ({ title, subtitle: "", author: "", description: "", coverMediaId: null, audiences: [], pdf: null, pdfAllowed: false });

const obj = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const str = (value: unknown): string => (typeof value === "string" ? value : "");
function parse(value: unknown): unknown {
	if (typeof value !== "string") return value;
	try {
		return JSON.parse(value);
	} catch {
		return null;
	}
}

/** Only known groups, each once, in the order of READER_GROUPS. */
export const readGroups = (value: unknown): ReaderGroup[] => READER_GROUPS.map((group) => group.key).filter((key) => list(value).includes(key));

function readPdf(value: unknown): BookPdf | null {
	const raw = obj(value);
	return PDF_KEY.test(str(raw.key)) ? { key: str(raw.key), name: str(raw.name), size: typeof raw.size === "number" ? raw.size : 0 } : null;
}

/** A stored document, or null when it is not one. Fields that are missing or wrong take the empty value. */
export function readMeta(value: unknown): BookMeta | null {
	const raw = obj(parse(value));
	const title = str(raw.title).trim();
	if (!title) return null;
	return { title, subtitle: str(raw.subtitle), author: str(raw.author), description: str(raw.description), coverMediaId: str(raw.coverMediaId) || null, audiences: readGroups(raw.audiences), pdf: readPdf(raw.pdf), pdfAllowed: raw.pdfAllowed === true };
}

/** `published_json`, or null when it cannot be shown (no name, or no chapter). */
export function readPublished(value: unknown): PublishedBook | null {
	const raw = parse(value);
	const meta = readMeta(raw);
	if (!meta) return null;
	const volumes = list(obj(raw).volumes)
		.map(obj)
		.map((volume) => ({
			id: str(volume.id),
			title: str(volume.title),
			chapters: list(volume.chapters).map(obj).map((chapter) => ({ id: str(chapter.id), slug: str(chapter.slug), title: str(chapter.title) })).filter((chapter) => chapter.id && chapter.slug),
		}))
		.filter((volume) => volume.chapters.length > 0);
	return volumes.length ? { ...meta, volumes } : null;
}

/** The stored groups of the old books, by slug. */
export function readOldGroups(value: unknown): Record<string, ReaderGroup[]> {
	const raw = obj(parse(value));
	return Object.fromEntries(OLD_BOOKS.map(({ slug }) => [slug, readGroups(raw[slug])]));
}
