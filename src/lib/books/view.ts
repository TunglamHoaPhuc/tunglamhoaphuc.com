// RV-24.2: một sách như trình đọc cần: tên, các quyển, tên chương và địa chỉ của từng chương, KHÔNG có lời văn. Sách đóng gói và sách nhập ở
// màn "Sách" của admin cùng về dạng này. `viewOf` lấy đúng phần gửi xuống trình duyệt cho một chương: chương đó và mục lục của quyển chứa nó.
import { bookVolumes, readerChapters, type BookChapter, type BookData } from "@/lib/books/chapters";

export type ChapterRef = { slug: string; title: string; pageRange?: string; /** Mã dòng `book_chapter`; sách đóng gói không có. */ id?: string };
export type ReaderBook = {
	slug: string;
	title: string;
	subtitle: string;
	author: string;
	description: string;
	cover: string;
	/** "NXB Hồng Đức"; rỗng khi không có. */
	publisher: string;
	/** Cuốn đầu của dữ liệu đóng gói: trang lật đã chia sẵn theo bản in. */
	legacy: boolean;
	/** `label` rỗng khi sách một quyển không cần gọi tên quyển. */
	volumes: { label: string; pageCount: number; chapters: ChapterRef[] }[];
	/** Dung lượng PDF được phép tải; null thì trang không có nút tải. */
	pdfSize: number | null;
	/** Mã dòng `book`; sách đóng gói là rỗng. */
	id: string;
};
export type Position = { volume: number; chapter: number };
export type ReaderLink = { title: string; href: string };
export type ReaderView = {
	slug: string;
	title: string;
	author: string;
	publisher: string;
	legacy: boolean;
	href: string;
	/** Rỗng khi sách một quyển. */
	volumes: ReaderLink[];
	volume: number;
	volumeLabel: string;
	pageCount: number;
	toc: (ReaderLink & { pageRange?: string })[];
	index: number;
	previous: ReaderLink | null;
	next: ReaderLink | null;
	first: boolean;
	pdfSize: number | null;
};

const ROOT = "/tri-tue-phat-phap";
export const bookPath = (slug: string) => `${ROOT}/${slug}`;
/** Chương mở đầu là chính địa chỉ của sách, nên địa chỉ sách đã có từ trước vẫn mở đúng chỗ. */
export const chapterPath = (book: ReaderBook, { volume, chapter }: Position) =>
	volume === 0 && chapter === 0 ? bookPath(book.slug) : `${bookPath(book.slug)}/${book.volumes[volume].chapters[chapter].slug}`;

/** Sách đóng gói: "chuong-3", hoặc "quyen-2-chuong-3" khi có nhiều quyển. Số chương là số đang ghi ở mục lục. */
export function packagedBook(data: BookData): ReaderBook {
	const volumes = bookVolumes(data);
	const many = volumes.length > 1;
	const legacy = Boolean(data.volume1);
	return {
		id: "", slug: data.slug, title: data.title, subtitle: data.subtitle ?? "", author: data.author, description: data.description ?? "", cover: data.coverImage ?? "",
		publisher: legacy ? "NXB Hồng Đức" : "", legacy, pdfSize: null,
		volumes: volumes.map((volume, v) => {
			const no = volume.volumeNumber ?? v + 1;
			return {
				label: legacy || many ? `Quyển ${no}` : "",
				pageCount: volume.pageCount ?? 0,
				chapters: volume.chapters.map((chapter, c) => ({ slug: `${many ? `quyen-${no}-` : ""}chuong-${c + 1}`, title: chapter.title, ...(chapter.pageRange ? { pageRange: chapter.pageRange } : {}) })),
			};
		}),
	};
}

export function packagedChapter(data: BookData, at: Position): BookChapter | null {
	const chapter = bookVolumes(data)[at.volume]?.chapters[at.chapter];
	return chapter ? readerChapters({ chapters: [chapter] })[0] : null;
}

/** Chỗ của một chương theo địa chỉ; không nêu chương là chương mở đầu. Địa chỉ lạ là null (trang trả 404). */
export function findChapter(book: ReaderBook, slug?: string): Position | null {
	if (slug === undefined) return book.volumes[0]?.chapters[0] ? { volume: 0, chapter: 0 } : null;
	for (const [volume, { chapters }] of book.volumes.entries()) {
		const chapter = chapters.findIndex((item) => item.slug === slug);
		if (chapter >= 0) return { volume, chapter };
	}
	return null;
}

export function viewOf(book: ReaderBook, at: Position): ReaderView {
	const volume = book.volumes[at.volume];
	const link = (to: Position): ReaderLink => ({ title: book.volumes[to.volume].chapters[to.chapter].title, href: chapterPath(book, to) });
	const previous = at.chapter > 0 ? link({ ...at, chapter: at.chapter - 1 }) : at.volume > 0 ? link({ volume: at.volume - 1, chapter: book.volumes[at.volume - 1].chapters.length - 1 }) : null;
	const next = at.chapter < volume.chapters.length - 1 ? link({ ...at, chapter: at.chapter + 1 }) : at.volume < book.volumes.length - 1 ? link({ volume: at.volume + 1, chapter: 0 }) : null;
	return {
		slug: book.slug, title: book.title, author: book.author, publisher: book.publisher, legacy: book.legacy, href: bookPath(book.slug),
		volumes: book.volumes.length > 1 ? book.volumes.map((item, v) => ({ title: item.label, href: chapterPath(book, { volume: v, chapter: 0 }) })) : [],
		volume: at.volume, volumeLabel: volume.label, pageCount: volume.pageCount,
		toc: volume.chapters.map((chapter, c) => ({ title: chapter.title, href: chapterPath(book, { ...at, chapter: c }), ...(chapter.pageRange ? { pageRange: chapter.pageRange } : {}) })),
		index: at.chapter, previous, next, first: at.volume === 0 && at.chapter === 0, pdfSize: book.pdfSize,
	};
}
