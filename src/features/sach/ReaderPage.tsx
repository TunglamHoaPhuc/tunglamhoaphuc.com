// Trang đọc một chương, dựng ở máy chủ: chỉ chương đang đọc và mục lục của quyển đó đi xuống trình duyệt (RV-24.2). Dùng chung cho địa chỉ của
// sách (chương mở đầu) và địa chỉ của từng chương.
import type { Metadata } from "next";
import { BookDualReader } from "@/components/tri-tue-phat-phap/BookDualReader";
import { optimizeBodyImages } from "@/lib/body-images";
import { richHtml } from "@/lib/article-html";
import { htmlText, packagedText } from "@/lib/books/search";
import { openBook } from "@/lib/books/source";
import { chapterPath, findChapter, viewOf } from "@/lib/books/view";
import { bookMetadata } from "@/lib/v3-seo";

/** Trang đọc, hoặc null khi không có sách hay không có chương đó. */
export async function readerPage(slug: string, chapterSlug?: string) {
	const found = await openBook(slug);
	const at = found && findChapter(found.book, chapterSlug);
	const chapter = at && (await found.chapter(at));
	if (!chapter) return null;
	const view = viewOf(found.book, at);
	if ("sections" in chapter) return <BookDualReader view={view} chapter={chapter.sections} />;
	// Lời văn của admin luôn qua bộ lọc HTML ngay trước khi hiện, như thân bài viết (RichHtmlBody), nhưng lọc ở máy chủ để trình duyệt khỏi tải bộ lọc.
	const safe = optimizeBodyImages(richHtml(chapter.html));
	return <BookDualReader view={view} body={safe ? <div className="tlhp-rich" dangerouslySetInnerHTML={{ __html: safe }} /> : <p>Chương này chưa có nội dung.</p>} />;
}

export async function readerMetadata(slug: string, chapterSlug?: string): Promise<Metadata | null> {
	const found = await openBook(slug);
	const at = found && findChapter(found.book, chapterSlug);
	if (!at) return null;
	const { book } = found;
	const path = chapterPath(book, at);
	// Chương mở đầu là trang của sách: tên sách, mô tả sách; địa chỉ riêng của chương đó cũng khai canonical về đây.
	if (at.volume === 0 && at.chapter === 0) return bookMetadata({ title: book.title, subtitle: book.subtitle, description: book.description, coverImage: book.cover }, path);
	const volume = book.volumes[at.volume];
	const chapter = await found.chapter(at);
	const text = !chapter ? "" : "html" in chapter ? htmlText(chapter.html) : packagedText({ ...chapter.sections, title: "" });
	const where = [volume.label, `chương ${at.chapter + 1}`].filter(Boolean).join(", ");
	return bookMetadata({ title: `${volume.chapters[at.chapter].title} (${where}) – ${book.title}`, description: text.slice(0, 600), subtitle: book.description, coverImage: book.cover }, path);
}
