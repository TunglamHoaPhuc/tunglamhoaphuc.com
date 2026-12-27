'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { Search, ChevronDown } from 'lucide-react';
import type { StatueRecord } from '@/lib/statue-types';
import { CustomDropdown } from '@/components/common/CustomDropdown';
import { fitImage, getImageUrl } from '@/utils/image';
import { layoutStatues, UNPLACED_ASSEMBLY, type StatueKind } from '@/lib/statue-list';
import { useLang, useT } from '@/components/public/ngon-ngu/NgonNgu';
import { STATUE_ICON_SRC, LOGO_ROUND_SRC, fitProps, swapOnError, CARD_WIDTHS } from '@/features/universe/image-props';

// Chỉ những trường trang danh sách thực sự dùng (lọc, xếp khối, vẽ thẻ). Phần còn lại của bản ghi (lịch sử, thành viên cụm, ...) không đi qua mạng:
// trang chi tiết tự lấy.
export type StatueListItem = Pick<
  StatueRecord,
  | 'id'
  | 'slug'
  | 'name'
  | 'subtitle'
  | 'areaName'
  | 'group'
  | 'clusterName'
  | 'assemblyId'
  | 'assembly'
  | 'assemblyName'
  | 'categoryType'
  | 'imgUrl'
  | 'imgPosition'
  | 'imgRotation'
>;

