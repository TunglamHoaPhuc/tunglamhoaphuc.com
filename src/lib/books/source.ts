// Nơi các trang lấy sách. CHỈ chạy ở máy chủ: tệp này nạp src/data/sach-an-pham-data.json (2,3 MB lời văn của năm sách đóng gói), không thành phần
// "use client" nào được import nó. Sách có ở cả hai nơi với cùng slug thì bản đã xuất bản trong D1 thắng.
import { cache } from "react";
import sachAnPhamData from "@/data/sach-an-pham-data.json";
import type { BookChapter, BookData } from "@/lib/books/chapters";
import type { BookPdf } from "@/lib/books/document";
import { readAllHtml, readBook, readBookSlugs, readChapterHtml } from "@/lib/books/read";
import { htmlText, packagedText, type ChapterText } from "@/lib/books/search";
import { chapterPath, packagedBook, packagedChapter, type Position, type ReaderBook } from "@/lib/books/view";
import type { D1Like } from "@/lib/tlhp-content/sources/d1";
import { siteDb } from "@/lib/v3-db";

const PACKAGED = new Map((sachAnPhamData as unknown as BookData[]).map((data) => [data.slug, data]));

export type OpenBook = {
	book: ReaderBook;
	pdf: BookPdf | null;
	/** Lời văn của một chương: các đoạn của sách đóng gói, hoặc HTML của admin (chưa lọc lại); null khi chương không còn. */
	chapter(at: Position): Promise<{ sections: BookChapter } | { html: string } | null>;
	/** Chữ của mọi chương, theo thứ tự đọc. */
	texts(): Promise<ChapterText[]>;
};

const positions = (book: ReaderBook): Position[] => book.volumes.flatMap((item, volume) => item.chapters.map((_, chapter) => ({ volume, chapter })));
const place = (book: ReaderBook, at: Position) => ({ href: chapterPath(book, at), title: book.volumes[at.volume].chapters[at.chapter].title, volume: book.volumes.length > 1 ? book.volumes[at.volume].label : "" });

function openPackaged(data: BookData): OpenBook {
	const book = packagedBook(data);
	return {
		book, pdf: null,
		chapter: async (at) => {
			const sections = packagedChapter(data, at);
			return sections ? { sections } : null;
		},
		texts: async () => positions(book).map((at) => ({ ...place(book, at), text: packagedText(packagedChapter(data, at)) })),
	};
}

/** Sách theo slug, hoặc null. D1 lỗi thì năm sách đóng gói vẫn mở được; sách khác để lỗi đi lên, tránh một trang 404 giả bị lưu đệm. */
export async function openBookFrom(db: D1Like | null, slug: string): Promise<OpenBook | null> {
	const data = PACKAGED.get(slug);
	if (db) {
		try {
			const found = await readBook(db, slug);
			if (found) {
				const { book, pdf } = found;
				return {
					book, pdf,
					chapter: async (at) => {
						const html = await readChapterHtml(db, book.id, book.volumes[at.volume].chapters[at.chapter].id ?? "");
						return html === null ? null : { html };
					},
					texts: async () => {
						const all = await readAllHtml(db, book.id);
						return positions(book).map((at) => ({ ...place(book, at), text: htmlText(all.get(book.volumes[at.volume].chapters[at.chapter].id ?? "") ?? "") }));
					},
				};
			}
		} catch (error) {
			if (!data) throw error;
			console.error("[sach] không đọc được sách từ D1, dùng bản đóng gói", error);
		}
	}
	return data ? openPackaged(data) : null;
}

export const openBook = cache(async (slug: string): Promise<OpenBook | null> => openBookFrom(await siteDb(), slug));

/** Mọi sách và từng chương cho sitemap (chương mở đầu là địa chỉ của sách). D1 lỗi thì chỉ còn sách đóng gói. */
export async function bookPaths(db?: D1Like | null): Promise<{ path: string; lastModified?: string }[]> {
	let source: D1Like | null = null;
	let added: { slug: string; date: string }[] = [];
	try {
		source = db === undefined ? await siteDb() : db;
		added = source ? await readBookSlugs(source) : [];
	} catch (error) {
		console.error("[sach] không đọc được địa chỉ cho sitemap", error);
	}
	const dates = new Map(added.map(({ slug, date }) => [slug, date]));
	const opened = await Promise.all([...new Set([...PACKAGED.keys(), ...dates.keys()])].map((slug) => openBookFrom(dates.has(slug) ? source : null, slug).catch(() => null)));
	return opened.flatMap((item) =>
		item ? positions(item.book).map((at) => ({ path: chapterPath(item.book, at), ...(dates.get(item.book.slug) ? { lastModified: dates.get(item.book.slug) } : {}) })) : [],
	);
}
