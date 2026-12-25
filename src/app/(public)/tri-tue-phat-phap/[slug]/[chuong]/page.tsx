// RV-24.2: một chương của một sách, địa chỉ /tri-tue-phat-phap/<sách>/<chương>. Chương mở đầu là chính địa chỉ của sách ([slug]/page.tsx).
// Sách hay chương không có: xem bảng chuyển hướng rồi mới trả 404. Thư mục "bo" và "xem-thu" là tuyến tĩnh nên được xét trước tuyến này.
import type { Metadata } from 'next';
import { readerMetadata, readerPage } from '@/features/sach/ReaderPage';
import { notFoundOrMoved } from '@/lib/v3-redirect';
import "@/features/sach/book-reader.css"; // ở đây chứ không ở ReaderPage: CSS của tệp nạp động không được gắn vào trang

// Cùng nhịp làm mới với trang bài ([slug]/page.tsx).
export const revalidate = 30;
export async function generateStaticParams() {
  return [];
}

type Params = { params: Promise<{ slug: string; chuong: string }> };
const read = async ({ params }: Params) => {
  const { slug, chuong } = await params;
  return [decodeURIComponent(slug), decodeURIComponent(chuong)] as const;
};

export async function generateMetadata(props: Params): Promise<Metadata> {
  return (await readerMetadata(...(await read(props)))) ?? {};
}

export default async function BookChapterPage(props: Params) {
  const [slug, chuong] = await read(props);
  return (await readerPage(slug, chuong)) ?? notFoundOrMoved(`/tri-tue-phat-phap/${slug}/${chuong}`);
}
