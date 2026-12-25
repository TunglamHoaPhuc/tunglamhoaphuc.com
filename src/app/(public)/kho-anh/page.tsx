// Kho Ảnh Tư Liệu: danh sách các bộ ảnh (RV-26.3).
import type { Metadata } from 'next';
import JsonLd from '@/components/public/JsonLd';
import '@/features/tri-tue/tri-tue.css';
import '@/features/khoa-tu/khoa-tu.css';
import '@/features/kho-anh/kho-anh.css';
import { SetListPage } from '@/features/kho-anh/SetPages';
import { KHO_ANH_PATH, KHO_ANH_TEXT, KHO_ANH_TITLE, loadSets } from '@/lib/kho-anh';
import { breadcrumbJsonLd } from '@/lib/v3-jsonld';
import { pageMetadata } from '@/lib/v3-seo';

// Đếm ảnh phải đọc hết album của chuyên mục (gần 40 nghìn dòng), nên giữ 10 phút thay vì 60 giây.
export const revalidate = 600;

export const metadata: Metadata = pageMetadata({ title: KHO_ANH_TITLE, description: KHO_ANH_TEXT, path: KHO_ANH_PATH });

export default async function KhoAnhPage() {
  return (
    <>
      <JsonLd data={breadcrumbJsonLd([{ name: KHO_ANH_TITLE, path: KHO_ANH_PATH }])} />
      <SetListPage sets={await loadSets()} />
    </>
  );
}
