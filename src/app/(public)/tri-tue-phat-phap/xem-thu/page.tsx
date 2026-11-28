// Xem thử bản nháp của trang Trí Tuệ Phật Pháp. Admin trả địa chỉ `/tri-tue-phat-phap?xem-thu=<mã>`; trang chính KHÔNG đọc searchParams
// (để chạy được bằng bộ nhớ đệm), nên next.config.ts đưa riêng yêu cầu có `xem-thu` sang đường này (rewrite, địa chỉ trên trình duyệt
// không đổi). Ở đây: động, không lưu đệm (header no-store ở next.config.ts), noindex. Mã sai hay hết hạn thì rơi về bản đã xuất bản.
import type { Metadata } from 'next';
import '@/features/tri-tue/tri-tue.css';
import { TriTuePage } from '@/features/tri-tue/TriTuePage';
import { loadTriTuePage } from '@/features/tri-tue/source';
import { readTriTuePreview } from '@/lib/tlhp-site/triTuePreview';
import { pageMetadata } from '@/lib/v3-seo';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata: Metadata = pageMetadata({ title: 'Xem thử · Trí Tuệ Phật Pháp', path: '/tri-tue-phat-phap', noindex: true });

export default async function TriTueXemThu({ searchParams }: { searchParams: Promise<{ ma?: string | string[]; 'xem-thu'?: string | string[] }> }) {
  const query = await searchParams;
  const raw = query.ma ?? query['xem-thu'];
  const token = Array.isArray(raw) ? raw[0] : raw;
  const draft = (await readTriTuePreview(token)) !== null;
  return <TriTuePage page={await loadTriTuePage({ draft })} preview={draft} />;
}
