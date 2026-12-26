// Một khu vực của Vũ Trụ Phật Giáo, đọc ở máy chủ từ D1 của www. Khu vực bị ẩn, đã xóa hay không có: 404
// (không còn khu vực đóng gói hay khu vực tự dựng từ slug để thay vào). Tượng của khu vực cũng từ D1: chỉ tượng đang hiển thị.
import type { Metadata } from 'next';
import { KeChuyen } from '@/components/ke-chuyen/KeChuyen';
import JsonLd from '@/components/public/JsonLd';
import { TIEN_TRINH_BAO_TANG } from '@/data/tien-trinh-bao-tang';
import { EndBlock } from '@/features/chu-de/EndBlock';
import { dungTienTrinh } from '@/lib/ke-chuyen/tien-trinh';
import { breadcrumbJsonLd } from '@/lib/v3-jsonld';
import { notFoundOrMoved } from '@/lib/v3-redirect';
import { areaMetadataFor } from '@/lib/v3-seo';
import { liveStatueRecords } from '@/lib/v3-statues';
import { liveArea, liveAreas } from '@/lib/v3-live';
import AreaDetailClient from './AreaDetailClient';

// Làm mới tối đa mỗi 30 giây. V3 không có chỗ nào để admin xóa cache, còn bản đọc D1 trong bộ nhớ làm mới mỗi 15 giây
// (D1_RENEW_MS): bài sửa hay gỡ ở /quan-tri của www hiện ở đây sau khoảng 30 giây, chậm nhất khoảng 45 giây.
export const revalidate = 30;

// Không tạo trang nào lúc build: khai báo này chỉ để vinext coi tuyến có tham số là "tạo tĩnh theo yêu cầu" (ISR), nhờ đó
// bộ nhớ đệm của Workers giữ bản trang theo `revalidate` thay vì dựng lại ở mỗi lượt xem.
export async function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  return areaMetadataFor((await params).slug);
}

export default async function UniverseDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const area = await liveArea(slug);
  if (!area) return notFoundOrMoved(`/vu-tru-phat-giao/${slug}`);
  const [areas, statues] = await Promise.all([liveAreas(), liveStatueRecords()]);
  // Chỉ gửi xuống trình duyệt tượng của khu vực này.
  const here = statues.filter((s) => s.areaSlug === area.slug);
  // Tiến trình 8 chặng của Bảo Tàng: null (không vẽ gì) khi dữ liệu chưa đủ.
  const tienTrinh = area.slug === 'bao-tang' ? dungTienTrinh(TIEN_TRINH_BAO_TANG, statues) : null;
  return (
    <>
      <JsonLd data={breadcrumbJsonLd([{ name: 'Vũ Trụ Phật Giáo', path: '/vu-tru-phat-giao' }, { name: area.name, path: `/vu-tru-phat-giao/${area.slug}` }])} />
      <AreaDetailClient
        area={area}
        statues={here.filter((s) => s.categoryType === 'TƯỢNG CHÍNH')}
        artItems={here.filter((s) => s.categoryType !== 'TƯỢNG CHÍNH')}
        areas={areas}
        tienTrinh={tienTrinh ? <KeChuyen id="tien-trinh-8-chang" tieuDe="TIẾN TRÌNH 8 CHẶNG" khung={tienTrinh.khung} nguonAnh={tienTrinh.nguonAnh} kieu="tuong" /> : null}
        after={<EndBlock current="/vu-tru-phat-giao" />}
      />
    </>
  );
}
