// Sách đóng gói (src/data/sach-an-pham-data.json): kiểu dữ liệu và cách chia chương, trang lật. Không nạp tệp JSON ở đây nên dùng được cả ở
// trình duyệt.
export interface BookSection {
  type: 'poem' | 'essay' | 'dedication' | 'publishing';
  title: string;
  pageNumber?: number;
  author?: string;
  content: string;
}

export interface BookChapter {
  chapterNumber: number;
  title: string;
  pageRange?: string;
  quoteHeader?: string;
  quoteAuthor?: string;
  introSummary?: string;
  sections: BookSection[];
}

/** Chương như nằm trong JSON: cuốn đầu có `sections`, bốn quyển còn lại chỉ có `content` (một khối chữ). */
export interface RawChapter extends Omit<BookChapter, 'sections'> {
  sections?: BookSection[];
  content?: string;
}

export interface ReaderVolume {
  volumeNumber?: number;
  volumeTitle?: string;
  title?: string;
  pageCount?: number;
  chapters: RawChapter[];
}

export interface BookData {
  id: string;
  slug: string;
  title: string;
  subtitle?: string;
  author: string;
  category?: string;
  coverImage?: string;
  description?: string;
  publisher?: string;
  isbn?: string;
  totalPages?: number;
  volume1?: ReaderVolume;
  volumes?: ReaderVolume[];
}

/** Các quyển của sách: cuốn đầu giữ dạng `volume1`, các sách khác là `volumes[]`. */
export function bookVolumes(book: BookData): ReaderVolume[] {
  if (book.volume1) return [book.volume1];
  return Array.isArray(book.volumes) ? book.volumes : [];
}

/** Bài thơ: nhiều dòng ngắn, không câu dài (diễn ca, kệ). */
function looksLikePoem(text: string): boolean {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  return lines.length >= 4 && Math.max(...lines.map((l) => l.length)) <= 70;
}

/** Chương nào cũng có `sections`: chương chỉ có `content` thành một đoạn (thơ hay văn xuôi); chương đã có `sections` giữ nguyên. */
export function readerChapters(volume?: ReaderVolume): BookChapter[] {
  return (volume?.chapters ?? []).map((chapter) => {
    if (Array.isArray(chapter.sections) && chapter.sections.length > 0) return chapter as BookChapter;
    const content = typeof chapter.content === 'string' ? chapter.content : '';
    return { ...chapter, sections: [{ type: looksLikePoem(content) ? 'poem' : 'essay', title: '', content }] } as BookChapter;
  });
}

/** Cắt một khối chữ dài thành các trang lật vừa khung, ở ranh giới đoạn (hoặc khoảng trắng nếu một đoạn quá dài). */
function chunkText(text: string, max = 1500): string[] {
  if (text.length <= max) return [text];
  const out: string[] = [];
  let current = '';
  const push = () => {
    if (current.trim()) out.push(current.trim());
    current = '';
  };
  for (const paragraph of text.split('\n\n')) {
    let rest = paragraph;
    while (rest.length > max) {
      let cut = rest.lastIndexOf(' ', max);
      if (cut < max / 2) cut = max;
      if (current) push();
      out.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut);
    }
    if (current && current.length + rest.length + 2 > max) push();
    current += (current ? '\n\n' : '') + rest;
  }
  push();
  return out;
}

export interface FlipPage {
  pageNumber: number;
  headerLeft: string;
  headerRight: string;
  title?: string;
  author?: string;
  isPoem?: boolean;
  content: string;
}

/** Hai trang đầu của "Đi Qua Khổ Vui Cuộc Đời", chép từ bản in. */
const LEGACY_FIRST_PAGES: FlipPage[] = [
  {
    pageNumber: 1,
    headerLeft: 'Đi qua khổ vui cuộc đời',
    headerRight: 'Cuốn sách này dành tặng',
    title: 'DÀNH TẶNG',
    content: 'Cuốn sách này dành tặng:\n\n....................................................................................\n\n....................................................................................\n\n....................................................................................',
  },
  {
    pageNumber: 2,
    headerLeft: 'Thích Tâm Hòa',
    headerRight: 'Mục Lục',
    title: 'MỤC LỤC QUYỂN 1',
    content: 'Đi cùng tôi (Trang 03)\nLời giới thiệu (Trang 09)\nChương 1: Yêu thương bắt đầu (Trang 11)\nChương 2: Có mặt cho nhau (Trang 49)\nChương 3: Không còn sợ hãi (Trang 95)\nChương 4: Ruộng tốt cho người (Trang 150)\nĐã về đã tới (Trang 200)\nLịch sử Tùng Lâm Hòa Phúc (Trang 206)\nMấy lời tâm huyết (Trang 214)',
  },
];

/** Các trang lật của một chương. `legacy`: cuốn đầu, đã chia trang sẵn; `first`: chương mở đầu sách, có thêm hai trang in trước nội dung. */
export function flipPagesOf(chapter: BookChapter, { label, legacy, first }: { label: string; legacy: boolean; first: boolean }): FlipPage[] {
  const pages: FlipPage[] = legacy && first ? [...LEGACY_FIRST_PAGES] : [];
  const add = (page: Omit<FlipPage, 'pageNumber' | 'headerLeft'>) => pages.push({ pageNumber: pages.length + 1, headerLeft: pages.length % 2 === 0 ? 'Thích Tâm Hòa' : label, ...page });
  if (chapter.quoteHeader) {
    add({
      headerRight: chapter.title,
      title: chapter.title,
      content: `CÂU QUAN TRỌNG ĐẦU CHƯƠNG:\n\n"${chapter.quoteHeader}"\n\n— ${chapter.quoteAuthor || 'Sa Môn Vô Trí (Thích Tâm Hòa)'}${chapter.introSummary ? `\n\n${chapter.introSummary}` : ''}`,
    });
  }
  for (const section of chapter.sections) {
    const title = section.title || chapter.title;
    // Cuốn đầu đã chia trang sẵn; các sách khác một chương là một khối dài nên cắt thành nhiều trang lật.
    const parts = legacy ? [section.content] : chunkText(section.content);
    parts.forEach((content, at) =>
      add({ headerRight: title, title: at === 0 ? title : undefined, author: at === parts.length - 1 ? section.author : undefined, isPoem: section.type === 'poem', content }),
    );
  }
  return pages;
}
