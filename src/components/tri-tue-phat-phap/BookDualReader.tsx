'use client';

import React, { lazy, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  FileText,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Download,
  Maximize2,
  Minimize2,
  ArrowLeft,
  Search,
  Share2,
  Quote,
  Check,
  Feather,
  Flower2,
} from 'lucide-react';
import { flipPagesOf, type BookChapter, type BookData, type FlipPage } from '@/lib/books/chapters';
import { DEFAULT_PREFS, getPrefs, MAX_SIZE, MIN_SIZE, onPrefs, PAPERS, PREFS_SCRIPT, setPrefs, type Paper } from '@/lib/books/prefs';
import { packagedBook, packagedChapter, viewOf, type ReaderLink, type ReaderView } from '@/lib/books/view';

export { bookVolumes, readerChapters } from '@/lib/books/chapters';

// Mã của khung tìm chỉ tải khi mở ô tìm.
const SearchPanel = lazy(() => import('@/features/sach/SearchPanel'));

const SERIF = { fontFamily: "'Noto Serif', 'Playfair Display', Georgia, serif" };
const FIRST = { volume: 0, chapter: 0 };

/** Ô mẫu của ba nền, theo màu nền trong book-reader.css. */
const SWATCH: Record<Paper, string> = { sang: '#ffffff', nga: '#f9f5ec', toi: '#15100c' };

type ReadingMode = 'text' | 'flip';
/** Chế độ đọc giữ nguyên khi sang chương khác; tải lại trang thì về đọc văn bản. */
let lastMode: ReadingMode = 'text';

const onFullscreen = (tell: () => void) => {
  document.addEventListener('fullscreenchange', tell);
  return () => document.removeEventListener('fullscreenchange', tell);
};
const never = () => () => {};

const megabytes = (size: number) => (size > 0 ? ` (${Math.max(0.1, size / 1_048_576).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}\u00a0MB)` : '');

interface BookDualReaderProps {
  /** Một chương và mục lục của quyển chứa nó, do máy chủ cắt sẵn (src/features/sach/ReaderPage.tsx). */
  view?: ReaderView;
  /** Chương của sách đóng gói. */
  chapter?: BookChapter;
  /** Lời văn đã lọc của chương nhập ở admin; loại này không có chế độ lật trang. */
  body?: React.ReactNode;
  /** Cả cuốn sách thay cho `view` và `chapter`: mở ở chương đầu. */
  book?: BookData;
}

export function BookDualReader({ book, body, ...given }: BookDualReaderProps) {
  const view = given.view ?? (book ? viewOf(packagedBook(book), FIRST) : null);
  const chapter = given.chapter ?? (book ? packagedChapter(book, FIRST) : null);
  // Chương khác là lượt đọc khác: trang lật bắt đầu lại từ đầu.
  return view ? <Reader key={`${view.slug} ${view.volume} ${view.index}`} view={view} chapter={chapter} body={body} /> : null;
}

/** Nút sang chương trước, chương sau; hết sách thì là nút mờ. */
function Step({ to, className, children }: { to: ReaderLink | null; className: string; children: React.ReactNode }) {
  return to ? (
    <Link href={to.href} prefetch={false} title={to.title} className={`${className} inline-flex items-center justify-center`}>
      {children}
    </Link>
  ) : (
    <button type="button" disabled className={`${className} disabled:opacity-40`}>
      {children}
    </button>
  );
}

