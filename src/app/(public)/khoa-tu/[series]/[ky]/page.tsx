// Một kỳ của một dòng sự kiện: trước, trong và sau khóa tu (RV-33). Chỉ đọc bản đã xuất bản; kỳ nháp, ẩn hay trong thùng rác: 404.
import type { Metadata } from 'next';
import JsonLd from '@/components/public/JsonLd';
import '@/features/tri-tue/tri-tue.css';
import '@/features/tri-tue-sub/tri-tue-sub.css';
import '@/features/tri-tue-sub/series-nav.css';
import '@/features/khoa-tu/khoa-tu.css';
import { HoldingPage } from '@/features/khoa-tu/HoldingPage';
import { todayInVietnam } from '@/features/khoa-tu/today';
import { dateRange } from '@/lib/event-series/document';
import { holdingJsonLd, holdingMetadata } from '@/lib/event-series/seo';
import { loadHolding } from '@/lib/event-series/source';
import { notFoundOrMoved } from '@/lib/v3-redirect';

type Props = { params: Promise<{ series: string; ky: string }> };

export const revalidate = 60;

// Không tạo trang nào lúc build: để vinext coi tuyến có tham số là "tạo tĩnh theo yêu cầu" (ISR), như các trang chi tiết khác.
export async function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { series, ky } = await params;
  const holding = await loadHolding(series, ky);
  return holding ? holdingMetadata(holding, dateRange(holding.doc)) : {};
}

export default async function KhoaTuHoldingPage({ params }: Props) {
  const { series, ky } = await params;
  const holding = await loadHolding(series, ky);
  if (!holding) return notFoundOrMoved(`/khoa-tu/${series}/${ky}`);
  return (
    <>
      <JsonLd data={holdingJsonLd(holding)} />
      <HoldingPage holding={holding} today={todayInVietnam()} />
    </>
  );
}
