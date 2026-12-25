// Tệp lịch của một buổi đang hiện trong Lịch tu học (RV-07.3), tạo khi bấm, không lưu vào kho. Khóa lễ thường kỳ cần `?ngay=YYYY-MM-DD`, và chỉ
// nhận ngày mà bảng lịch thật sự có khóa lễ đó. Không chữ nào từ địa chỉ đi vào tiêu đề HTTP: tên tệp lấy từ slug trong D1.
import { entryIcs } from '@/lib/calendar/entry-ics';
import { hotlineOf } from '@/lib/calendar/calendar-entry';
import { getSettings } from '@/lib/tlhp-site/siteData';
import { liveCalendarEntry } from '@/lib/v3-live';
import { contactsFromInfo, infoFromSetting } from '@/lib/v3-menu';

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const entry = await liveCalendarEntry((await params).slug, new URL(request.url).searchParams.get('ngay') ?? '');
  if (!entry) return new Response('Không có buổi lễ này.', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
  const info = (await getSettings())['site.info'];
  const body = entryIcs(entry, { address: infoFromSetting(info)?.address ?? '', hotline: hotlineOf(contactsFromInfo(info)) });
  const name = entry.slug.replace(/[^\w-]/g, '') || 'lich-tu-hoc';
  return new Response(body, {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': `inline; filename="${name}.ics"`, 'Cache-Control': 'no-store' },
  });
}
