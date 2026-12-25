// Sách đang có trình đọc (src/data/sach-an-pham-data.json, dựng bởi [slug]/page.tsx). Kệ sách dẫn thẳng tới trình đọc thay vì bài giới thiệu (RV-24.1).
// Không nạp tệp JSON ở đây: tệp nặng 2,3 MB vì chứa cả nội dung. tests/unit/v3-tri-tue-readable-books.test.ts giữ hai bên khớp nhau.
import type { ShelfBook } from "@/lib/books/read";
import type { PostSummary } from "@/lib/tlhp-content/types";

/** id bài trong kho → slug sách đóng gói. Ghép bằng id, không so tên. */
export const READER_BY_POST_ID: Readonly<Record<string, string>> = {
	"post-03": "di-qua-kho-vui-cuoc-doi",
	"post-11691": "khuyen-phat-bo-de-tam-giang-luan",
};

/** Sách có trình đọc nhưng chưa có bài nào trong kho: tên, tác giả và ảnh chép nguyên từ dữ liệu sách. */
export const SHELF_ONLY_BOOKS = [
	{
		slug: "37-pham-tro-dao-dien-tho",
		title: "37 Phẩm Trợ Đạo Diễn Thơ",
		author: "Sa Môn Vô Trí (hiệu Thích Tâm Hòa)",
		cover: "/anh-goc/media-tunglamhoaphuc/uploads/tong-chi-tu-hoc-_-tong-phong-truyen-thua_-bai-tho-doi-thay-_thumbnail_herobanner-1787463508324.jpg",
	},
	{
		slug: "loi-day-cua-duc-phat",
		title: "Lời Dạy Của Đức Phật",
		author: "Sa Môn Vô Trí (hiệu Thích Tâm Hòa)",
		cover: "/anh-goc/media-tunglamhoaphuc/uploads/chua-hoang-phap--kien-an-tinh-hai-phong-1787463859334.jpg",
	},
	{
		slug: "ba-nuong-tua-va-nam-thuc-hanh",
		title: "Ba Nương Tựa Và Năm Thực Hành",
		author: "Sa Môn Vô Trí (hiệu Thích Tâm Hòa)",
		cover: "/anh-goc/media-tunglamhoaphuc/uploads/cac-su-he-phai-khat-si-ve-tham-chua-hoang-phap-truoc-giai-phong-chup-trc-hien-chinh-dien---tam-bao-trong-1787464519312.jpg",
	},
] as const;

/** Khóa so tên: bỏ dấu, chữ thường, dấu câu và khoảng trắng thừa. Hai tên phải bằng nhau trọn vẹn, không so gần đúng. */
const titleKey = (title: string) => title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/đ/g, "d").replace(/[^a-z0-9]+/g, " ").trim();

const READER_BY_TITLE = new Map<string, string>(SHELF_ONLY_BOOKS.map((book) => [titleKey(book.title), book.slug]));

/** Tên → slug của các sách nhập ở màn "Sách" của admin: bài giới thiệu trùng tên với một sách như vậy cũng dẫn tới trình đọc. */
export type Readers = ReadonlyMap<string, string>;
export const readersOf = (books: readonly ShelfBook[]): Readers => new Map(books.map((book) => [titleKey(book.title), book.slug]));
const NO_READERS: Readers = new Map();

/** Đường dẫn của một sách: trình đọc khi có, không thì `fallback` (bài viết như cũ). */
export function bookHref(postId: string, title: string, fallback: string, readers: Readers = NO_READERS): string {
	const slug = Object.hasOwn(READER_BY_POST_ID, postId) ? READER_BY_POST_ID[postId] : (readers.get(titleKey(title)) ?? READER_BY_TITLE.get(titleKey(title)));
	return slug ? `/tri-tue-phat-phap/${slug}` : fallback;
}

const shelfOnlyId = (slug: string) => `sach:${slug}`;
/** Mã của kho không bao giờ mở đầu bằng "sach:". */
export const isShelfOnlyId = (id: string) => id.startsWith("sach:");
const SHELF_CATEGORY = { slug: "an-pham-sach", name: "Ấn Phẩm & Sách" };

/**
 * Sách nối thêm mà kho chưa có bài, ở dạng một bài để đi chung đường với các sách của kho (kệ, số đếm, tìm, phân trang của trang con).
 * `books` là các sách của kho: rỗng thì không nối sách đóng gói nào; sách đã có bài cùng slug hoặc cùng tên thì bỏ qua.
 * `added` là sách đã xuất bản ở màn "Sách" của admin: luôn lên kệ, và thay cho sách đóng gói cùng slug hoặc cùng tên.
 */
export function missingBooks(books: readonly PostSummary[], added: readonly ShelfBook[] = []): PostSummary[] {
	const readers = readersOf(added);
	const shown = new Set(books.flatMap((post) => [post.slug, bookHref(post.id, post.title, "", readers).split("/").pop()]));
	const titles = new Set([...books, ...added].map((post) => titleKey(post.title)));
	const addedSlugs = new Set(added.map((book) => book.slug));
	const packaged = books.length ? SHELF_ONLY_BOOKS.filter((book) => !shown.has(book.slug) && !addedSlugs.has(book.slug) && !titles.has(titleKey(book.title))) : [];
	return [...added.filter((book) => !shown.has(book.slug)), ...packaged].map((book) => ({
		id: shelfOnlyId(book.slug),
		slug: book.slug,
		title: book.title,
		subtitle: "",
		section: books[0]?.section ?? "tri-tue-phat-phap",
		category: books[0]?.category ?? SHELF_CATEGORY,
		author: book.author,
		publishedDate: "date" in book ? book.date : "",
		views: 0,
		thumbnail: book.cover ? { src: book.cover, position: "center center" } : null,
		banner: null,
		summary: "description" in book ? book.description : "",
		galleryCount: 0,
		pinned: false,
		kind: "book",
		...("date" in book && book.author ? { media: { bookAuthor: book.author } } : {}),
	}));
}
