// Các dòng sự kiện có kỳ đang hiện (RV-33). Chưa có kỳ nào, hoặc D1 chưa có bảng của tính năng này: 404.
import type { Metadata } from 'next';
import JsonLd from '@/components/public/JsonLd';
import '@/features/tri-tue/tri-tue.css';
import '@/features/khoa-tu/khoa-tu.css';
import { RootPage } from '@/features/khoa-tu/SeriesPages';
import { ROOT_PATH } from '@/lib/event-series/read';
import { rootMetadata, ROOT_TITLE } from '@/lib/event-series/seo';
import { loadSeriesList } from '@/lib/event-series/source';
import { breadcrumbJsonLd } from '@/lib/v3-jsonld';
import { notFoundOrMoved } from '@/lib/v3-redirect';

export const revalidate = 60;

export const metadata: Metadata = rootMetadata();

export default async function KhoaTuPage() {
  const all = await loadSeriesList();
  if (!all.length) return notFoundOrMoved(ROOT_PATH);
  return (
    <>
      <JsonLd data={breadcrumbJsonLd([{ name: ROOT_TITLE, path: ROOT_PATH }])} />
      <RootPage all={all} />
    </>
  );
}