function Reader({ view, chapter, body }: { view: ReaderView; chapter: BookChapter | null; body?: React.ReactNode }) {
  // Reading Mode: 'text' (Văn Bản & Mục Lục Tự Động) | 'flip' (Lật Sách 3D)
  const [mode, setMode] = useState<ReadingMode>(() => lastMode);
  const readingMode = chapter ? mode : 'text';
  const setReadingMode = (next: ReadingMode) => {
    lastMode = next;
    setMode(next);
  };
  const { volumeLabel, toc, index } = view;
  const { paper, size: fontSize } = useSyncExternalStore(onPrefs, getPrefs, () => DEFAULT_PREFS);
  const hydrated = useSyncExternalStore(never, () => true, () => false);
  const isFullscreen = useSyncExternalStore(onFullscreen, () => Boolean(document.fullscreenElement), () => false);
  const [currentFlipPage, setCurrentFlipPage] = useState<number>(0);
  const [copiedLink, setCopiedLink] = useState(false);
  const [searching, setSearching] = useState(false);
  const searchButton = useRef<HTMLButtonElement>(null);

  // Trang lật của chương đang đọc; hết chương thì sang chương sau bằng liên kết.
  const flipPages = useMemo(
    () => (chapter ? flipPagesOf(chapter, { label: view.legacy ? 'Đi qua khổ vui cuộc đời' : view.title, legacy: view.legacy, first: view.first }) : []),
    [chapter, view],
  );
  const totalFlipPages = flipPages.length;
  const lastSpread = currentFlipPage >= totalFlipPages - 2;

  // Mục lục ở màn hình lớn có thanh cuộn riêng: đưa chương đang đọc vào tầm nhìn (sách có quyển hơn trăm chương).
  const tocList = useRef<HTMLElement>(null);
  useEffect(() => {
    const box = tocList.current;
    const here = box?.querySelector<HTMLElement>('[aria-current="page"]');
    if (box && here && box.scrollHeight > box.clientHeight) box.scrollTop += here.getBoundingClientRect().top - box.getBoundingClientRect().top - 80;
  }, [view, readingMode]);

  const handleNextPage = () => {
    if (currentFlipPage < totalFlipPages - 2) {
      setCurrentFlipPage((prev) => prev + 2);
    }
  };

  const handlePrevPage = () => {
    setCurrentFlipPage((prev) => Math.max(0, prev - 2));
  };

  // Keyboard navigation
  useEffect(() => {
    if (readingMode !== 'flip') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      // Đang gõ ở ô tìm hay kéo thanh trang thì phím mũi tên là của ô đó.
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') setCurrentFlipPage((prev) => (prev < totalFlipPages - 2 ? prev + 2 : prev));
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') setCurrentFlipPage((prev) => Math.max(0, prev - 2));
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [readingMode, totalFlipPages]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
    else document.exitFullscreen().catch(() => {});
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const closeSearch = () => {
    setSearching(false);
    searchButton.current?.focus();
  };

  return (
    <div
      style={{ fontFamily: "'UTM Avo', sans-serif" }}
      className="min-h-screen bg-[#1F140D] text-[#e3d2c1] selection:bg-[#F2C14E] selection:text-black flex flex-col pt-24 md:pt-28"
    >
      {!hydrated && <script dangerouslySetInnerHTML={{ __html: PREFS_SCRIPT }} />}
      {/* ── TOP CONTROL BAR ── */}
      <header className="relative z-40 bg-[#25170E]/95 border-b border-[#F2C14E]/30 backdrop-blur-md px-4 py-3 shadow-lg">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          {/* Back & Title */}
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/tri-tue-phat-phap"
              className="p-2 min-w-11 min-h-11 sm:min-w-0 sm:min-h-0 justify-center rounded-xl bg-[#3A2718] hover:bg-[#4A3220] border border-[#F2C14E]/40 text-[#FFE5A3] transition-all flex items-center gap-1.5 text-xs font-bold shrink-0 shadow-sm"
            >
              <ArrowLeft className="w-4 h-4 text-[#F2C14E]" />
              <span className="hidden sm:inline">Trí Tuệ Phật Pháp</span>
            </Link>

            <div className="min-w-0">
              <h1
                style={{ fontFamily: "'UTM Niagara', serif" }}
                className="text-2xl sm:text-3xl text-[#ffde59] uppercase tracking-wide sm:truncate font-normal leading-tight sm:leading-none drop-shadow"
              >
                {view.title}{volumeLabel ? ` (${volumeLabel})` : ''}
              </h1>
              <p className="text-xs text-[#c9b896]/80 truncate">
                {view.author && <>Tác giả: <span className="text-[#F2C14E] font-semibold">{view.author}</span></>}{view.publisher ? ` • ${view.publisher}` : ''}
              </p>
            </div>
          </div>

          {/* DUAL MODE SWITCHER (NÚT CHUYỂN ĐỔI 2 CHẾ ĐỘ ĐỌC) */}
          {chapter && <div className="flex w-full sm:w-auto items-center gap-1 p-1 bg-[#1A0F08] rounded-2xl border border-[#F2C14E]/40 shadow-inner">
            <button
              type="button"
              aria-pressed={readingMode === 'text'}
              onClick={() => setReadingMode('text')}
              className={`flex-1 sm:flex-none justify-center min-h-11 sm:min-h-0 px-3 sm:px-4 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer ${
                readingMode === 'text'
                  ? 'bg-gradient-to-r from-[#F2C14E] to-[#e5b338] text-[#140D07] shadow-md scale-102'
                  : 'text-[#c9b896] hover:text-[#FFE5A3]'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Đọc Văn Bản</span>
            </button>

            <button
              type="button"
              aria-pressed={readingMode === 'flip'}
              onClick={() => setReadingMode('flip')}
              className={`flex-1 sm:flex-none justify-center min-h-11 sm:min-h-0 px-3 sm:px-4 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer ${
                readingMode === 'flip'
                  ? 'bg-gradient-to-r from-[#F2C14E] to-[#e5b338] text-[#140D07] shadow-md scale-102'
                  : 'text-[#c9b896] hover:text-[#FFE5A3]'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Lật Sách 3D</span>
            </button>
          </div>}

          {/* Quick Reader Tools */}
          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            <div role="group" aria-label="Nền trang đọc" className="flex items-center gap-1 bg-[#3A2718] p-1 rounded-xl border border-[#F2C14E]/30">
              {PAPERS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  aria-pressed={paper === item.key}
                  aria-label={item.name}
                  title={item.name}
                  onClick={() => setPrefs({ paper: item.key })}
                  className="w-11 h-11 sm:w-8 sm:h-7 flex items-center justify-center rounded-lg hover:bg-[#4A3220] cursor-pointer"
                >
                  <span
                    style={{ background: SWATCH[item.key] }}
                    className={`w-5 h-5 rounded-full border ${paper === item.key ? 'border-[#F2C14E] ring-2 ring-[#F2C14E]' : 'border-[#c9b896]/70'}`}
                  />
                </button>
              ))}
            </div>

            {readingMode === 'text' && (
              <div className="flex items-center gap-1 bg-[#3A2718] p-1 rounded-xl border border-[#F2C14E]/30 text-xs">
                <button
                  type="button"
                  aria-label="Giảm cỡ chữ"
                  onClick={() => setPrefs({ size: Math.max(MIN_SIZE, fontSize - 1) })}
                  className="px-3 sm:px-2 min-h-11 sm:min-h-0 py-1 hover:bg-[#4A3220] rounded text-[#FFE5A3] font-bold cursor-pointer"
                  title="Giảm cỡ chữ"
                >
                  A-
                </button>
                <span className="text-xs font-mono text-[#F2C14E] px-1">{fontSize}px</span>
                <button
                  type="button"
                  aria-label="Tăng cỡ chữ"
                  onClick={() => setPrefs({ size: Math.min(MAX_SIZE, fontSize + 1) })}
                  className="px-3 sm:px-2 min-h-11 sm:min-h-0 py-1 hover:bg-[#4A3220] rounded text-[#FFE5A3] font-bold cursor-pointer"
                  title="Tăng cỡ chữ"
                >
                  A+
                </button>
              </div>
            )}

            <button
              ref={searchButton}
              type="button"
              aria-expanded={searching}
              onClick={() => setSearching((open) => !open)}
              className={`px-3 py-2 min-h-11 sm:min-h-0 flex items-center justify-center gap-1.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer shadow-sm ${
                searching ? 'bg-[#F2C14E] border-[#F2C14E] text-[#140D07]' : 'bg-[#3A2718] hover:bg-[#4A3220] border-[#F2C14E]/30 text-[#FFE5A3]'
              }`}
            >
              <Search className="w-4 h-4" aria-hidden="true" />
              <span>Tìm trong sách</span>
            </button>

            {view.pdfSize !== null && (
              <a
                href={`/api/public/sach/${view.slug}/pdf`}
                download
                className="px-3 py-2 min-h-11 sm:min-h-0 flex items-center justify-center gap-1.5 rounded-xl bg-[#3A2718] hover:bg-[#4A3220] border border-[#F2C14E]/30 text-[#FFE5A3] text-xs font-bold transition-colors shadow-sm"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>Tải PDF{megabytes(view.pdfSize)}</span>
              </a>
            )}

            <button
              type="button"
              aria-label={copiedLink ? 'Đã chép địa chỉ' : 'Chép địa chỉ chương này'}
              onClick={handleCopyLink}
              className="p-2 min-w-11 min-h-11 sm:min-w-0 sm:min-h-0 flex items-center justify-center rounded-xl bg-[#3A2718] hover:bg-[#4A3220] border border-[#F2C14E]/30 text-[#FFE5A3] transition-all cursor-pointer shadow-sm"
              title="Chép địa chỉ chương này"
            >
              {copiedLink ? <Check className="w-4 h-4 text-green-400" /> : <Share2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              aria-label={isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
              onClick={toggleFullscreen}
              className="p-2 min-w-11 min-h-11 sm:min-w-0 sm:min-h-0 flex items-center justify-center rounded-xl bg-[#3A2718] hover:bg-[#4A3220] border border-[#F2C14E]/30 text-[#FFE5A3] transition-all cursor-pointer shadow-sm"
              title="Toàn màn hình"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          </div>

          {view.volumes.length > 1 && (
            <div role="group" aria-label="Chọn quyển" className="w-full flex flex-wrap items-center gap-2">
              {view.volumes.map((vol, idx) => (
                <Link
                  key={vol.href}
                  href={vol.href}
                  prefetch={false}
                  aria-current={idx === view.volume ? 'true' : undefined}
                  className={`min-h-11 sm:min-h-0 inline-flex items-center px-4 py-1.5 rounded-xl border text-xs font-bold uppercase tracking-wider transition-all ${
                    idx === view.volume
                      ? 'bg-[#F2C14E] border-[#F2C14E] text-[#140D07]'
                      : 'bg-[#3A2718] border-[#F2C14E]/40 text-[#FFE5A3] hover:bg-[#4A3220]'
                  }`}
                >
                  {vol.title}
                </Link>
              ))}
            </div>
          )}

          {searching && (
            <Suspense fallback={<p className="w-full py-3 text-sm text-[#c9b896]" role="status">Đang mở ô tìm…</p>}>
              <SearchPanel slug={view.slug} onClose={closeSearch} onPick={() => setSearching(false)} />
            </Suspense>
          )}
        </div>
      </header>

      {/* ========================================================================= */}
      {/* 🌟 CHẾ ĐỘ 1: ĐỌC VĂN BẢN & MỤC LỤC TỰ ĐỘNG (TEXT READER MODE) */}
      {/* ========================================================================= */}
      {readingMode === 'text' && (
        <div className="max-w-7xl mx-auto w-full px-4 py-5 sm:py-8 flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8">
          {/* LEFT SIDEBAR: MỤC LỤC TỰ ĐỘNG (TABLE OF CONTENTS) */}
          <aside className="lg:col-span-4 space-y-4 order-2 lg:order-none">
            <div className="bg-[#271910] border border-[#F2C14E]/35 rounded-3xl p-4 sm:p-5 shadow-xl lg:sticky lg:top-24 lg:max-h-[calc(100vh-120px)] flex flex-col">
              <div className="flex items-center gap-2.5 pb-3 border-b border-[#F2C14E]/20 shrink-0">
                <div className="w-8 h-8 rounded-xl bg-[#3A2718] border border-[#F2C14E]/50 flex items-center justify-center text-[#F2C14E]">
                  <Bookmark className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-xs font-bold text-[#F2C14E] uppercase tracking-widest">
                    MỤC LỤC{volumeLabel ? ` ${volumeLabel}` : ''}
                  </h2>
                  <p className="text-xs text-[#c9b896]/70">
                    {toc.length} Chương mục{view.pageCount ? ` • ${view.pageCount} Trang bản in` : ''}
                  </p>
                </div>
              </div>

              {/* Chapters list */}
              <nav ref={tocList} aria-label="Mục lục" className="flex-1 lg:overflow-y-auto py-3 space-y-2 lg:pr-1">
                {toc.map((chap, cIdx) => (
                  <Link
                    key={chap.href}
                    href={chap.href}
                    prefetch={false}
                    aria-current={index === cIdx ? 'page' : undefined}
                    className={`w-full text-left p-3.5 min-h-11 rounded-2xl transition-all flex items-start gap-3 ${
                      index === cIdx
                        ? 'bg-[#3A2718] border-2 border-[#F2C14E] text-[#ffde59] shadow-lg scale-[1.01]'
                        : 'hover:bg-[#332014] text-[#c9b896] border border-transparent'
                    }`}
                  >
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 mt-0.5 ${
                        index === cIdx
                          ? 'bg-[#F2C14E] text-[#140D07]'
                          : 'bg-[#1F140D] text-[#c9b896]'
                      }`}
                    >
                      {cIdx + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm sm:text-xs font-bold leading-snug">
                        {chap.title}
                      </div>
                      {chap.pageRange && (
                        <div className="text-xs text-[#FFE5A3]/60 italic mt-0.5 font-mono">
                          {chap.pageRange}
                        </div>
                      )}
                    </div>
                  </Link>
                ))}
              </nav>
            </div>
          </aside>

          {/* MAIN READING CONTAINER (VĂN BẢN TRANG SÁCH) */}
          <div className="lg:col-span-8 order-1 lg:order-none min-w-0">
            <article className="rounded-3xl p-5 sm:p-10 shadow-2xl border sach-giay">
              {/* Chapter Header */}
              <div className="border-b border-[var(--s-line)] pb-6 mb-8 text-center space-y-2">
                <span className="px-3.5 py-1 rounded-full bg-[var(--s-soft)] text-[var(--s-head)] text-xs font-bold uppercase tracking-widest border border-[var(--s-line)] inline-block font-sans">
                  {volumeLabel ? `${volumeLabel} • ` : ''}{chapter?.pageRange || (chapter ? 'BẢN IN' : `Chương ${index + 1}`)}
                </span>

                <h2
                  style={{ fontFamily: "'UTM Niagara', serif" }}
                  className="text-3xl sm:text-5xl text-[var(--s-head)] uppercase tracking-wide font-normal leading-tight drop-shadow-sm pt-1 break-words"
                >
                  {toc[index].title}
                </h2>

                <div className="w-24 h-[1.5px] bg-gradient-to-r from-transparent via-[#F2C14E] to-transparent mx-auto pt-2" />
              </div>

              {/* 🌟 CÂU QUAN TRỌNG ĐẦU CHƯƠNG (NẾU CÓ) */}
              {chapter?.quoteHeader && (
                <div className="my-6 p-5 sm:p-6 rounded-2xl bg-[var(--s-soft)] border-l-4 border-[#F2C14E] shadow-sm text-left space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-[var(--s-head)] uppercase tracking-wider font-sans">
                    <Quote className="w-4 h-4 text-[var(--s-accent)]" />
                    <span>CÂU NÓI QUAN TRỌNG ĐẦU CHƯƠNG</span>
                  </div>
                  <p
                    style={SERIF}
                    className="text-base italic text-[var(--s-ink)] leading-relaxed"
                  >
                    &ldquo;{chapter.quoteHeader}&rdquo;
                  </p>
                  {chapter.quoteAuthor && (
                    <div className="text-xs text-[var(--s-head)] text-right font-bold font-sans">
                      — {chapter.quoteAuthor}
                    </div>
                  )}
                  {chapter.introSummary && (
                    <p className="text-sm sm:text-xs text-[var(--s-muted)] pt-2 border-t border-[var(--s-line)] leading-relaxed">
                      {chapter.introSummary}
                    </p>
                  )}
                </div>
              )}

              {/* Chapter Sections (Essays / Poems / Dedications) */}
              <div className="sach-chu space-y-10 text-left sm:text-justify">
                {body}
                {chapter?.sections.map((sec, sIdx) => {
                  const isPoem = sec.type === 'poem';

                  return (
                    <section key={sIdx} className="space-y-4 pt-4 border-t border-[var(--s-line)] first:border-t-0 first:pt-0">
                      {/* Section Title */}
                      <div className="text-center space-y-1">
                        {sec.title && <h3
                          style={{ fontFamily: "'UTM Avo', sans-serif" }}
                          className={`font-bold uppercase tracking-wider ${
                            isPoem ? 'text-lg sm:text-xl text-[var(--s-accent)]' : 'text-base sm:text-lg text-[var(--s-head)]'
                          }`}
                        >
                          {sec.title}
                        </h3>}
                        {sec.pageNumber && (
                          <div className="text-xs font-mono text-[var(--s-muted)]">
                            [Trang {sec.pageNumber}]
                          </div>
                        )}
                      </div>

                      {/* Section Body */}
                      {isPoem ? (
                        /* BÀI THƠ: Canh giữa, font nghiêng tao nhã Noto Serif, ngắt dòng chuẩn */
                        <div className="max-w-xl mx-auto py-3 px-4 bg-[var(--s-soft)] rounded-2xl border border-[var(--s-line)]">
                          <div
                            style={SERIF}
                            className="text-center italic text-[var(--s-ink)] leading-loose whitespace-pre-line text-base sm:text-lg space-y-4"
                          >
                            {sec.content}
                          </div>

                          {/* TÊN SƯ PHỤ: Căn phải, chữ ký nghệ thuật */}
                          {sec.author && (
                            <div className="pt-4 text-right">
                              <span
                                style={SERIF}
                                className="text-sm sm:text-base font-bold text-[var(--s-head)] italic inline-flex items-center gap-1.5 border-b border-[var(--s-accent)] pb-0.5"
                              >
                                <Feather className="w-3.5 h-3.5 text-[var(--s-accent)]" />
                                <span>{sec.author}</span>
                              </span>
                            </div>
                          )}
                        </div>
                      ) : (
                        /* BÀI VĂN XUÔI / TẢN VĂN: Chữ cái đầu Dropcap có gạch chân */
                        <div className="space-y-4 text-left sm:text-justify font-sans text-[var(--s-ink)]">
                          {sec.content.split('\n\n').map((paragraph, pIdx) => {
                            if (pIdx === 0 && paragraph.length > 80) {
                              const firstChar = paragraph.charAt(0);
                              const restText = paragraph.slice(1);
                              return (
                                <p key={pIdx} className="leading-relaxed [overflow-wrap:anywhere]">
                                  <span
                                    style={SERIF}
                                    className="text-5xl sm:text-6xl font-bold float-left mr-2.5 pb-0.5 leading-none text-[var(--s-head)] border-b-2 border-[#F2C14E]"
                                  >
                                    {firstChar}
                                  </span>
                                  {restText}
                                </p>
                              );
                            }
                            return (
                              <p key={pIdx} className="leading-relaxed [overflow-wrap:anywhere]">
                                {paragraph}
                              </p>
                            );
                          })}

                          {sec.author && (
                            <div className="pt-2 text-right">
                              <span className="text-sm sm:text-xs font-bold text-[var(--s-head)] italic">
                                — {sec.author}
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>

              {/* Bottom Chapter Navigation */}
              <div className="mt-10 sm:mt-12 pt-6 border-t border-[var(--s-line)] flex flex-wrap items-center justify-between gap-3 sm:gap-4">
                <Step
                  to={view.previous}
                  className="px-4 sm:px-5 py-2.5 min-h-11 flex-1 sm:flex-none rounded-xl bg-[#3A2718] hover:bg-[#4A3220] border border-[#F2C14E]/40 text-[#FFE5A3] text-xs font-bold uppercase tracking-wider transition-all shadow-md"
                >
                  ← Chương Trước
                </Step>

                <span className="text-sm sm:text-xs text-[var(--s-head)] font-bold order-first sm:order-none w-full sm:w-auto text-center">
                  Chương {index + 1} / {toc.length}
                </span>

                <Step
                  to={view.next}
                  className="px-4 sm:px-5 py-2.5 min-h-11 flex-1 sm:flex-none rounded-xl bg-[#F2C14E] hover:bg-[#ffde59] text-[#140D07] text-xs font-bold uppercase tracking-wider transition-all shadow-md"
                >
                  Chương Tiếp Theo →
                </Step>
              </div>
            </article>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 🌟 CHẾ ĐỘ 2: LẬT TRANG SÁCH 3D CHÂN THỰC (3D FLIPBOOK SPREAD) */}
      {/* ========================================================================= */}
      {readingMode === 'flip' && (
        <div className="flex-1 flex flex-col items-center justify-center p-3 sm:p-8 max-w-6xl mx-auto w-full">
          {/* 3D Book Container */}
          <div className="relative w-full flex flex-col md:flex-row md:aspect-[16/10] md:max-h-[75vh] rounded-3xl overflow-hidden shadow-[0_25px_60px_rgba(0,0,0,0.9)] border-4 border-[#3A2718] bg-[#140D07]">
            {/* Book Spine Center Crease */}
            <div className="hidden md:block absolute left-1/2 top-0 bottom-0 w-8 -translate-x-1/2 z-20 pointer-events-none bg-gradient-to-r from-black/40 via-black/80 to-black/40 shadow-2xl" />

            {/* Left Page */}
            <Leaf page={flipPages[currentFlipPage]} header="headerLeft" className="border-b md:border-b-0 md:border-r">
              <div className="h-full flex items-center justify-center text-xs text-[var(--s-muted)]">(Bìa trước)</div>
            </Leaf>

            {/* Right Page */}
            <Leaf page={flipPages[currentFlipPage + 1]} header="headerRight" className="md:border-l">
              <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-3">
                {view.next ? (
                  <>
                    <p className="text-xs text-[var(--s-muted)] italic">Hết chương. Đọc tiếp:</p>
                    <Link href={view.next.href} prefetch={false} className="min-h-11 inline-flex items-center text-base font-bold text-[var(--s-head)] underline underline-offset-4">
                      {view.next.title}
                    </Link>
                  </>
                ) : (
                  <>
                    <Flower2 className="w-10 h-10 text-[var(--s-accent)]" aria-hidden="true" />
                    <div className="text-sm font-bold text-[var(--s-head)]">TÙNG LÂM HÒA PHÚC</div>
                    <p className="text-xs text-[var(--s-muted)] italic">
                      Nguyện đem công đức này hồi hướng khắp mười phương pháp giới chúng sinh.
                    </p>
                  </>
                )}
              </div>
            </Leaf>
          </div>

          {/* FLIPBOOK NAVIGATION CONTROLS */}
          <div className="mt-5 sm:mt-6 w-full sm:w-auto flex flex-wrap items-center justify-center gap-3 sm:gap-4 bg-[#271910] px-3 sm:px-6 py-3 rounded-2xl border border-[#F2C14E]/30 shadow-xl">
            <button
              type="button"
              disabled={currentFlipPage === 0}
              onClick={handlePrevPage}
              className="px-4 py-2 min-h-11 sm:min-h-0 flex-1 sm:flex-none justify-center rounded-xl bg-[#3A2718] hover:bg-[#4A3220] text-[#FFE5A3] border border-[#F2C14E]/40 text-xs font-bold flex items-center gap-1.5 transition-all disabled:opacity-40 cursor-pointer shadow-sm"
            >
              <ChevronLeft className="w-4 h-4 text-[#F2C14E]" />
              <span>Lật Trang Trước</span>
            </button>

            {/* Page Slider */}
            <div className="flex items-center justify-center gap-3 w-full sm:w-auto order-first sm:order-none">
              <input
                type="range"
                aria-label="Trang đang đọc"
                min={0}
                max={Math.max(0, totalFlipPages - 1)}
                step={2}
                value={currentFlipPage}
                onChange={(e) => setCurrentFlipPage(Number(e.target.value))}
                className="min-w-0 flex-1 sm:flex-none h-11 sm:h-auto sm:w-48 accent-[#F2C14E] cursor-pointer"
              />
              <span className="text-xs font-mono font-bold text-[#F2C14E] min-w-[96px] text-center">
                Trang {currentFlipPage + 1} - {Math.min(currentFlipPage + 2, totalFlipPages)} / {totalFlipPages}
              </span>
            </div>

            {lastSpread && view.next ? (
              <Link
                href={view.next.href}
                prefetch={false}
                className="px-4 py-2 min-h-11 sm:min-h-0 flex-1 sm:flex-none justify-center rounded-xl bg-[#F2C14E] hover:bg-[#ffde59] text-[#140D07] text-xs font-bold flex items-center gap-1.5 transition-all shadow-md"
              >
                <span>Chương Tiếp Theo</span>
                <ChevronRight className="w-4 h-4 text-[#140D07]" />
              </Link>
            ) : (
              <button
                type="button"
                disabled={lastSpread}
                onClick={handleNextPage}
                className="px-4 py-2 min-h-11 sm:min-h-0 flex-1 sm:flex-none justify-center rounded-xl bg-[#F2C14E] hover:bg-[#ffde59] text-[#140D07] text-xs font-bold flex items-center gap-1.5 transition-all disabled:opacity-40 cursor-pointer shadow-md"
              >
                <span>Lật Trang Tiếp</span>
                <ChevronRight className="w-4 h-4 text-[#140D07]" />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Một trang của cuốn sách lật; không có trang thì hiện `children`. */
function Leaf({ page, header, className, children }: { page?: FlipPage; header: 'headerLeft' | 'headerRight'; className: string; children: React.ReactNode }) {
  return (
    <div className={`sach-giay md:flex-1 p-5 sm:p-8 min-h-[50svh] md:min-h-0 relative flex flex-col justify-between select-none overflow-x-hidden md:overflow-y-auto ${className}`}>
      {page ? (
        <>
          <div className="space-y-2">
            {/* Header bar */}
            <div className="flex items-center justify-between text-xs text-[var(--s-accent)] font-bold uppercase tracking-wider pb-2 border-b border-[var(--s-line)]">
              <span>{page[header]}</span>
              <span>Trang {page.pageNumber}</span>
            </div>

            {page.title && (
              <h3 style={{ fontFamily: "'UTM Avo', sans-serif" }} className="text-base font-bold text-[var(--s-head)] uppercase tracking-wide pt-1">
                {page.title}
              </h3>
            )}

            <div
              style={page.isPoem ? SERIF : undefined}
              className={`pt-1 text-base md:text-sm leading-relaxed whitespace-pre-line [overflow-wrap:anywhere] ${
                page.isPoem ? 'text-center italic' : 'text-left md:text-justify font-sans'
              }`}
            >
              {page.content}
            </div>

            {page.author && (
              <div style={SERIF} className="pt-2 text-right text-sm md:text-xs font-bold text-[var(--s-head)] italic">
                — {page.author}
              </div>
            )}
          </div>

          <div className="text-center text-xs font-mono text-[var(--s-accent)] pt-2 border-t border-[var(--s-line)]">
            — {page.pageNumber} —
          </div>
        </>
      ) : (
        children
      )}
    </div>
  );
}
