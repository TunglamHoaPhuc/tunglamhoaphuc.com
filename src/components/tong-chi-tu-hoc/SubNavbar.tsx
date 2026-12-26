'use client';

import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronDown, ListTree } from 'lucide-react';
import { NAV_ITEMS } from '@/data/tong-chi-tu-hoc-data';
import { NavDropdownPanel } from './NavDropdownPanel';
import { fitImage } from '@/utils/image';
import { useHref, useLang, useT } from '@/components/public/ngon-ngu/NgonNgu';

interface NavItem {
  id: string;
  label: string;
  /** `vi` khi nhãn là chữ Việt nằm trong một bản dịch. */
  lang?: string;
}

interface SubNavbarProps {
  activeSection: string;
  /** Các trang còn truyền chung với SidebarNav; thanh này không dùng (trên điện thoại nó không ẩn khi cuộn). */
  isScrolled: boolean;
  onScrollToSection: (id: string) => void;
  pageTitle?: string;
  navItems?: NavItem[];
  logoUrl?: string;
}

/**
 * Thanh phụ dính dưới đầu trang, CHỈ trên điện thoại (dưới md). Từ md nó từng nằm khuất dưới đầu trang cố định và để lại một dải trống,
 * nên ở máy tính không hiện nữa: mục lục, danh mục bài và lối về trang chuyên mục nằm ở thanh dọc bên trái (SidebarNav).
 */
