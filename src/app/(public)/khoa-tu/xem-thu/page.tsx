// Xem thử bản nháp của một kỳ bằng mã có hạn admin ký: /khoa-tu/xem-thu?ma=<mã> (RV-33). Động, không lưu đệm (header no-store ở
// next.config.ts), noindex. Mã sai, hết hạn hay đã đổi: chỉ một lời báo, không một chữ nào của bản nháp.
import type { Metadata } from 'next';
import '@/features/tri-tue/tri-tue.css';
import '@/features/tri-tue-sub/tri-tue-sub.css';
import '@/features/tri-tue-sub/series-nav.css';
import '@/features/khoa-tu/khoa-tu.css';
import { HoldingPage, PreviewUnavailable } from '@/features/khoa-tu/HoldingPage';
import { todayInVietnam } from '@/features/khoa-tu/today';
import { loadDraft, loadSeries, loadSeriesList } from '@/lib/event-series/source';
import { pageMetadata } from '@/lib/v3-seo';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata: Metadata = pageMetadata({ title: 'Xem thử · Khóa tu', path: '/khoa-tu/xem-thu', noindex: true });

export default async function KhoaTuXemThu({ searchParams }: { searchParams: Promise<{ ma?: string | string[] }> }) {
  const { ma } = await searchParams;
  const holding = await loadDraft(Array.isArray(ma) ? ma[0] : ma);
  if (!holding) return <PreviewUnavailable />;
  const series = (await loadSeries(holding.series.slug)) !== null;
  const root = series || (await loadSeriesList()).length > 0;
  return <HoldingPage holding={holding} today={todayInVietnam()} preview open={{ root, series }} />;
}
