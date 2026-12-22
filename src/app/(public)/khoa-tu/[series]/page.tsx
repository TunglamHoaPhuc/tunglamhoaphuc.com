// Một dòng sự kiện: các kỳ đang hiện theo năm, mới nhất trước (RV-33).
import type { Metadata } from 'next';
import JsonLd from '@/components/public/JsonLd';
import '@/features/tri-tue/tri-tue.css';
import '@/features/khoa-tu/khoa-tu.css';
import { SeriesPage } from '@/features/khoa-tu/SeriesPages';
import { seriesJsonLd, seriesMetadata } from '@/lib/event-series/seo';
import { loadSeries } from '@/lib/event-series/source';
import { notFoundOrMoved } from '@/lib/v3-redirect';

type Props = { params: Promise<{ series: string }> };

export const revalidate = 60;

// Không tạo trang nào lúc build: để vinext coi tuyến có tham số là "tạo tĩnh theo yêu cầu" (ISR), như các trang chi tiết khác.
export async function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const series = await loadSeries((await params).series);
  return series ? seriesMetadata(series) : {};
}

export default async function KhoaTuSeriesPage({ params }: Props) {
  const { series: slug } = await params;
  const series = await loadSeries(slug);
  if (!series) return notFoundOrMoved(`/khoa-tu/${slug}`);
  return (
    <>
      <JsonLd data={seriesJsonLd(series)} />
      <SeriesPage series={series} />
    </>
  );
}