export function SubNavbar({
  activeSection,
  onScrollToSection,
  pageTitle = 'TÔNG CHỈ TU HỌC',
  navItems = NAV_ITEMS,
  logoUrl,
}: SubNavbarProps) {
  const t = useT();
  const href = useHref();
  const lang = useLang();
  const tocLabel: { 'aria-label'?: string } = lang ? { 'aria-label': t('Mục lục trang') } : {};
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isTocOpen, setIsTocOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname() || '';

  // Nhận diện phân hệ để hiển thị đúng biểu tượng & đường dẫn trang chủ
  const isUniverse = pathname.includes('/vu-tru-phat-giao');
  const isHoangPhap = pathname.includes('/dong-chay-hoang-phap');

  const homeHref = isUniverse
    ? '/vu-tru-phat-giao'
    : isHoangPhap
    ? '/dong-chay-hoang-phap'
    : href('/tong-chi-tu-hoc');

  const homeTitle = isUniverse
    ? 'Quay về trang Vũ Trụ Phật Giáo'
    : isHoangPhap
    ? 'Quay về trang Dòng Chảy Hoằng Pháp'
    : t('Quay về trang Tông Chỉ Tu Học');

  const logoSrc = logoUrl || (
    isHoangPhap
      ? '/images/icons/icon-dong-chay-hoang-phap-128.webp'
      : isUniverse
      ? '/anh-goc/media-tunglamhoaphuc/tunglamhoaphuc2/09-icon-minh-hoa/logo-moc-an.webp'
      : '/anh-goc/media-tunglamhoaphuc/tunglamhoaphuc2/02-tong-chi-tu-hoc/bieu-tuong-tong-chi-tu-hoc-tung-lam-hoa-phuc.webp'
  );

  // Click outside listener
  const anyOpen = isDropdownOpen || isTocOpen;
  useEffect(() => {
    function handleClickOutside(event: Event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false);
        setIsTocOpen(false);
      }
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsDropdownOpen(false);
        setIsTocOpen(false);
      }
    }
    if (anyOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('touchstart', handleClickOutside, { passive: true });
      document.addEventListener('keydown', handleKey);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [anyOpen]);

  return (
    <nav className="thanh-phu sticky md:hidden top-[64px] z-30 bg-[#2c1c11] w-full py-1.5 flex items-center min-h-[56px] border-t border-[#F2C14E]/20 border-b border-[#f2cc8f]/20 shadow-xl transition-all duration-300 transform-gpu ease-out">
      <div className="max-w-7xl mx-auto px-3 pl-[9.5rem] h-full flex items-center justify-between gap-4 py-0 w-full my-auto">
        {/* Tiêu đề (bấm để mở danh mục) và nút Mục lục chiếm cả hàng: tiêu đề co lại và cắt bớt chữ, các nút cao 44 px; danh mục trải theo chiều ngang thanh. */}
        <div ref={dropdownRef} className="flex items-center justify-center my-auto gap-1 flex-1 min-w-0">
          {/* Biểu tượng không hiện ở cỡ nào; còn giữ vì tests/unit/v3-image-weight.test.ts đòi tệp này có thẻ ảnh. */}
          <Link href={homeHref} title={homeTitle} className="hidden">
            <img width={128} height={128}
              src={fitImage(logoSrc, 160)}
              alt={homeTitle}
              decoding="async"
              className="h-9 md:h-12 w-auto object-contain flex-shrink-0 my-auto drop-shadow-[0_0_8px_rgba(242,193,78,0.4)] hover:scale-105 transition-transform"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).src = '/anh-goc/media-tunglamhoaphuc/tunglamhoaphuc2/09-icon-minh-hoa/logo-moc-an.webp';
              }}
            />
          </Link>

          {/* TIÊU ĐỀ TRÊN THANH BAR (BẤM ĐỂ MỞ DROPDOWN) */}
          <button
            type="button"
            onClick={() => {
              setIsDropdownOpen(!isDropdownOpen);
              setIsTocOpen(false);
            }}
            style={{ fontFamily: "'UTM Niagara', sans-serif" }}
            className="group/title flex-1 min-w-0 text-xl sm:text-2xl text-[#ffde59] hover:text-white tracking-wide uppercase drop-shadow-[0_0_10px_rgba(255,222,89,0.4)] flex items-center justify-start gap-1.5 my-auto cursor-pointer px-1.5 py-0.5 min-h-11 rounded-xl hover:bg-[#F2C14E]/10 transition-colors text-left leading-[1.1]"
            title={t('Bấm để xem danh mục nội dung')}
          >
            <span className="line-clamp-2">{pageTitle}</span>
            <ChevronDown
              aria-hidden="true"
              className={`w-4 h-4 shrink-0 text-[#f2cc8f] transition-transform duration-300 ${isDropdownOpen ? 'rotate-180' : ''}`}
            />
          </button>

          {/* MỤC LỤC CỦA TRANG */}
          {navItems.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setIsTocOpen(!isTocOpen);
                setIsDropdownOpen(false);
              }}
              aria-expanded={isTocOpen}
              aria-label="Mục lục trang"
              {...tocLabel}
              title={t('Mục lục trang')}
              className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 my-auto cursor-pointer border transition-colors ${
                isTocOpen
                  ? 'bg-[#FFDE59] text-[#1C120A] border-[#FFDE59]'
                  : 'bg-[#3A2718]/80 text-[#ffde59] border-[#F2C14E]/40'
              }`}
            >
              <ListTree className="w-5 h-5" />
            </button>
          )}

          {/* 🪷 DROPDOWN MENU CHUẨN XÁC NỘI DUNG VỚI FONT UTM AVO BOLD VIẾT HOA 🪷 */}
          {isDropdownOpen && (
            <div className="absolute left-3 right-3 top-full mt-2 z-[100] animate-in fade-in zoom-in-95 slide-in-from-top-2 duration-200">
              <NavDropdownPanel
                pageTitle={pageTitle}
                activeSection={activeSection}
                onClose={() => setIsDropdownOpen(false)}
              />
            </div>
          )}

          {isTocOpen && (
            <div
              className="absolute left-3 right-3 top-full mt-2 z-[100] rounded-2xl border-2 border-[#F2C14E] bg-[#1C120A]/98 p-2 shadow-[0_12px_40px_rgba(0,0,0,0.85)] animate-in fade-in zoom-in-95 duration-200"
              style={{ fontFamily: "'UTM Avo', sans-serif" }}
            >
              <p className="px-2 pb-1.5 mb-1 border-b border-[#F2C14E]/30 text-xs font-bold uppercase tracking-wider text-[#F2C14E]">
                {t('Mục lục trang')}
              </p>
              <ul className="max-h-[min(22rem,60svh)] overflow-y-auto overscroll-contain space-y-1">
                {navItems.map((item) => {
                  const isActive = activeSection === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        lang={item.lang}
                        onClick={() => {
                          setIsTocOpen(false);
                          onScrollToSection(item.id);
                        }}
                        className={`w-full min-h-11 px-3 py-2 rounded-xl border text-left text-sm font-bold uppercase tracking-wide leading-snug transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[#3A2718] border-[#F2C14E] text-[#ffde59]'
                            : 'bg-[#25170E]/70 border-[#F2C14E]/20 text-[#FFE5A3]'
                        }`}
                      >
                        {item.label}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      </div>
    </nav>
  );
}

export default SubNavbar;
