'use client';
import { fitImage } from '@/utils/image';
import { imageSrcSet } from '@/lib/tlhp-content/media';

import { FC, useState, useEffect } from "react";
import { SectionTransitionOverlay } from "@/components/common/SectionTransitionOverlay";
import { TempleMark } from "@/components/common/TempleMark";
import { SectionHeader } from "@/components/common/SectionHeader";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useT } from "@/components/public/ngon-ngu/NgonNgu";

interface NewsItem {
  id: string;
  category: string;
  iconUrl?: string;
  title: string;
  subtitle: string;
  imgUrl: string;
  targetUrl: string;
  imgPosition?: string;
  templeMark?: string;
  /** "vi" ở bản dịch khi thẻ này chưa có bản dịch đã duyệt. */
  lang?: string;
}

/**
 * `items`: the cards the server built from what D1 holds as live (lib/v3-home-news.ts `loadHomeNews`), so the first paint already
 * has the real news and a post the admin hid or deleted never flashes. Without it the cards are asked of /api/home/news-carousel
 * once the page is up. There is no copy of the news written in this file: when D1 has none (or cannot be read) the block is not drawn.
 */
interface NewsSectionProps {
  items?: NewsItem[] | null;
}

export const NewsSection: FC<NewsSectionProps> = ({ items }) => {
  const t = useT();
  const [fetched, setFetched] = useState<NewsItem[] | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);
  const [slideDirection, setSlideDirection] = useState<'next' | 'prev'>('next');
  const given = Array.isArray(items);
  const newsList = Array.isArray(items) ? items : fetched;

  // The server gave no cards (not wired, or D1 could not be read there): ask the API once.
  useEffect(() => {
    if (given) return;
    let cancelled = false;
    async function fetchLatestNews() {
      try {
        const res = await fetch(`/api/home/news-carousel?t=${Date.now()}`, {
          cache: 'no-store',
          next: { revalidate: 0 },
        });
        const json = res.ok ? await res.json() : null;
        if (!cancelled) setFetched(json?.success && Array.isArray(json.data) ? json.data : []);
      } catch (err) {
        console.log('Không tải được tin mới nhất:', err);
        if (!cancelled) setFetched([]);
      }
    }
    fetchLatestNews();
    return () => {
      cancelled = true;
    };
  }, [given]);

  // Still asking: keep the block's place so the page below does not jump. Nothing live (or unreadable): no block.
  if (newsList === null) return <section aria-hidden="true" className="w-full min-h-[760px] bg-[#1A120B]" />;
  if (newsList.length === 0) return null;

  const total = newsList.length;

  const prevSlide = () => {
    setSlideDirection('prev');
    setActiveIdx((prev) => (prev - 1 + total) % total);
  };

  const nextSlide = () => {
    setSlideDirection('next');
    setActiveIdx((prev) => (prev + 1) % total);
  };

  const safeIdx = activeIdx % total;
  const currentNews = newsList[safeIdx] || newsList[0];
  const prevNews = newsList[(safeIdx - 1 + total * 10) % total] || newsList[0];
  const nextNews = newsList[(safeIdx + 1) % total] || newsList[0];

  const animClass = slideDirection === 'next' ? 'animate-slide-next' : 'animate-slide-prev';

  return (
    <section className="w-full py-12 md:py-16 relative overflow-hidden bg-[#1A120B]">
      {/* ── Keyframe Animations cho hiệu ứng trượt ngang mượt mà ── */}
      <style>{`
        @keyframes slideInFromRight {
          from { transform: translateX(8%); opacity: 0.6; }
          to { transform: translateX(0); opacity: 1; }
        }
        @keyframes slideInFromLeft {
          from { transform: translateX(-8%); opacity: 0.6; }
          to { transform: translateX(0); opacity: 1; }
        }
        .animate-slide-next {
          animation: slideInFromRight 0.5s cubic-bezier(0.25, 1, 0.5, 1) forwards;
        }
        .animate-slide-prev {
          animation: slideInFromLeft 0.5s cubic-bezier(0.25, 1, 0.5, 1) forwards;
        }
      `}</style>

      {/* ── Seamless Gradient Blur Overlay ── */}
      <SectionTransitionOverlay position="both" />

      {/* ── Background Image với độ mờ mượt mà ── */}
      <div className="absolute inset-0 pointer-events-none">
        <img width={640} height={480}
          key={`bg-${activeIdx}`}
          src={fitImage(currentNews.imgUrl, 640)}
          alt={t("Bối cảnh")}
          className={`w-full h-full object-cover opacity-20 blur-[2px] transition-all duration-700 ${animClass}`}
          loading="lazy"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#1A120B] via-transparent to-[#1A120B]" />
      </div>

      {/* ── 1. HEADER SECTION ── */}
      <SectionHeader
        title={t("TIN MỚI NHẤT")}
        iconUrl="/images/icons/icon-tin-moi-nhat-160.webp"
      />

      {/* ── 2. CAROUSEL TRẢI RỘNG VỚI HIỆU ỨNG TRƯỢT (LO L UNIVERSE STYLE - BẢN 3 CARD CHUẨN GỐC) ── */}
      <div className="relative w-full max-w-[1720px] mx-auto z-20 overflow-visible py-4 sm:py-6 px-0 sm:px-2 md:px-4 select-none">
        <div className="flex items-center justify-center w-full min-h-[500px] md:min-h-[580px] lg:min-h-[640px]">

          {/* ── 3A. LEFT SIDE PREVIEW CARD ── */}
          <div
            onClick={prevSlide}
            className="hidden lg:flex flex-col items-center justify-center w-[18%] xl:w-[20%] -mr-12 xl:-mr-14 z-10 cursor-pointer transition-all duration-500 grayscale brightness-60 opacity-60 hover:opacity-85 hover:brightness-85 group shrink-0"
          >
            {/* Box Ảnh Bên Trái với viền mờ dần ở cả 2 mép (mép ngoài và góc trong luồn dưới card chính) */}
            <div className="relative w-full h-[320px] md:h-[380px] lg:h-[430px] overflow-hidden border-y border-l border-[#F2C14E]/30 rounded-l-xl shadow-2xl [mask-image:linear-gradient(to_right,transparent_0%,black_28%,black_82%,transparent_100%)]">
              <img width={640} height={480} loading="lazy" decoding="async"
                key={`left-img-${prevNews.id}`}
                src={fitImage(prevNews.imgUrl, 360)}
                alt={prevNews.title}
                style={{ objectPosition: prevNews.imgPosition || 'center 35%' }}
                className={`w-full h-full object-cover ${animClass}`}
              />
              <div className="absolute inset-0 bg-black/40" />
            </div>

            {/* Thanh Chú Thích Tối Giản Bên Trái (Viền và nền mờ dần cả mép ngoài lẫn góc trong) */}
            <div lang={prevNews.lang} className="w-full py-2.5 px-3 text-center bg-[#1A120B]/90 border-b border-l border-[#F2C14E]/30 rounded-bl-xl flex flex-col items-center justify-center [mask-image:linear-gradient(to_right,transparent_0%,black_28%,black_82%,transparent_100%)]">
              {prevNews.iconUrl && (
                <div className="w-7 h-7 rounded-full border border-[#F2C14E]/60 bg-[#1C120B] shadow-[0_0_10px_rgba(242,193,78,0.3)] flex items-center justify-center p-1 mb-1">
                  <img width={128} height={128} loading="lazy" decoding="async"
                    src={fitImage(prevNews.iconUrl, 160)}
                    alt={t("Biểu tượng")}
                    className="w-full h-full object-contain opacity-85"
                  />
                </div>
              )}
              <h4
                className="text-base md:text-lg font-normal uppercase text-amber-100/90 truncate max-w-[90%] mx-auto"
                style={{ fontFamily: "'UTM Niagara', serif", fontWeight: "normal" }}
              >
                {prevNews.title}
              </h4>
              {prevNews.subtitle && (
                <p
                  className="text-[10px] sm:text-[11px] text-[#E5A93C] font-medium italic normal-case truncate max-w-[95%] mt-0.5"
                  style={{ fontFamily: "'UTM Avo', sans-serif" }}
                >
                  {prevNews.subtitle}
                </p>
              )}
            </div>
          </div>

          {/* ── 3B. CENTER ACTIVE CARD (ẢNH TO NHẤT, RỘNG RÃI & HOÀNH TRÁNG THEO MẪU LIÊN MINH) ── */}
          <div className="relative w-full lg:w-[66%] xl:w-[64%] max-w-[1020px] flex flex-col items-center z-30 px-2 sm:px-4 shrink-0">
            {/* Box Ảnh Chính To Bề Thế - Shadow đa tầng mịn màng, fade hòa tan vào nền không lộ cạnh */}
            <div
              className="relative w-full overflow-hidden border-2 border-[#F2C14E] rounded-2xl shadow-[0_15px_35px_rgba(0,0,0,0.6),0_35px_80px_rgba(0,0,0,0.45),0_60px_130px_rgba(0,0,0,0.3),0_0_50px_rgba(242,193,78,0.18)] group cursor-pointer"
              style={{
                height: "clamp(340px, 44vw, 520px)",
              }}
              onClick={() => (window.location.href = currentNews.targetUrl)}
            >
              <img width={640} height={480} loading="lazy" decoding="async"
                key={`center-img-${currentNews.id}`}
                src={fitImage(currentNews.imgUrl, 960)}
                srcSet={imageSrcSet(currentNews.imgUrl, [640, 960, 1280, 1920])}
                sizes="(min-width: 1536px) 1000px, (min-width: 1024px) 66vw, 100vw"
                alt={currentNews.title}
                style={{ objectPosition: currentNews.imgPosition || 'center 20%' }}
                className={`w-full h-full object-cover group-hover:scale-105 transition-transform duration-700 ease-out ${animClass}`}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-black/20 pointer-events-none" />
              <TempleMark name={currentNews.templeMark} className="left-3 top-3 sm:left-5 sm:top-5" />

              {/* Nút Chuyển Slide Trái */}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  prevSlide();
                }}
                className="absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 w-11 h-11 sm:w-13 sm:h-13 rounded-full flex items-center justify-center border-2 border-[#F2C14E] bg-[#2A1D14]/90 text-[#F2C14E] hover:bg-[#F2C14E] hover:text-[#2A1D14] transition-all hover:scale-110 shadow-2xl z-40 cursor-pointer"
                aria-label={t("Slide trước")}
              >
                <ChevronLeft className="w-6 h-6 sm:w-7 sm:h-7 stroke-[2.5]" />
              </button>

              {/* Nút Chuyển Slide Phải */}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  nextSlide();
                }}
                className="absolute right-3 sm:right-5 top-1/2 -translate-y-1/2 w-11 h-11 sm:w-13 sm:h-13 rounded-full flex items-center justify-center border-2 border-[#F2C14E] bg-[#2A1D14]/90 text-[#F2C14E] hover:bg-[#F2C14E] hover:text-[#2A1D14] transition-all hover:scale-110 shadow-2xl z-40 cursor-pointer"
                aria-label={t("Slide sau")}
              >
                <ChevronRight className="w-6 h-6 sm:w-7 sm:h-7 stroke-[2.5]" />
              </button>
            </div>

            {/* ── KHUNG CHÚ THÍCH TRUNG TÂM (CÓ BIỂU TƯỢNG VÒNG TRÒN VIỀN VÀNG & NÉT KẺ GRADIENT) ── */}
            <div
              lang={currentNews.lang}
              className="relative -mt-10 sm:-mt-14 z-40 flex items-center justify-center w-[92%] sm:w-[84%] max-w-[760px] cursor-pointer group"
              onClick={() => (window.location.href = currentNews.targetUrl)}
            >
              <div className="relative w-full bg-gradient-to-b from-[#251810]/98 via-[#1C120B]/98 to-[#120B07]/98 border border-[#F2C14E]/70 rounded-xl px-5 sm:px-8 pt-8 sm:pt-9 pb-4 sm:pb-5 text-center flex flex-col items-center justify-center shadow-[0_12px_28px_rgba(0,0,0,0.6),0_30px_70px_rgba(0,0,0,0.45),0_50px_100px_rgba(0,0,0,0.25),0_0_35px_rgba(242,193,78,0.12)] backdrop-blur-md transition-transform group-hover:scale-[1.02]">
                
                {/* 🌟 Biểu Tượng Icon Đặt Trong Đường Tròn Viền Vàng Hoàng Kim (Tỏa sáng như mẫu thumbnail) */}
                {currentNews.iconUrl && (
                  <div className="absolute -top-7 sm:-top-8 md:-top-9 left-1/2 -translate-x-1/2 w-14 h-14 sm:w-16 sm:h-16 md:w-18 md:h-18 rounded-full border-2 border-[#F2C14E] bg-[#1C120B] shadow-[0_0_20px_rgba(242,193,78,0.5),0_6px_20px_rgba(0,0,0,0.9)] flex items-center justify-center p-2.5 sm:p-3 transition-transform group-hover:scale-110 duration-300 z-50">
                    <img width={128} height={128}
                      src={fitImage(currentNews.iconUrl, 160)}
                      alt={currentNews.category || t('Biểu tượng')}
                      className="w-full h-full object-contain drop-shadow-[0_2px_8px_rgba(242,193,78,0.6)]"
                      loading="lazy"
                    />
                  </div>
                )}

                {/* 1. Tiêu Đề Bài Viết Vàng Kim (UTM Niagara): KHÔNG BOLD + HÀO QUANG TỎA MỜ DẦN VÀO KHÔNG GIAN (KHÔNG BỊ CẮT HỘP) */}
                <div className="relative w-full flex items-center justify-center mt-1 sm:mt-1.5 mb-1.5 overflow-visible">
                  {/* Hào quang nền mờ dịu tỏa vào không gian 360 độ */}
                  <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(ellipse_at_center,rgba(242,193,78,0.18)_0%,rgba(242,193,78,0.05)_45%,transparent_75%)] blur-md -z-10" />

                  <h3
                    className="text-2xl sm:text-3xl md:text-4xl uppercase font-normal text-[#F2C14E] leading-tight px-2 text-center"
                    style={{
                      fontFamily: "'UTM Niagara', 'Playfair Display', serif",
                      fontWeight: "normal",
                      textShadow: "0 0 18px rgba(242,193,78,0.65), 0 0 38px rgba(242,193,78,0.3)",
                    }}
                  >
                    {currentNews.title}
                  </h3>
                </div>

                {/* 2. Sub Tiêu Đề Bài Viết Ở DƯỚI: Chữ Thường, Regular (Ko Bold), Font UTM Avo */}
                {currentNews.subtitle && (
                  <p
                    className="text-[12px] sm:text-[13px] md:text-[14px] font-medium italic normal-case tracking-[0.03em] text-[#E5A93C] max-w-[92%]"
                    style={{
                      fontFamily: "'UTM Avo', sans-serif",
                    }}
                  >
                    {currentNews.subtitle}
                  </p>
                )}

              </div>
            </div>

          </div>

          {/* ── 3C. RIGHT SIDE PREVIEW CARD ── */}
          <div
            onClick={nextSlide}
            className="hidden lg:flex flex-col items-center justify-center w-[18%] xl:w-[20%] -ml-12 xl:-ml-14 z-10 cursor-pointer transition-all duration-500 grayscale brightness-60 opacity-60 hover:opacity-85 hover:brightness-85 group shrink-0"
          >
            {/* Box Ảnh Bên Phải với viền mờ dần ở cả 2 mép (góc trong luồn dưới card chính và mép ngoài) */}
            <div className="relative w-full h-[320px] md:h-[380px] lg:h-[430px] overflow-hidden border-y border-r border-[#F2C14E]/30 rounded-r-xl shadow-2xl [mask-image:linear-gradient(to_right,transparent_0%,black_18%,black_72%,transparent_100%)]">
              <img width={640} height={480} loading="lazy" decoding="async"
                key={`right-img-${nextNews.id}`}
                src={fitImage(nextNews.imgUrl, 360)}
                alt={nextNews.title}
                style={{ objectPosition: nextNews.imgPosition || 'center 35%' }}
                className={`w-full h-full object-cover ${animClass}`}
              />
              <div className="absolute inset-0 bg-black/40" />
            </div>

            {/* Thanh Chú Thích Tối Giản Bên Phải (Viền và nền mờ dần cả góc trong lẫn mép ngoài) */}
            <div lang={nextNews.lang} className="w-full py-2.5 px-3 text-center bg-[#1A120B]/90 border-b border-r border-[#F2C14E]/30 rounded-br-xl flex flex-col items-center justify-center [mask-image:linear-gradient(to_right,transparent_0%,black_18%,black_72%,transparent_100%)]">
              {nextNews.iconUrl && (
                <div className="w-7 h-7 rounded-full border border-[#F2C14E]/60 bg-[#1C120B] shadow-[0_0_10px_rgba(242,193,78,0.3)] flex items-center justify-center p-1 mb-1">
                  <img width={128} height={128} loading="lazy" decoding="async"
                    src={fitImage(nextNews.iconUrl, 160)}
                    alt={t("Biểu tượng")}
                    className="w-full h-full object-contain opacity-85"
                  />
                </div>
              )}
              <h4
                className="text-base md:text-lg font-normal uppercase text-amber-100/90 truncate max-w-[90%] mx-auto"
                style={{ fontFamily: "'UTM Niagara', serif", fontWeight: "normal" }}
              >
                {nextNews.title}
              </h4>
              {nextNews.subtitle && (
                <p
                  className="text-[10px] sm:text-[11px] text-[#E5A93C] font-medium italic normal-case truncate max-w-[95%] mt-0.5"
                  style={{ fontFamily: "'UTM Avo', sans-serif" }}
                >
                  {nextNews.subtitle}
                </p>
              )}
            </div>
          </div>

        </div>
      </div>
    </section>
  );
};

export default NewsSection;