function toSentenceCase(str?: string): string {
  if (!str) return '';
  if (/[a-z]/.test(str)) return str;
  const lower = str.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function formatAreaTitleCase(str?: string): string {
  if (!str) return '';
  return str
    .toLowerCase()
    .split(' ')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

const HEADER_FALLBACK_IMAGE =
  '/anh-goc/media-tunglamhoaphuc/tunglamhoaphuc2/05-bao-tuong-phat-giao/chu_phat_hai_hoi/duc_phat_duoc_su/phat_duoc_su_luu_ly_quang_vuong_nhu_lai_tuong_chinh.webp';

// Danh sách tượng do máy chủ đọc từ D1 (page.tsx): chỉ có tượng đang hiển thị; chúng hội lấy từ chính các tượng đó.
export default function BaoTuongPhatGiaoClient({
  statues: STATUE_LIST,
  assemblies,
}: {
  statues: StatueListItem[];
  assemblies: Array<{ id: string; name: string }>;
}) {
  const t = useT();
  // Tên tượng, chúng hội và khu vực do admin nhập, chưa có bản dịch: ở bản dịch vẫn là chữ Việt.
  const lang = useLang();
  const vi = lang ? 'vi' : undefined;
  const STATUE_ASSEMBLIES = useMemo(() => [{ id: 'all', name: 'Tất cả chúng hội' }, ...assemblies], [assemblies]);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedAssembly, setSelectedAssembly] = useState('all');
  const [selectedArea, setSelectedArea] = useState('all');
  const [selectedKind, setSelectedKind] = useState<StatueKind>('all');
  const [isExpanded, setIsExpanded] = useState(false);

  // Extract unique areas with title case format
  const areaOptions = useMemo(() => {
    const set = new Set<string>();
    STATUE_LIST.forEach((s) => {
      if (s.areaName) set.add(s.areaName);
    });
    return [
      { id: 'all', name: t('Tất cả') },
      ...Array.from(set).map((a) => ({ id: a, name: formatAreaTitleCase(a), lang: vi })),
    ];
  }, [STATUE_LIST, t, vi]);

  const assemblyOptions = useMemo(() => {
    return [
      { id: 'all', name: t('Tất cả') },
      ...STATUE_ASSEMBLIES.filter((a) => a.id !== 'all').map((a) => ({ id: a.id, name: a.name, lang: vi })),
    ];
  }, [STATUE_ASSEMBLIES, t, vi]);

  // Cùng các mục với KIND_OPTIONS của lib/statue-list.ts (có test), chữ theo ngôn ngữ đang mở.
  const kindOptions: Array<{ id: StatueKind; name: string }> = [
    { id: 'all', name: t('Tất cả') },
    { id: 'main', name: t('Tượng chính') },
    { id: 'art', name: t('Nghệ thuật Phật giáo') },
  ];

  // Mọi tượng khớp bộ lọc có đúng một chỗ trên trang: khối chúng hội (tượng chính), khối Nghệ thuật Phật giáo, hoặc lưới phẳng khi tìm chữ / lọc khu vực.
  const layout = useMemo(
    () => layoutStatues(STATUE_LIST, assemblies, { query: searchQuery, assembly: selectedAssembly, area: selectedArea, kind: selectedKind }),
    [STATUE_LIST, assemblies, searchQuery, selectedAssembly, selectedArea, selectedKind],
  );
  const totalShown = layout.total;

  // Lấy ảnh tôn tượng tiêu biểu cho Header (ưu tiên tôn tượng đầu tiên hoặc Thất Phật Dược Sư)
  // Nền mờ 30% dưới mặt nạ: bậc 640 là đủ (ảnh chỉ trang trí, mờ).
  const headerBgImage = getImageUrl(STATUE_LIST[0]?.imgUrl || HEADER_FALLBACK_IMAGE);

  return (
    <div className="min-h-screen bg-[#2A1D14] text-[#e3d2c1] selection:bg-[#F2C14E] selection:text-black">
      {/* ── 1. HERO BANNER VỚI GRADIENT WATERMARK TÔNG PHONG TRUYỀN THỪA ── */}
      <div className="relative w-full overflow-hidden bg-[#2A1D14] pt-24 pb-8 md:pt-28 md:pb-10">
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
              style={{ objectPosition: STATUE_LIST[0]?.imgPosition || 'center 20%' }}
            />
          </div>
        )}
        {/* Hiệu ứng gradient mờ mềm mại hòa vào nền nâu kéo dài đến bộ lọc */}
        <div className="absolute inset-0 bg-gradient-to-b from-[#2A1D14]/40 via-[#2A1D14]/70 to-[#2A1D14] pointer-events-none" />

        <div className="relative z-10 max-w-[1280px] mx-auto px-4 md:px-10 flex flex-col items-center justify-center text-center">
          <div className="w-10 h-10 rounded-full bg-[#3a2718] border border-[#f2cc8f]/40 flex items-center justify-center text-[#ffde59] mb-2 shadow-md">
            <span className="text-xl">☸</span>
          </div>

          {/* Tiêu đề chính với 2 đường kẻ tim */}
          <div className="flex items-center justify-center w-full my-3 gap-4 md:gap-8">
            <div className="flex-1 h-[1px] bg-gradient-to-r from-transparent via-[#F2C14E]/50 to-[#F2C14E]" />
            <h1
              style={{ fontFamily: "'UTM Niagara', sans-serif" }}
              // Tên dịch có thể dài hơn tên tiếng Việt: ở điện thoại được xuống dòng.
              className={`text-5xl sm:text-6xl md:text-7xl font-normal text-[#ffde59] uppercase tracking-wider drop-shadow-[0_0_18px_rgba(242,193,78,0.7)] ${lang ? 'sm:whitespace-nowrap sm:shrink-0' : 'whitespace-nowrap flex-shrink-0'}`}
            >
              {t('Bảo Tượng Phật Giáo').toUpperCase()}
            </h1>
            <div className="flex-1 h-[1px] bg-gradient-to-l from-transparent via-[#F2C14E]/50 to-[#F2C14E]" />
          </div>

          {/* Subtitle */}
          <p
            style={{ fontFamily: "'UTM Avo', sans-serif" }}
            className="text-sm md:text-base text-[#e3d2c1] tracking-wide font-normal max-w-2xl mx-auto px-4 leading-relaxed text-balance text-center"
          >
            {/* Bản tiếng Việt có dấu cách không ngắt để giữ các từ ghép trên một dòng. */}
            {lang ? t('Hệ thống tượng pháp dát vàng, sơn son thếp vàng tôn thờ tại Tùng Lâm Hòa Phúc.') : <>Hệ thống tượng&nbsp;pháp dát&nbsp;vàng, sơn&nbsp;son thếp&nbsp;vàng tôn&nbsp;thờ tại Tùng&nbsp;Lâm&nbsp;Hòa&nbsp;Phúc.</>}
          </p>
        </div>
      </div>

      {/* ── 2. THANH BỘ LỌC TỐI GIẢN & TINH TẾ (BỎ ĐƯỜNG KẺ DƯỚI, DROPDOWN GRADIENT & HOVER NÂU VÀNG) ── */}
      <main className="max-w-[1280px] mx-auto px-4 md:px-10 py-6">
        <div className="relative flex flex-wrap items-center justify-between gap-3 mb-10 pb-2">
          
          <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[280px]">
            {/* Nhãn LỰA CHỌN nhẹ nhàng thanh lịch */}
            <span
              className="text-xs sm:text-[11px] font-bold uppercase tracking-widest text-[#F2C14E]/80 shrink-0 select-none mr-0.5 w-full sm:w-auto min-h-8 flex items-center"
              style={{ fontFamily: "'UTM Avo', sans-serif" }}
            >
              {t('LỰA CHỌN:')}
            </span>

            {/* Search Box Tinh Gọn */}
            <div className="relative flex-1 min-w-[170px] max-w-full sm:max-w-xs basis-full sm:basis-auto group">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#F2C14E]/60 group-hover:text-[#F2C14E] transition-colors" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label={t('Tìm tên bảo tượng')} placeholder={`${t('Tìm tên bảo tượng')}...`}
                className="w-full pl-9 pr-3 py-2.5 sm:py-1.5 bg-gradient-to-b from-[#3A2718]/90 via-[#2A1D14]/90 to-[#1C130D]/90 border border-[#F2C14E]/35 rounded-xl text-base sm:text-xs text-[#FFE5A3] placeholder-[#c9b896]/50 focus:outline-none focus:border-[#F2C14E] hover:border-[#F2C14E]/70 transition-all shadow-inner"
                style={{ fontFamily: "'UTM Avo', sans-serif" }}
              />
            </div>

            {/* Vạch phân định nhẹ mờ */}
            <div className="h-4 w-px bg-[#F2C14E]/25 hidden sm:block" />

            {/* Dropdown 1: Chúng Hội (Custom Gradient & Warm Hover) */}
            <CustomDropdown
              labelPrefix={t('Hội chúng')}
              value={selectedAssembly}
              options={assemblyOptions}
              onChange={setSelectedAssembly}
              placeholder={t('Tất cả')}
              className="min-w-[140px] flex-1 sm:flex-none"
            />

            {/* Vạch phân định nhẹ mờ */}
            <div className="h-4 w-px bg-[#F2C14E]/25 hidden sm:block" />

            {/* Dropdown 2: Khu Vực Tôn Thờ (Custom Gradient & Warm Hover) */}
            <CustomDropdown
              labelPrefix={t('Khu vực')}
              value={selectedArea}
              options={areaOptions}
              onChange={setSelectedArea}
              placeholder={t('Tất cả')}
              className="min-w-[140px] flex-1 sm:flex-none"
            />

            {/* Vạch phân định nhẹ mờ */}
            <div className="h-4 w-px bg-[#F2C14E]/25 hidden sm:block" />

            {/* Dropdown 3: Loại (tượng chính / Nghệ thuật Phật giáo) */}
            <CustomDropdown
              labelPrefix={t('Loại')}
              value={selectedKind}
              options={kindOptions}
              onChange={(v) => setSelectedKind(v as StatueKind)}
              placeholder={t('Tất cả')}
              className="basis-full sm:basis-auto sm:flex-none"
            />
          </div>

          {/* Count Badge Tinh Gọn */}
          <div className="absolute right-0 top-0 sm:static text-xs text-[#F2C14E] font-bold shrink-0 px-3 py-1 sm:py-1.5 bg-gradient-to-b from-[#3A2718]/90 via-[#2A1D14]/90 to-[#1C130D]/90 rounded-xl border border-[#F2C14E]/35 shadow-sm" style={{ fontFamily: "'UTM Avo', sans-serif" }}>
            {t('{n} Bảo tượng', { n: totalShown })}
          </div>
        </div>

        {/* ── 3. KHUNG DANH MỤC BẢO TƯỢNG (PHÂN LOẠI THEO CHÚNG HỘI) ── */}
        <div className="relative mb-12">
          <div
            className={`relative transition-all duration-500 overflow-hidden ${
              !isExpanded && totalShown > 8 ? 'max-h-[860px] sm:max-h-[950px] md:max-h-[1050px]' : 'pb-8'
            }`}
          >
            {/* Nếu đang tìm kiếm cụ thể hoặc lọc theo 1 Khu vực -> Hiển thị dạng lưới trực tiếp (cả tượng chính lẫn Nghệ thuật Phật giáo) */}
            {layout.flat ? (
              <div className="space-y-6">
                <div className="flex items-center justify-between">
                  <h2
                    className="text-xl sm:text-2xl md:text-3xl font-normal uppercase tracking-wide sm:tracking-widest text-[#F2C14E]"
                    style={{ fontFamily: "'UTM ClassizismAntiqua', 'UTM Classic Antiqua', serif" }}
                  >
                    {selectedAssembly !== 'all' ? (STATUE_ASSEMBLIES.find(a => a.id === selectedAssembly)?.name || t('KẾT QUẢ TÌM KIẾM')) : (selectedArea !== 'all' ? `${t('KHU VỰC:')} ${formatAreaTitleCase(selectedArea)}` : t('KẾT QUẢ TÌM KIẾM'))}
                  </h2>
                  <span className="shrink-0 whitespace-nowrap text-xs text-[#FFE5A3]/70 font-bold" style={{ fontFamily: "'UTM Avo', sans-serif" }}>
                    {t('{n} Tôn tượng', { n: totalShown })}
                  </span>
                </div>
                <div className="h-px w-full bg-gradient-to-r from-[#F2C14E] via-[#F2C14E]/40 to-transparent" />
                <StatueGrid statues={layout.flat} eager={FIRST_ROW_EAGER} />
              </div>
            ) : (
              /* Hiển thị theo từng Chúng Hội (tượng chính), rồi khối Nghệ thuật Phật giáo */
              <div className="space-y-16">
                {layout.groups.map((group, index) => (
                  <StatueSection key={group.id} title={group.id === UNPLACED_ASSEMBLY.id ? t('Chưa xếp chúng hội') : group.name} titleLang={group.id === UNPLACED_ASSEMBLY.id ? undefined : vi} count={group.statues.length} statues={group.statues} eager={index === 0 ? FIRST_ROW_EAGER : 0} />
                ))}
                {layout.art.length > 0 && (
                  <StatueSection
                    title={t('Nghệ thuật Phật giáo')}
                    note={t('Các tác phẩm nghệ thuật Phật giáo thể hiện những vị trong hệ thống bảo tượng, tôn thờ tại Tùng Lâm Hòa Phúc.')}
                    count={layout.art.length}
                    statues={layout.art}
                    eager={layout.groups.length === 0 ? FIRST_ROW_EAGER : 0}
                  />
                )}
              </div>
            )}

            {totalShown === 0 && (
              <div className="text-center py-20 text-[#c9b896]/70" style={{ fontFamily: "'UTM Avo', sans-serif" }}>
                {t('Không tìm thấy bảo tượng nào phù hợp với bộ lọc hiện tại.')}
              </div>
            )}

            {/* Gradient Mask Overlay when Collapsed */}
            {!isExpanded && totalShown > 8 && (
              <div className="absolute bottom-0 inset-x-0 h-48 md:h-64 bg-gradient-to-t from-[#2A1D14] via-[#2A1D14]/85 to-transparent pointer-events-none z-10" />
            )}
          </div>

          {/* Nút Xem Tất Cả */}
          {!isExpanded && totalShown > 8 && (
            <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-20 w-full flex justify-center px-4">
              <button
                type="button"
                onClick={() => setIsExpanded(true)}
                className="px-8 py-3 md:px-10 md:py-3.5 bg-[#6B4B2A] hover:bg-[#8B6439] border border-[#F2C14E] text-[#F2C14E] hover:text-[#FFE5A3] font-bold text-sm md:text-base rounded-xl transition-all duration-300 shadow-[0_10px_25px_rgba(0,0,0,0.7)] flex items-center gap-2 cursor-pointer uppercase tracking-wider"
                style={{ fontFamily: "'UTM Avo', sans-serif" }}
              >
                <span>{t('XEM TẤT CẢ {n} BẢO TƯỢNG PHẬT GIÁO', { n: totalShown })}</span>
                <ChevronDown className="w-5 h-5" />
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

// ── Khối có tiêu đề (một chúng hội, hoặc Nghệ thuật Phật giáo) và lưới thẻ ──
function StatueSection({ title, titleLang, note, count, statues, eager }: { title: string; titleLang?: string; note?: string; count: number; statues: StatueListItem[]; eager: number }) {
  const t = useT();
  return (
    <div className="space-y-6">
      {/* Assembly Header (UTM Classic Antiqua đồng bộ Bản đồ danh tăng) */}
      <div className="pb-2 border-b border-[#F2C14E]/40">
        <div className="flex items-center justify-between">
          <h2
            lang={titleLang}
            className="text-xl sm:text-2xl md:text-3xl font-normal uppercase tracking-wide sm:tracking-widest text-[#F2C14E]"
            style={{ fontFamily: "'UTM ClassizismAntiqua', 'UTM Classic Antiqua', serif" }}
          >
            {title}
          </h2>
          <span className="shrink-0 whitespace-nowrap text-xs text-[#FFE5A3] font-bold px-3 py-1 rounded-full bg-[#1C130D] border border-[#F2C14E]/40 shadow-sm" style={{ fontFamily: "'UTM Avo', sans-serif" }}>
            {t('{n} Tôn tượng', { n: count })}
          </span>
        </div>
        {note && (
          <p className="mt-2 text-xs sm:text-sm text-[#e3d2c1]/80" style={{ fontFamily: "'UTM Avo', sans-serif" }}>
            {note}
          </p>
        )}
      </div>
      <StatueGrid statues={statues} eager={eager} />
    </div>
  );
}

// Chỉ khối đầu tiên của trang có thẻ tải ngay (2 thẻ đầu, nằm trên nếp gấp); mọi thẻ còn lại tải khi cuộn tới.
const FIRST_ROW_EAGER = 2;
// Thẻ cao 330 px, rộng khoảng 378 px ở 1 cột (điện thoại) và khoảng 290 px ở lưới 4 cột: bậc 360/640/960 theo DPR.
const CARD_SIZES = '(min-width: 1280px) 290px, (min-width: 1024px) 31vw, (min-width: 640px) 46vw, calc(100vw - 32px)';

function StatueGrid({ statues, eager }: { statues: StatueListItem[]; eager: number }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
      {statues.map((st, index) => (
        <StatueItemCard key={st.id} statue={st} priority={index < eager} />
      ))}
    </div>
  );
}

// ── Item Card Component Đồng Bộ Tam Bảo Chuẩn Tỷ Lệ & Hover ──
function StatueItemCard({ statue, priority = false }: { statue: StatueListItem; priority?: boolean }) {
  const t = useT();
  const vi = useLang() ? 'vi' : undefined;
  const displayArea = statue.areaName ? formatAreaTitleCase(statue.areaName) : 'Tùng Lâm Hòa Phúc';

  return (
    <Link
      prefetch={false}
      href={`/bao-tuong/${statue.slug}`}
      className="group relative w-full overflow-hidden rounded-2xl border border-[#F2C14E]/30 bg-[#25170E] hover:border-[#F2C14E] transition-all duration-300 shadow-xl h-[380px] sm:h-[415px] cursor-pointer flex flex-col justify-between block transform-gpu will-change-transform"
    >
      {/* 1. KHUNG ẢNH THUMBNAIL (Focus [center 28%] rõ mặt tượng) */}
      <div className="relative w-full h-[298px] sm:h-[330px] overflow-hidden bg-[#1A120B] shrink-0">
        <img width={640} height={480}
          {...fitProps(statue.imgUrl, { width: 960, widths: CARD_WIDTHS, sizes: CARD_SIZES })}
          lang={vi}
          alt={statue.name}
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : undefined}
          decoding="async"
          className="w-full h-full object-cover object-[center_28%] group-hover:scale-105 transition-transform duration-700 transform-gpu"
          style={{
            transform: statue.imgRotation
              ? `rotate(${statue.imgRotation}deg) scale(${statue.imgRotation % 180 !== 0 ? 1.35 : 1})`
              : undefined,
            transformOrigin: 'center center',
          }}
          onError={swapOnError('/images/hero/toan-canh-chua-1280.webp')}
        />
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background: 'linear-gradient(to top, rgba(37,23,14,0.95) 0%, transparent 60%)',
          }}
        />
      </div>

      {/* 2. CỤM CHÚ THÍCH KÈM BADGE NỔI HOVER */}
      <div className="absolute inset-x-0 bottom-0 z-20 transition-transform duration-500 ease-out translate-y-[28px] group-hover:translate-y-0 transform-gpu">
        {/* ĐƯỜNG KẺ GRADIENT VÀNG 1PX */}
        <div className="relative w-full h-[1px] bg-gradient-to-r from-transparent via-[#F2C14E] to-transparent z-30 opacity-90 shadow-[0_0_8px_rgba(242,193,78,0.5)]" />

        {/* KHUNG CHÚ THÍCH */}
        <div className="relative w-full bg-gradient-to-b from-[#25170E] to-[#1C130D] px-3 pt-5 pb-3.5 text-center flex flex-col items-center justify-start">
          {/* LOGO BADGE CĂN GIỮA */}
          <div className="absolute top-[-24px] left-1/2 -translate-x-1/2 z-40 w-11 h-11 sm:w-12 sm:h-12 rounded-full border-2 border-[#F2C14E] bg-[#25170E] flex items-center justify-center p-1 shadow-[0_0_18px_rgba(242,193,78,0.75)] overflow-hidden">
            <img width={128} height={128}
              src={STATUE_ICON_SRC}
              alt={t('Logo Bảo tượng')}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-contain filter drop-shadow-[0_0_6px_rgba(242,193,78,0.95)] scale-145 sm:scale-150 transform-gpu"
              onError={swapOnError(LOGO_ROUND_SRC)}
            />
          </div>

          {/* TIÊU ĐỀ & KHU VỰC */}
          <div lang={vi} className="w-full flex flex-col items-center mt-1.5 shrink-0 px-1">
            <h3
              className="text-[#F2C14E] text-base sm:text-lg font-normal tracking-wide uppercase group-hover:text-white transition-colors mb-0.5 line-clamp-2 text-center"
              style={{ fontFamily: "'UTM Niagara', serif" }}
            >
              {/* NFC: tên lưu dạng tổ hợp dấu rời thì UTM Niagara thiếu chữ ậ, ệ và trình duyệt chèn phông khác. */}
              {statue.name.normalize('NFC')}
            </h3>

            <p
              className="text-[#FFE5A3]/90 text-[13px] sm:text-xs font-bold line-clamp-1"
              style={{ fontFamily: "'UTM Avo', sans-serif" }}
            >
              {statue.subtitle ? toSentenceCase(statue.subtitle) : displayArea}
            </p>
          </div>

          {/* NÚT KHÁM PHÁ ON HOVER */}
          <div className="w-full mt-2.5 opacity-0 group-hover:opacity-100 transition-opacity duration-500 flex justify-center shrink-0">
            <span
              className="inline-flex items-center justify-center gap-1.5 px-5 py-1 rounded-full bg-gradient-to-r from-[#D4A017] to-[#F2C14E] text-[#1C130D] font-bold text-xs uppercase shadow-md hover:brightness-110 transition-all cursor-pointer"
              style={{ fontFamily: "'UTM Avo', sans-serif" }}
            >
              <span>{t('XEM CHI TIẾT')}</span>
              <span>➔</span>
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
}
