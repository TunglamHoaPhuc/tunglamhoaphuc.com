// Một bộ ảnh của Kho Ảnh Tư Liệu: xem Kể chuyện hoặc Lưới, nhảy theo năm (RV-26.3).
import type { Metadata } from 'next';
import JsonLd from '@/components/public/JsonLd';
import '@/features/tri-tue/tri-tue.css';
import '@/features/tri-tue-sub/tri-tue-sub.css';
import '@/features/khoa-tu/khoa-tu.css';
import '@/features/kho-anh/kho-anh.css';
import { SetPage, setText } from '@/features/kho-anh/SetPages';
import { KHO_ANH_PATH, KHO_ANH_TITLE, loadSets } from '@/lib/kho-anh';
import { breadcrumbJsonLd } from '@/lib/v3-jsonld';
import { notFoundOrMoved } from '@/lib/v3-redirect';
import { pageMetadata } from '@/lib/v3-seo';

type Props = { params: Promise<{ bo: string }> };

export const revalidate = 600;

// Không tạo trang nào lúc build: vinext dựng tĩnh theo yêu cầu (ISR), như /khoa-tu/[series].
export async function generateStaticParams() {
  return [];
}

const find = async (slug: string) => (await loadSets()).find((set) => set.slug === slug);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const set = await find((await params).bo);
  return set ? pageMetadata({ title: `${set.title} – ${KHO_ANH_TITLE}`, description: setText(set), path: set.path, image: set.cover }) : {};
}

export default async function KhoAnhSetPage({ params }: Props) {
  const { bo } = await params;
  const set = await find(bo);
  if (!set) return notFoundOrMoved(`${KHO_ANH_PATH}/${bo}`);
  return (
    <>
      <JsonLd data={breadcrumbJsonLd([{ name: KHO_ANH_TITLE, path: KHO_ANH_PATH }, { name: set.title, path: set.path }])} />
      <SetPage set={set} />
    </>
  );
}
