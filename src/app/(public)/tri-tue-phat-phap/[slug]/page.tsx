// Một bài Trí Tuệ Phật Pháp, đọc ở máy chủ từ D1 của www. Bài nháp, hẹn giờ chưa tới, trong thùng rác, của chuyên
// mục khác hay không có: 404 (không còn rơi về bài đóng gói thứ 6). D1 được hỏi trước; chỉ khi D1 không có bài mới
// xét sách có trình đọc: sách nhập ở màn "Sách" của admin, rồi năm ấn phẩm đóng gói (src/lib/books/source.ts). Địa chỉ này
// mở chương đầu; mỗi chương khác có địa chỉ riêng ([chuong]/page.tsx).
import type { Metadata } from 'next';
import { permanentRedirect } from 'next/navigation';
import JsonLd from '@/components/public/JsonLd';
import { subCategoryMetadata } from '@/features/tri-tue-sub/meta';
import { EndBlock } from '@/features/chu-de/EndBlock';
import { HoldingNote } from '@/features/khoa-tu/HoldingNote';
import { SeriesNav } from '@/features/tri-tue-sub/SeriesNav';
import { findSubCategory } from '@/features/tri-tue-sub/query';
import { seriesOfPost, subRepo } from '@/features/tri-tue-sub/source';
import { holdingOfItem } from '@/lib/event-series/source';
import { endOfItem } from '@/lib/topics/source';
import { legacyIdTarget } from '@/lib/v3-canonical';
import { postJsonLdFor } from '@/lib/v3-jsonld';
import { livePost, livePosts } from '@/lib/v3-live';
import { Hreflang } from '@/lib/ngon-ngu/seo';
import { notFoundOrMoved } from '@/lib/v3-redirect';
import { postMetadataFor } from '@/lib/v3-seo';
import { relatedWisdom, TRI_TUE_SECTION } from '@/lib/wisdom';
import TriTueDetailClient from './TriTueDetailClient';
import "@/features/sach/book-reader.css"; // ở đây chứ không ở ReaderPage: CSS của tệp nạp động không được gắn vào trang

// Làm mới tối đa mỗi 30 giây. V3 không có chỗ nào để admin xóa cache, còn bản đọc D1 trong bộ nhớ làm mới mỗi 15 giây
// (D1_RENEW_MS): bài sửa hay gỡ ở /quan-tri của www hiện ở đây sau khoảng 30 giây, chậm nhất khoảng 45 giây.
export const revalidate = 30;

// Không tạo trang nào lúc build: khai báo này chỉ để vinext coi tuyến có tham số là "tạo tĩnh theo yêu cầu" (ISR), nhờ đó
// bộ nhớ đệm của Workers giữ bản trang theo `revalidate` thay vì dựng lại ở mỗi lượt xem (TTFB trang chi tiết ~1 s → ~0,3 s).
export async function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const slug = decodeURIComponent((await params).slug);
  // Thứ tự giải tuyến: chuyên mục thắng slug bài trùng tên.
  const category = await findSubCategory(await subRepo(), slug);
  if (category) return subCategoryMetadata(category);
  const fromPost = await postMetadataFor(slug, TRI_TUE_SECTION);
  if (fromPost.title) return fromPost;
  const { readerMetadata } = await import('@/features/sach/ReaderPage');
  return (await readerMetadata(slug)) ?? {};
}

export default async function WisdomDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug: rawSlug } = await params;
  const slug = decodeURIComponent(rawSlug);
  const repo = await subRepo();
  const category = await findSubCategory(repo, slug);
  if (category) {
    // Nạp động: CSS của trang con (tri-tue.css, tri-tue-sub.css, ~33 KB) chỉ theo trang con, không theo mọi trang bài.
    const { SubCategoryPage } = await import('@/features/tri-tue-sub/pages');
    return <SubCategoryPage cat={category} repo={repo} />;
  }
  const post = await livePost(slug, TRI_TUE_SECTION);
  if (post) {
    // Mở bằng mã cũ ("4862") thì chuyển 301 về địa chỉ bằng slug ("4862-2"): một bài một địa chỉ (src/lib/v3-canonical.ts).
    const moved = legacyIdTarget(rawSlug, post.slug, '/tri-tue-phat-phap');
    // Bài có slug trùng một chuyên mục: địa chỉ slug là của chuyên mục, nên bài vẫn mở ở địa chỉ mã cũ, không chuyển.
    if (moved && !(await findSubCategory(repo, post.slug))) permanentRedirect(moved);
    const holding = holdingOfItem('post', post.id);
    const series = await seriesOfPost(repo, post);
    const related = relatedWisdom(post, await livePosts(TRI_TUE_SECTION));
    const end = await endOfItem('post', post.id, related.map((card) => card.link));
    const item = { ...post, primaryCategoryTag: post.subtitle || post.categoryName || 'Trí Tuệ Phật Pháp', publishDate: post.publishedDate };
    return (
      <>
        <JsonLd data={await postJsonLdFor(slug, TRI_TUE_SECTION, 'Trí Tuệ Phật Pháp', '/tri-tue-phat-phap')} />
        <Hreflang path={`/tri-tue-phat-phap/${post.slug}`} item={{ kind: 'post', id: post.id }} />
        <TriTueDetailClient item={item} relatedFormatted={related} extra={<>{series ? <SeriesNav series={series} currentId={post.id} /> : null}<HoldingNote holding={await holding} /></>} after={<EndBlock {...end} current="/tri-tue-phat-phap" />} />
      </>
    );
  }
  // Nạp động: trình đọc và CSS của nó không theo trang bài.
  const { readerPage } = await import('@/features/sach/ReaderPage');
  return (await readerPage(slug)) ?? notFoundOrMoved(`/tri-tue-phat-phap/${slug}`);
}
