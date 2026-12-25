// Một thời khóa (sự kiện hoặc khóa lễ định kỳ) của Lịch tu học, đọc ở máy chủ từ D1 của www. Sự kiện nháp, trong
// thùng rác hay không có: 404. Trước đây slug lạ vẫn ra một trang dựng từ chữ của slug, và còn có cả các sự kiện
// tháng 8 đóng gói sẵn; nay không còn.
import type { Metadata } from 'next';
import JsonLd from '@/components/public/JsonLd';
import { HoldingNote } from '@/features/khoa-tu/HoldingNote';
import { entryEnded } from '@/lib/calendar/calendar-entry';
import { openCourses } from '@/lib/dang-ky/store';
import { allArticles } from '@/lib/dong-chay';
import { holdingOfItem } from '@/lib/event-series/source';
import { relatedForEvent } from '@/lib/schedule-detail';
import { eventJsonLdFor } from '@/lib/v3-jsonld';
import { siteDb } from '@/lib/v3-db';
import { liveCalendarEntry, liveScheduleDetail } from '@/lib/v3-live';
import { notFoundOrMoved } from '@/lib/v3-redirect';
import { scheduleMetadataFor } from '@/lib/v3-seo';
import ScheduleDetailClient from './ScheduleDetailClient';

// Mỗi phút một lần (tương đương các lời gọi có ?t= ở các trang khác): sửa ở /quan-tri của www hiện ở đây sau khoảng một phút.
export const revalidate = 60;

// Không tạo trang nào lúc build: khai báo này chỉ để vinext coi tuyến có tham số là "tạo tĩnh theo yêu cầu" (ISR), nhờ đó
// bộ nhớ đệm của Workers giữ bản trang theo `revalidate` thay vì dựng lại ở mỗi lượt xem (TTFB trang chi tiết ~1 s → ~0,3 s).
export async function generateStaticParams() {
  return [];
}

// Tiêu đề, mô tả, canonical và ảnh của từng sự kiện hay khóa lễ (trước đây mọi trang lịch mang tiêu đề chung của site).
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  return scheduleMetadataFor((await params).slug);
}

export default async function ScheduleDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const event = await liveScheduleDetail(slug);
  if (!event) return notFoundOrMoved(`/lich-tu-hoc/${slug}`);
  const holding = holdingOfItem('event', event.id);
  const calendarEntry = await liveCalendarEntry(event.id);
  const canRegister = (await openCourses(await siteDb())).some((course) => course.id === String(event.id));
  return (
    <>
      <JsonLd data={await eventJsonLdFor(slug)} />
      <ScheduleDetailClient eventInfo={event} smartRelatedArticles={relatedForEvent(event, await allArticles())} extra={<HoldingNote holding={await holding} />} calendarEntry={calendarEntry} calendarEnded={calendarEntry !== null && entryEnded(calendarEntry)} canRegister={canRegister} />
    </>
  );
}
