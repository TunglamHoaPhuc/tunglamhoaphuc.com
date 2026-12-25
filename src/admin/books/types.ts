// What the API of the screen Sách answers; the screens import these types too.
import type { BookMeta, ReaderGroup } from "../../libs/books/document";

export type BookStatus = "draft" | "published" | "hidden";
export type ChapterRow = { id: string; slug: string; title: string; version: number; /** Characters of the stored text (HTML). */ length: number; onSite: boolean };
export type VolumeRow = { id: string; title: string; version: number; chapters: ChapterRow[] };
export type BookItem = { id: string; slug: string; title: string; author: string; coverUrl: string | null; status: BookStatus; chapterCount: number; /** Something was saved since the last publish. */ hasChanges: boolean; publicPath: string; version: number };
export type BookDetail = BookItem & { slugLocked: boolean; meta: BookMeta; volumes: VolumeRow[]; publishedAt: string | null };
export type ChapterDetail = {
	id: string;
	bookId: string;
	bookTitle: string;
	volumeTitle: string;
	slug: string;
	slugLocked: boolean;
	title: string;
	bodyHtml: string;
	version: number;
	onSite: boolean;
	prevId: string | null;
	nextId: string | null;
};
export type OldGroups = { books: { slug: string; title: string }[]; live: Record<string, ReaderGroup[]>; draft: Record<string, ReaderGroup[]> | null };
