// Trang Giới thiệu: các chủ đề đang hiển thị ở D1 của www (chủ đề nháp, trong thùng rác thì không có thẻ; chủ đề mới
// tạo ở admin có thẻ và địa chỉ ngay). Không còn danh sách sáu chủ đề đóng gói.
import { GioiThieuOverview } from '@/components/gioi-thieu/GioiThieuOverview';
import { liveAbout } from '@/lib/v3-live';
import type { Metadata } from 'next';
import { Hreflang } from '@/lib/ngon-ngu/seo';
import { pageMetadata } from '@/lib/v3-seo';

export const revalidate = 60;

export const metadata: Metadata = pageMetadata({
  title: "Giới thiệu",
  description: "Chốn già lam thanh tịnh – Nơi hội tụ truyền thống truyền thừa, tâm nguyện độ sanh và tinh hoa văn hóa Phật giáo Việt Nam.",
  path: '/gioi-thieu',
});

export default async function GioiThieuOverviewPage() {
  return (
    <>
      <Hreflang path="/gioi-thieu" />
      <GioiThieuOverview list={await liveAbout()} />
    </>
  );
}
