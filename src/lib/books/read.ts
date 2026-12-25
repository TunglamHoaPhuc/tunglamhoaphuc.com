// RV-24.3: sách nhập ở màn "Sách" của admin, đọc từ D1 (migration 0012). Chỉ SELECT. Trang công khai chỉ thấy bản đã xuất bản: `published_json`
// của sách `published` chưa xóa và `published_html` của các chương có trong mục lục đó; bản nháp (draft_json, body_html) không câu nào chọn.
// Chưa có bảng là "không có sách nào"; lỗi D1 khác thì ném lên cho nơi gọi quyết định.
import { OLD_GROUPS_KEY, readGroups, readOldGroups, readPublished, type BookPdf, type ReaderGroup } from "@/lib/books/document";
import type { ReaderBook } from "@/lib/books/view";
import { isMissing } from "@/lib/event-series/read";
import { MEDIA_BASE, mediaUrl } from "@/lib/tlhp-content/media";
import { toIsoDate } from "@/lib/tlhp-content/normalize";
import type { D1Like } from "@/lib/tlhp-content/sources/d1";

type Row = Record<string, unknown>;
const text = (value: unknown) => (typeof value === "string" ? value : "");
/** Ngày theo giờ Việt Nam của một mốc ISO (UTC); rỗng khi không đọc được. */
const dayOf = (value: unknown) => toIsoDate(text(value)) ?? "";
const srcOf = (row: Row): string => (text(row.r2_key) ? `${MEDIA_BASE}/${text(row.r2_key)}` : text(row.url) ? (mediaUrl(text(row.url)) ?? "") : "");

async function rows(db: D1Like, sql: string, ...params: unknown[]): Promise<Row[]> {
	try {
		return (await db.prepare(sql).bind(...params).all<Row>()).results;
	} catch (error) {
		if (isMissing(error)) return [];
		throw error;
	}
}

const SHOWING = "b.status = 'published' and b.deleted_at is null and b.published_json is not null";
/** Một trường của bản đã xuất bản; JSON hỏng thì null thay vì làm hỏng cả câu lệnh. */
const field = (path: string) => `case when json_valid(b.published_json) then json_extract(b.published_json, '${path}') end`;

/** Một sách đang hiện, kèm PDF được phép tải; null khi không có. */
export async function readBook(db: D1Like, slug: string): Promise<{ book: ReaderBook; pdf: BookPdf | null } | null> {
	const [row] = await rows(db, `select b.id, b.published_json, m.r2_key, m.url from book b left join media m on m.id = ${field("$.coverMediaId")} where b.slug = ? and ${SHOWING}`, slug);
	const doc = row ? readPublished(row.published_json) : null;
	if (!doc) return null;
	const pdf = doc.pdfAllowed ? doc.pdf : null;
	const many = doc.volumes.length > 1;
	return {
		pdf,
		book: {
			id: text(row.id), slug, title: doc.title, subtitle: doc.subtitle, author: doc.author, description: doc.description, cover: srcOf(row), publisher: "", legacy: false, pdfSize: pdf ? pdf.size : null,
			volumes: doc.volumes.map((volume, v) => ({ label: many ? volume.title.trim() || `Quyển ${v + 1}` : "", pageCount: 0, chapters: volume.chapters })),
		},
	};
}

/** Lời văn đã xuất bản của một chương; null khi không có. */
export async function readChapterHtml(db: D1Like, bookId: string, chapterId: string): Promise<string | null> {
	const [row] = await rows(db, "select published_html from book_chapter where id = ? and book_id = ?", chapterId, bookId);
	return row && typeof row.published_html === "string" ? row.published_html : null;
}

/** Lời văn đã xuất bản của mọi chương, theo mã chương (cho việc tìm trong sách). */
export async function readAllHtml(db: D1Like, bookId: string): Promise<Map<string, string>> {
	const found = await rows(db, "select id, published_html from book_chapter where book_id = ? and published_html is not null", bookId);
	return new Map(found.map((row) => [text(row.id), text(row.published_html)]));
}

/** Một sách trên kệ. */
export type ShelfBook = { slug: string; title: string; author: string; description: string; cover: string; /** YYYY-MM-DD. */ date: string; audiences: ReaderGroup[] };
/** Kệ sách của admin: sách nhập ở màn "Sách", và nhóm độc giả của năm sách đóng gói. */
export type Shelf = { books: ShelfBook[]; oldGroups: Record<string, ReaderGroup[]> };
export const EMPTY_SHELF: Shelf = { books: [], oldGroups: {} };

const parsed = (value: unknown): unknown => {
	try {
		return JSON.parse(text(value));
	} catch {
		return null;
	}
};

export async function readShelf(db: D1Like): Promise<Shelf> {
	const [books, groups] = await Promise.all([
		rows(db, `select b.slug, coalesce(b.first_published_at, b.published_at) as date, ${field("$.title")} as title, ${field("$.author")} as author, ${field("$.description")} as description, ${field("$.audiences")} as audiences, m.r2_key, m.url
			from book b left join media m on m.id = ${field("$.coverMediaId")} where ${SHOWING} and ${field("$.volumes[0].chapters[0].slug")} is not null order by b.position, b.title`),
		rows(db, "select value from setting where key = ?", OLD_GROUPS_KEY),
	]);
	return {
		books: books.flatMap((row) => (text(row.title).trim() ? [{ slug: text(row.slug), title: text(row.title), author: text(row.author), description: text(row.description), cover: srcOf(row), date: dayOf(row.date), audiences: readGroups(parsed(row.audiences)) }] : [])),
		oldGroups: readOldGroups(groups[0]?.value ?? null),
	};
}

/** Địa chỉ mọi sách đang hiện, cho sitemap. */
export async function readBookSlugs(db: D1Like): Promise<{ slug: string; date: string }[]> {
	return (await rows(db, `select b.slug, b.published_at as date from book b where ${SHOWING} order by b.position, b.title`)).map((row) => ({ slug: text(row.slug), date: dayOf(row.date) }));
}
