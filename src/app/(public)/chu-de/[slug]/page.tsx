// Một chủ đề và lộ trình đọc của nó (RV-30.6). Chưa đủ 3 mục đang hiện, còn nháp, đã xóa hay không có: 404. Đã gộp: chuyển tới chủ đề nhận.
import type { Metadata } from 'next';
import { permanentRedirect } from 'next/navigation';
import JsonLd from '@/components/public/JsonLd';
import '@/features/tri-tue/tri-tue.css';
import '@/features/tri-tue-sub/tri-tue-sub.css';
import '@/features/chu-de/chu-de.css';
import { TopicPage } from '@/features/chu-de/pages';
import { ROOT_PATH } from '@/lib/topics/read';
import { topicJsonLd, topicMetadata } from '@/lib/topics/seo';
import { loadTopic, movedTopic } from '@/lib/topics/source';
import { notFoundOrMoved } from '@/lib/v3-redirect';

export const revalidate = 60;

// Không tạo trang nào lúc build: khai báo này chỉ để vinext coi tuyến có tham số là "tạo tĩnh theo yêu cầu" (ISR).
export async function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const topic = await loadTopic((await params).slug);
  return topic ? topicMetadata(topic) : {};
}

export default async function ChuDeDetailPage({ params }: Props) {
  const { slug } = await params;
  const topic = await loadTopic(slug);
  if (!topic) {
    const moved = await movedTopic(slug);
    if (moved) permanentRedirect(moved);
    return notFoundOrMoved(`${ROOT_PATH}/${slug}`);
  }
  return (
    <>
      <JsonLd data={topicJsonLd(topic)} />
      <TopicPage topic={topic} />
    </>
  );
}
