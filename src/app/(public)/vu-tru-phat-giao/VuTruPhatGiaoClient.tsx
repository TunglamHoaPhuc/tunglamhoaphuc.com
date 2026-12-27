'use client';

import { useState } from 'react';
import Header from '@/components/public/layout/Header';
import Footer from '@/components/public/layout/Footer';
import { InteractiveMap2D } from '@/features/universe/components/InteractiveMap2D';
import { UniverseGridMode } from '@/features/universe/components/UniverseGridMode';
import type { V3Area } from '@/lib/v3-data';
import type { MapSpot } from '@/lib/v3-areas';
import { fitImage, getImageUrl } from '@/utils/image';
import { useLang, useT } from '@/components/public/ngon-ngu/NgonNgu';

// Khu vực và các điểm trên sơ đồ do máy chủ đọc từ D1 (page.tsx): khu vực ẩn hay đã xóa không có trong lưới lẫn sơ đồ.
export default function VuTruPhatGiaoClient({ areas, spots }: { areas: V3Area[]; spots: MapSpot[] }) {
  const t = useT();
  const lang = useLang();
  const [viewMode, setViewMode] = useState<'grid' | '2d'>('grid');

  // Lấy ảnh khu vực tiêu biểu (Tam Bảo - Đại Hùng Bảo Điện) làm nền Header
  // Nền mờ 30% dưới mặt nạ: bậc 640 là đủ (ảnh chỉ trang trí, mờ).
  const headerBgImage = getImageUrl(areas[0]?.imgUrl || '/anh-goc/media-tunglamhoaphuc/tunglamhoaphuc2/04-vu-tru-phat-giao/khu-vuc/tam-bao.webp');

  return (
    <>
      {/* ════════════════════════════════════════════════════════════════════════
          CHẾ ĐỘ 1: VIEWMODE === '2d' (CHỈ KHI NHẤP NÚT SƠ ĐỒ 2D)
          TOÀN MÀN HÌNH KHÔNG HEADER - KHÔNG FOOTER - CÓ NÚT QUAY LẠI DẠNG LƯỚI
      ════════════════════════════════════════════════════════════════════════ */}
      {viewMode === '2d' ? (
        <main className="fixed inset-0 w-full h-dvh overflow-hidden z-50 bg-[#1C130D] text-[#e3d2c1] selection:bg-[#F2C14E] selection:text-black">
          <InteractiveMap2D spots={spots} onExit2DMode={() => setViewMode('grid')} />
        </main>
      ) : (
        /* ════════════════════════════════════════════════════════════════════════
            CHẾ ĐỘ 2: VIEWMODE === 'grid' (MẶC ĐỊNH HIỂN THỊ DẠNG LƯỚI CÁC KHU VỰC)
        ════════════════════════════════════════════════════════════════════════ */
        <div className="min-h-screen bg-[#2A1D14] text-[#e3d2c1] selection:bg-[#F2C14E] selection:text-black flex flex-col">
          {/* Header Title Centered với watermark Tông Phong Truyền Thừa */}
          <div className="relative w-full overflow-hidden bg-[#2A1D14] pt-28 pb-10">
            {/* Ảnh nền đằng sau mờ phủ gradient hòa quyện như Tông Phong Truyền Thừa */}
            {headerBgImage && (
              <div className="absolute inset-0 opacity-30 pointer-events-none mix-blend-luminosity [mask-image:radial-gradient(ellipse_at_center,black_20%,transparent_75%)]">
                {/* Ảnh trang trí mờ 30%: bản nhỏ, ưu tiên thấp để không tranh băng thông với nội dung (LCP). */}
                <img
                  width={640}
                  height={427}
                  src={fitImage(headerBgImage, 640)}
                  alt=""
                  aria-hidden="true"
                  decoding="async"
                  fetchPriority="low"
                  className="w-full h-full object-cover"
                  style={{ objectPosition: 'center 35%' }}
                />
              </div>
            )}
            {/* Hiệu ứng gradient mờ mềm mại hòa vào nền nâu */}
            <div className="absolute inset-0 bg-gradient-to-b from-[#2A1D14]/40 via-[#2A1D14]/70 to-[#2A1D14] pointer-events-none" />

            <div className="relative z-10 max-w-[1280px] mx-auto px-4 md:px-10 flex flex-col items-center justify-center text-center">
              <div className="w-10 h-10 rounded-full bg-[#3a2718] border border-[#f2cc8f]/40 flex items-center justify-center text-[#ffde59] mb-2 shadow-md">
                <span className="text-xl">☸</span>
              </div>

              <div className="flex items-center justify-center w-full my-4 gap-4 md:gap-8">
                <div className="flex-1 h-[1px] bg-gradient-to-r from-transparent via-[#F2C14E]/50 to-[#F2C14E]" />
                <h1
                  style={{ fontFamily: "'UTM Niagara', sans-serif" }}
                  // Tên dịch có thể dài hơn tên tiếng Việt: ở điện thoại được xuống dòng.
                  className={`text-5xl sm:text-6xl md:text-7xl font-normal text-[#ffde59] uppercase tracking-wider drop-shadow-[0_0_18px_rgba(242,193,78,0.7)] ${lang ? 'sm:whitespace-nowrap sm:shrink-0' : 'whitespace-nowrap flex-shrink-0'}`}
                >
                  {t('Vũ Trụ Phật Giáo').toUpperCase()}
                </h1>
                <div className="flex-1 h-[1px] bg-gradient-to-l from-transparent via-[#F2C14E]/50 to-[#F2C14E]" />
              </div>

              <p
                style={{ fontFamily: "'UTM Avo', sans-serif" }}
                className="text-sm md:text-base text-[#e3d2c1] tracking-wide font-normal max-w-2xl mx-auto px-4 leading-relaxed text-balance text-center"
              >
                {/* Bản tiếng Việt có dấu cách không ngắt để giữ các từ ghép trên một dòng. */}
                {lang ? t('Sơ đồ không gian kiến trúc & hệ thống tự viện Tùng Lâm Hòa Phúc.') : <>Sơ đồ không gian kiến&nbsp;trúc &amp; Hệ&nbsp;thống tự&nbsp;viện Tùng&nbsp;Lâm&nbsp;Hòa&nbsp;Phúc.</>}
              </p>
            </div>
          </div>

          <main className="max-w-[1280px] mx-auto px-4 md:px-10 pb-12 md:pb-16 w-full flex-1">
            <UniverseGridMode areas={areas} viewMode={viewMode} onToggleViewMode={setViewMode} />
          </main>
        </div>
      )}
    </>
  );
}
