'use client';

// RV-07.4: nút "Thêm vào lịch" của popup lịch trang chủ và trang chi tiết lịch tu học. Chạm một: mở hai lựa chọn ngay dưới nút; chạm hai: lưu.
// Không tự mở cửa sổ, không xin quyền thông báo: lời nhắc nằm trong tệp lịch.
import { useId, useState, useSyncExternalStore } from 'react';
import { CalendarPlus, ChevronDown } from 'lucide-react';
import { useT } from '@/components/public/ngon-ngu/NgonNgu';
import { useSiteChrome } from '@/components/public/SiteChrome';
import { entryEnded, googleCalendarUrl, hotlineOf, icsPath, type CalendarEntry } from '@/lib/calendar/calendar-entry';

const OPTION =
  "min-h-11 px-3 py-2 rounded-xl bg-[#2C180E] hover:bg-[#F2C14E] border border-[#F2C14E]/50 hover:border-[#FFDE59] text-[#FFE5A3] hover:text-[#1A120B] text-sm leading-tight text-center flex items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFDE59]";

const everyMinute = (check: () => void) => {
  const timer = setInterval(check, 60_000);
  return () => clearInterval(timer);
};

/** `className` là kiểu nút của nơi đặt nó, phông chữ theo khối chứa; các lựa chọn chiếm trọn một hàng ngay sau nút (w-0 min-w-full: rộng theo khối chứa mà không đẩy khối chứa rộng ra).
 * Buổi lễ đã kết thúc thì không có nút. `ended` là câu trả lời lúc máy chủ dựng trang: trang nằm trong bộ nhớ đệm nên lúc hydrat dùng lại đúng
 * câu đó, rồi mới theo đồng hồ của người xem. */
export function AddToCalendar({ entry, className, ended = false }: { entry: CalendarEntry; className: string; ended?: boolean }) {
  const t = useT();
  const { info, contacts } = useSiteChrome();
  const [open, setOpen] = useState(false);
  const panel = useId();
  const over = useSyncExternalStore(everyMinute, () => entryEnded(entry), () => ended);
  if (over) return null;

  return (
    <>
      <button type="button" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(!open)} className={className}>
        <CalendarPlus aria-hidden="true" className="w-4 h-4 shrink-0" />
        <span>{t("Thêm vào lịch")}</span>
        <ChevronDown aria-hidden="true" className={`w-4 h-4 shrink-0 transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} />
      </button>
      <div id={panel} hidden={!open} className={open ? 'w-0 min-w-full grid grid-cols-2 gap-2' : undefined}>
        {/* Thẻ <a> thường, không có `download`: iPhone mở thẳng khung thêm sự kiện thay vì cất tệp vào Files. */}
        <a href={icsPath(entry)} className={OPTION}>{t("Tệp lịch (iPhone, Outlook)")}</a>
        <a href={googleCalendarUrl(entry, { address: info?.address ?? '', hotline: hotlineOf(contacts) })} target="_blank" rel="noopener noreferrer" className={OPTION}>Google Calendar</a>
      </div>
    </>
  );
}
