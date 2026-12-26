'use client';

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowLeft, ArrowRight, Calendar, Sparkles, Scroll, Landmark, User, HeartHandshake, BookOpen } from 'lucide-react';
import type { GioiThieuTopicDetail } from '@/data/gioi-thieu-data';
import { InfographicArticleRenderer } from '@/components/tong-chi-tu-hoc/chi-tiet/InfographicArticleRenderer';
import { RichHtmlBody } from '@/components/article/RichHtmlBody';
import { useHref, useLang, useT } from '@/components/public/ngon-ngu/NgonNgu';
import { fitImage } from '@/utils/image';
import { imageSrcSet } from '@/lib/tlhp-content/media';

/** Chủ đề khác đang hiển thị, đủ để vẽ một thẻ liên kết. */
export interface OtherAboutTopic {
  id: string;
  slug: string;
  title: string;
  tag?: string;
}

interface Props {
  /** Chủ đề đọc từ D1 (đã là chủ đề đang hiển thị). */
  detail: GioiThieuTopicDetail;
  others: OtherAboutTopic[];
  slug?: string;
  /** Phần kể chuyện của trang Lịch sử, đặt ngay dưới đầu trang; trang khác không truyền. */
  keChuyen?: React.ReactNode;
}

export function GioiThieuDetailLayout({ detail: topic, others, keChuyen }: Props) {

  const t = useT();
  const href = useHref();
  // Bộ dựng thân bài cũ đoán cấu trúc theo chữ Việt; bản dịch hiện thẳng HTML đã lọc.
  const translated = useLang() !== null;
  const otherTopics = others;

  return (
    <div className="min-h-screen bg-[#2A1D14] text-[#e3d2c1] selection:bg-[#F2C14E] selection:text-black flex flex-col justify-between">
      <div className="flex-1 pb-16 pt-20">
        {/* ── HERO BANNER TOP ── */}
        <div className="relative w-full overflow-hidden bg-[#2A1D14] pt-12 pb-14 border-b border-[#F2C14E]/20">
          <img
            // Nền mờ (opacity 0,25, blur) phủ rộng cả khung: bậc 640 cho điện thoại, 1280 cho máy tính.
            src={fitImage(topic.heroBanner, 640) || '/images/hero/toan-canh-chua-1280.webp'}
            srcSet={imageSrcSet(topic.heroBanner || '', [640, 1280])}
            sizes="(min-width: 1024px) 100vw, 160px"
            alt=""
            aria-hidden="true"
            width={640}
            height={360}
            fetchPriority="low"
            decoding="async"
            className="absolute inset-0 w-full h-full object-cover opacity-25 blur-[2px] pointer-events-none scale-105"
            style={{ objectPosition: topic.heroBannerPosition || 'center 50%' }}
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#2A1D14]/60 via-[#2A1D14]/85 to-[#2A1D14] pointer-events-none" />

          <div className="relative z-10 max-w-[1200px] mx-auto px-4 md:px-8 text-center flex flex-col items-center">
            {/* Back link */}
            <Link
              href={href('/gioi-thieu')}
              className="inline-flex items-center gap-2 px-4 py-2 min-h-11 sm:min-h-0 sm:py-1.5 rounded-full border border-[#F2C14E]/40 bg-[#25170E]/80 text-[#F2C14E] text-sm sm:text-xs font-bold uppercase tracking-wider hover:bg-[#F2C14E] hover:text-black transition-all mb-6 shadow-md"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{t("Tất Cả Mục Giới Thiệu")}</span>
            </Link>

            {/* Tag badge */}
            <div className="px-3.5 py-1 rounded-full bg-[#F2C14E]/15 border border-[#F2C14E]/50 text-[#F2C14E] text-xs font-bold tracking-widest uppercase mb-3">
              {topic.tag || topic.groupCategoryName || t('Tùng Lâm Hòa Phúc')}
            </div>

            {/* Main title with golden decorative lines */}
            <div className="flex items-center justify-center w-full my-2 gap-3 md:gap-6">
              <div className="flex-1 h-[1px] bg-gradient-to-r from-transparent via-[#F2C14E]/50 to-[#F2C14E]" />
              <h1
                style={{ fontFamily: "'UTM Niagara', sans-serif" }}
                className="text-4xl sm:text-5xl md:text-6xl font-normal text-[#ffde59] uppercase tracking-wider drop-shadow-[0_0_18px_rgba(242,193,78,0.7)] text-center leading-tight max-w-3xl"
              >
                {topic.title}
              </h1>
              <div className="flex-1 h-[1px] bg-gradient-to-l from-transparent via-[#F2C14E]/50 to-[#F2C14E]" />
            </div>

            <p
              style={{ fontFamily: "'UTM Avo', sans-serif" }}
              className="text-sm md:text-base text-[#e3d2c1] tracking-wide font-normal max-w-2xl mx-auto px-4 leading-relaxed text-balance text-center mt-2"
            >
              {topic.subtitle}
            </p>
          </div>
        </div>

        {keChuyen}

        {/* ── MAIN CONTENT CONTAINER ── */}
        <div className="max-w-[1200px] mx-auto px-4 md:px-8 mt-10 space-y-12">
          {/* 1. OVERVIEW & PORTRAIT BLOCK */}
          {topic.overviewSummary && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-center bg-[#25170E]/80 border border-[#F2C14E]/30 rounded-2xl p-5 sm:p-8 md:p-10 shadow-2xl backdrop-blur-xs">
              {topic.portraitImage && (
                <div className="lg:col-span-5 relative">
                  <div className="relative rounded-2xl overflow-hidden border-2 border-[#F2C14E]/60 shadow-[0_0_30px_rgba(242,193,78,0.2)] aspect-[4/3] sm:aspect-[16/11] bg-[#1A120B]">
                    <img
                      src={fitImage(topic.portraitImage, 640)}
                      srcSet={imageSrcSet(topic.portraitImage, [360, 640, 960])}
                      sizes="(min-width: 1024px) 440px, 92vw"
                      alt={topic.title}
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        const el = e.currentTarget as HTMLImageElement;
                        el.removeAttribute('srcset');
                        el.src = '/images/hero/toan-canh-chua-1280.webp';
                      }}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#1A120B]/80 via-transparent to-transparent pointer-events-none" />
                  </div>
                </div>
              )}

              <div className={`${topic.portraitImage ? 'lg:col-span-7' : 'lg:col-span-12'} flex flex-col justify-center space-y-4 text-left`}>
                <div className="flex items-center gap-2 text-[#F2C14E] text-xs font-bold uppercase tracking-wider">
                  <Sparkles className="w-4 h-4" />
                  <span>{t("Tổng Quan Khái Lược")}</span>
                </div>
                <p
                  style={{ fontFamily: "'UTM Avo', sans-serif" }}
                  className="text-base text-[#e3d2c1] leading-relaxed"
                >
                  {topic.overviewSummary}
                </p>
              </div>
            </div>
          )}

          {/* 2. GOLDEN QUOTE / PHÁP NGỮ BLOCK */}
          {topic.quoteContent && topic.quoteContent.length > 0 && (
            <div className="relative rounded-2xl border border-[#F2C14E]/60 bg-gradient-to-b from-[#321F14] to-[#20140D] p-5 sm:p-10 text-center shadow-xl overflow-hidden">
              <div className="absolute top-0 left-1/2 -translate-x-1/2 w-40 h-[2px] bg-gradient-to-r from-transparent via-[#F2C14E] to-transparent" />
              <div className="w-10 h-10 mx-auto mb-3 rounded-full bg-[#3a2718] border border-[#F2C14E]/80 flex items-center justify-center text-[#ffde59] shadow-md">
                <span className="text-xl">🪔</span>
              </div>
              <h3
                style={{ fontFamily: "'UTM Niagara', serif" }}
                className="text-2xl sm:text-3xl text-[#F2C14E] uppercase tracking-widest mb-4 font-normal"
              >
                {topic.quoteTitle || t('LỜI DẠY')}
              </h3>
              <div className="space-y-1.5 max-w-2xl mx-auto italic text-base text-[#FFE5A3]">
                {topic.quoteContent.map((line: string, idx: number) => (
                  <p key={idx}>{line}</p>
                ))}
              </div>
              {topic.quoteAuthor && (
                <div className="mt-4 pt-3 border-t border-[#F2C14E]/20 text-xs font-bold text-[#F2C14E] uppercase tracking-widest">
                  — {topic.quoteAuthor} —
                </div>
              )}
            </div>
          )}

          {/* 3. MILESTONES TIMELINE (IF EXISTS) */}
          {topic.milestones && topic.milestones.length > 0 && (
            <div className="space-y-6">
              <div className="flex items-center justify-center w-full my-4 gap-4">
                <div className="flex-1 h-[1px] bg-gradient-to-r from-transparent via-[#F2C14E]/40 to-[#F2C14E]" />
                <h2
                  style={{ fontFamily: "'UTM Niagara', serif" }}
                  className="text-2xl sm:text-4xl text-[#ffde59] uppercase tracking-wider font-normal text-center sm:whitespace-nowrap"
                >
                  {t("DẤU MỐC LỊCH SỬ & CÔNG HẠNH")}
                </h2>
                <div className="flex-1 h-[1px] bg-gradient-to-l from-transparent via-[#F2C14E]/40 to-[#F2C14E]" />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
                {topic.milestones.map((m: any, idx: number) => (
                  <div
                    key={idx}
                    className="p-5 rounded-xl border border-[#F2C14E]/30 bg-[#25170E] hover:border-[#F2C14E] transition-all flex flex-col justify-between shadow-lg"
                  >
                    <div>
                      <div className="inline-block px-3 py-1 rounded-full bg-[#F2C14E]/15 border border-[#F2C14E]/40 text-[#F2C14E] text-xs font-bold tracking-wider mb-3">
                        {m.year}
                      </div>
                      <h4 className="text-base font-bold text-white mb-2 leading-snug">
                        {m.title}
                      </h4>
                      <p className="text-sm text-[#e3d2c1]/80 leading-relaxed">
                        {m.description}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 4. MAIN ARTICLE BODY */}
          <div className="p-4 sm:p-10 rounded-2xl border border-[#F2C14E]/30 bg-[#25170E]/60 shadow-xl space-y-6 text-base leading-relaxed text-[#e3d2c1] text-left">
            {translated ? <RichHtmlBody html={topic.mainContentHtml || ''} /> : <InfographicArticleRenderer
              rawContent={topic.content || topic.mainContentHtml || ''}
              title={topic.title}
              subtitle={topic.subtitle}
            />}
          </div>

          {/* 5. PHOTO GALLERY (IF EXISTS) */}
          {topic.galleryImages && topic.galleryImages.length > 0 && (
            <div className="space-y-6">
              <div className="flex items-center justify-center w-full my-4 gap-4">
                <div className="flex-1 h-[1px] bg-gradient-to-r from-transparent via-[#F2C14E]/40 to-[#F2C14E]" />
                <h2
                  style={{ fontFamily: "'UTM Niagara', serif" }}
                  className="text-2xl sm:text-4xl text-[#ffde59] uppercase tracking-wider font-normal text-center sm:whitespace-nowrap"
                >
                  {t("HÌNH ẢNH TƯ LIỆU THỰC TẾ")}
                </h2>
                <div className="flex-1 h-[1px] bg-gradient-to-l from-transparent via-[#F2C14E]/40 to-[#F2C14E]" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {topic.galleryImages.map((img: any, idx: number) => (
                  <div
                    key={idx}
                    className="group relative rounded-xl overflow-hidden border border-[#F2C14E]/30 bg-[#1A120B] shadow-md"
                  >
                    <div className="relative aspect-[4/3] overflow-hidden">
                      <img
                        src={fitImage(img.url, 640)}
                        srcSet={imageSrcSet(img.url, [360, 640, 960])}
                        sizes="(min-width: 1024px) 288px, (min-width: 640px) 45vw, 92vw"
                        alt={img.caption}
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        onError={(e) => {
                          const el = e.currentTarget as HTMLImageElement;
                          el.removeAttribute('srcset');
                          el.src = '/images/hero/toan-canh-chua-1280.webp';
                        }}
                      />
                    </div>
                    {img.caption || !translated ? <div className="p-3 bg-[#20140D] border-t border-[#F2C14E]/20 text-xs text-[#e3d2c1]/90 italic text-center">
                      {img.caption}
                    </div> : null}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 6. DISCOVER MORE TOPICS GRID */}
          <div className="space-y-6 pt-6">
            <div className="flex items-center justify-center w-full my-4 gap-4">
              <div className="flex-1 h-[1px] bg-gradient-to-r from-transparent via-[#F2C14E]/40 to-[#F2C14E]" />
              <h2
                style={{ fontFamily: "'UTM Niagara', serif" }}
                className="text-2xl sm:text-4xl text-[#ffde59] uppercase tracking-wider font-normal text-center sm:whitespace-nowrap"
              >
                {t("CÁC MỤC GIỚI THIỆU KHÁC")}
              </h2>
              <div className="flex-1 h-[1px] bg-gradient-to-l from-transparent via-[#F2C14E]/40 to-[#F2C14E]" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {otherTopics.slice(0, 3).map((item) => (
                <Link
                  key={item.id}
                  href={href(`/gioi-thieu/${item.slug}`)}
                  prefetch={false}
                  className="p-4 min-h-14 rounded-xl border border-[#F2C14E]/30 bg-[#25170E] hover:border-[#F2C14E] hover:-translate-y-1 transition-all flex items-center justify-between gap-3 group shadow-lg"
                >
                  <div className="space-y-1">
                    <span className="text-xs font-bold uppercase text-[#F2C14E] tracking-wider">
                      {item.tag}
                    </span>
                    <h4
                      style={{ fontFamily: "'UTM Niagara', serif" }}
                      className="text-xl text-[#F2C14E] group-hover:text-white transition-colors"
                    >
                      {item.title}
                    </h4>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[#F2C14E] group-hover:translate-x-1 transition-transform shrink-0" />
                </Link>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
