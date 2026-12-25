'use client';

// Một bài viết (hoặc một chủ đề Giới thiệu chưa dịch) ở địa chỉ của bản dịch: có bản dịch đã duyệt thì hiện bản dịch, chưa có thì hiện
// nguyên bài tiếng Việt kèm một dòng báo. Album ảnh, video và bài liên quan nằm ở bản tiếng Việt, liên kết ở đầu bài dẫn tới đó.
import { ArrowRight } from 'lucide-react';
import { RichHtmlBody } from '@/components/article/RichHtmlBody';
import { HeroBanner } from '@/components/tong-chi-tu-hoc/HeroBanner';
import { InfographicArticleRenderer } from '@/components/tong-chi-tu-hoc/chi-tiet/InfographicArticleRenderer';
import { useT } from './NgonNgu';

export type NoiDungBai = { title: string; subtitle: string; intro: string; html: string };

export function BaiDich({ banner, bannerPosition, original, translated, content }: { banner: string; bannerPosition?: string; /** Địa chỉ bản tiếng Việt. */ original: string; translated: boolean; content: NoiDungBai }) {
  const t = useT();
  const vi = translated ? undefined : 'vi';
  return (
    <div className="min-h-screen bg-[#2A1D14] text-[#e3d2c1] selection:bg-[#F2C14E] selection:text-black px-4 md:px-8 pb-16">
      <div lang={vi}>
        <HeroBanner id="overview" bannerUrl={banner} bannerPosition={bannerPosition || 'center 50%'} title={content.title} subtitle={content.subtitle || t('Tùng Lâm Hòa Phúc')} />
      </div>
      <div className="max-w-4xl mx-auto pt-6">
        <div className="mb-10 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-y border-[#F2C14E]/25 py-3 text-base text-[#FFE5A3]">
          {translated ? null : <p className="m-0">{t('Bài này chưa có bản dịch. Quý vị đang đọc bản tiếng Việt.')}</p>}
          <a href={original} hrefLang="vi" className="inline-flex min-h-11 items-center gap-2 font-bold text-[#F2C14E] underline-offset-4 hover:text-[#FFDE59] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F2C14E]">
            {t('Xem bản tiếng Việt đầy đủ')}
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </a>
        </div>
        <article lang={vi}>
          {content.intro ? <p className="max-w-3xl mx-auto mb-8 border-l-2 border-[#F2C14E]/60 pl-4 sm:pl-5 text-base sm:text-lg italic leading-relaxed text-[#FFE5A3]">{content.intro}</p> : null}
          {/* Bộ dựng thân bài cũ đoán cấu trúc theo chữ Việt; bản dịch hiện thẳng HTML đã lọc. */}
          {translated ? <RichHtmlBody html={content.html} /> : <InfographicArticleRenderer rawContent={content.html} title={content.title} subtitle={content.subtitle} />}
        </article>
      </div>
    </div>
  );
}
