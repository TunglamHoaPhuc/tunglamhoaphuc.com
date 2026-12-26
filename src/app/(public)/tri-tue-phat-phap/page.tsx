// Trang Trí Tuệ Phật Pháp theo các khối của theme Bexon (src/features/tri-tue). Thứ tự, bật tắt và chữ của từng khối do admin
// sửa (cài đặt page.tri-tue.*); chưa có cài đặt thì dùng mặc định trong mã. Đọc ở máy chủ, lưu đệm 60 giây, không đọc searchParams.
import type { Metadata } from 'next';
import '@/features/tri-tue/tri-tue.css';
import { TriTuePage } from '@/features/tri-tue/TriTuePage';
import { loadTriTuePage } from '@/features/tri-tue/source';
import { Hreflang } from '@/lib/ngon-ngu/seo';
import { TRI_TUE_DEFAULTS } from '@/lib/tlhp-site/triTueSettings';
import { pageMetadata } from '@/lib/v3-seo';

export const revalidate = 60;

export const metadata: Metadata = pageMetadata({
  title: TRI_TUE_DEFAULTS.header.title,
  description: TRI_TUE_DEFAULTS.header.text,
  path: '/tri-tue-phat-phap',
});

export default async function TriTuePhatPhapPage() {
  return (
    <>
      <Hreflang path="/tri-tue-phat-phap" />
      <TriTuePage page={await loadTriTuePage()} />
    </>
  );
}
