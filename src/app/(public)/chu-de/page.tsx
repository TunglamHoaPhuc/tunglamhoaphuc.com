// Các chủ đề đang mở (RV-30.6). Chưa có chủ đề nào đủ mục, hoặc D1 chưa có bảng của tính năng này: 404.
import type { Metadata } from 'next';
import JsonLd from '@/components/public/JsonLd';
import '@/features/tri-tue/tri-tue.css';
import '@/features/tri-tue-sub/tri-tue-sub.css';
import '@/features/chu-de/chu-de.css';
import { TopicsPage } from '@/features/chu-de/pages';
import { ROOT_PATH } from '@/lib/topics/read';
import { rootJsonLd, rootMetadata } from '@/lib/topics/seo';
import { loadOpenTopics } from '@/lib/topics/source';
import { notFoundOrMoved } from '@/lib/v3-redirect';

export const revalidate = 60;

export const metadata: Metadata = rootMetadata();

export default async function ChuDePage() {
  const topics = await loadOpenTopics();
  if (!topics.length) return notFoundOrMoved(ROOT_PATH);
  return (
    <>
      <JsonLd data={rootJsonLd()} />
      <TopicsPage topics={topics} />
    </>
  );
}
