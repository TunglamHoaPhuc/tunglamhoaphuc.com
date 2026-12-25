'use client';

// CK-01.1: nút "Đăng ký" của popup lịch trang chủ và trang chi tiết buổi tu. Nơi đặt nó chỉ dựng nút khi admin đang mở đăng ký cho buổi đó;
// ở đây thêm điều kiện buổi chưa kết thúc, theo đồng hồ của người xem (trang nằm trong bộ nhớ đệm). Máy chủ kiểm lại cả hai khi nhận biểu mẫu.
import { useSyncExternalStore } from 'react';
import Link from 'next/link';
import { PenLine } from 'lucide-react';
import { entryEnded, type CalendarEntry } from '@/lib/calendar/calendar-entry';
import { useLang } from '@/components/public/ngon-ngu/NgonNgu';
import { registerPath } from '@/lib/dang-ky/rules';

const everyMinute = (check: () => void) => {
  const timer = setInterval(check, 60_000);
  return () => clearInterval(timer);
};

export function RegisterLink({ entry, className, ended = false }: { entry: CalendarEntry; className: string; /** Câu trả lời lúc máy chủ dựng trang. */ ended?: boolean }) {
  const over = useSyncExternalStore(everyMinute, () => entryEnded(entry), () => ended);
  // Biểu mẫu đăng ký chỉ có tiếng Việt.
  const lang = useLang();
  if (over || lang) return null;
  return (
    <Link href={registerPath(entry.slug)} prefetch={false} className={className}>
      <PenLine aria-hidden="true" className="w-4 h-4 shrink-0" />
      <span>Đăng ký</span>
    </Link>
  );
}
