// Kho Ảnh Tư Liệu: danh sách các bộ ảnh (RV-26.3).
import type { Metadata } from 'next';
import JsonLd from '@/components/public/JsonLd';
import '@/features/tri-tue/tri-tue.css';
import '@/features/khoa-tu/khoa-tu.css';
import '@/features/kho-anh/kho-anh.css';
import { SetListPage } from '@/features/kho-anh/SetPages';
import { collectionJsonLd, KHO_ANH_PATH, KHO_ANH_TEXT, KHO_ANH_TITLE, loadSets } from '@/lib/kho-anh';
import { loadKhoAnhConfig } from '@/lib/kho-anh-config';
import { breadcrumbJsonLd } from '@/lib/v3-jsonld';
import { pageMetadata } from '@/lib/v3-seo';

// Đếm ảnh phải đọc hết album của chuyên mục (gần 40 nghìn dòng), nên giữ 10 phút thay vì 60 giây.
export const revalidate = 600;

// Tiêu đề và lời dẫn theo cấu hình admin; rỗng thì dùng chữ trong mã (như đầu trang ở SetPages).
async function loadHead() {
  const config = await loadKhoAnhConfig();
  return { config, title: config.title?.trim() || KHO_ANH_TITLE, description: config.text?.trim() || KHO_ANH_TEXT };
}

export async function generateMetadata(): Promise<Metadata> {
  const { config, title, description } = await loadHead();
  return pageMetadata({ title, description, path: KHO_ANH_PATH, image: config.image });
}

export default async function KhoAnhPage() {
  const [sets, { config, title, description }] = await Promise.all([loadSets(), loadHead()]);
  return (
    <>
      <JsonLd data={[breadcrumbJsonLd([{ name: title, path: KHO_ANH_PATH }]), collectionJsonLd(sets, undefined, { title, description })]} />
      <SetListPage sets={sets} config={config} />
    </>
  );
}
