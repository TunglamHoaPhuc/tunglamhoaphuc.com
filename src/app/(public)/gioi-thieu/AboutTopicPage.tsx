// Một chủ đề Giới thiệu, đọc ở máy chủ từ D1 của www theo slug (không theo id hay vị trí). Chủ đề nháp, hẹn giờ chưa
// tới, trong thùng rác hay không có: 404. Không còn bản đóng gói trộn vào, và chủ đề mới tạo ở admin có địa chỉ ngay
// (gioi-thieu/[slug]); sáu địa chỉ cũ chỉ là lớp mỏng gọi lại đúng hàm này.
import { GioiThieuDetailLayout } from '@/components/gioi-thieu/GioiThieuDetailLayout';
import { TieuSuSuToOdysseyView } from '@/components/gioi-thieu/TieuSuSuToOdysseyView';
import { KeChuyen } from '@/components/ke-chuyen/KeChuyen';
import JsonLd from '@/components/public/JsonLd';
import { boAnhDaDung, khungLichSu } from '@/lib/ke-chuyen/lich-su';
import { Hreflang } from '@/lib/ngon-ngu/seo';
import { breadcrumbJsonLd } from '@/lib/v3-jsonld';
import { liveAbout } from '@/lib/v3-live';
import { notFoundOrMoved } from '@/lib/v3-redirect';
import { getImageUrl } from '@/utils/image';

/** Slug của chủ đề có giao diện riêng (hành trình Sư Tổ); mọi chủ đề khác dùng bố cục chung. */
export const SU_TO_SLUG = 'tieu-su-su-to';

export async function AboutTopicPage({ slug }: { slug: string }) {
  const topics = await liveAbout();
  const topic = topics.find((t) => t.slug === slug);
  if (!topic) return notFoundOrMoved(`/gioi-thieu/${slug}`);
  const others = topics.filter((t) => t.slug !== topic.slug).map(({ id, slug: otherSlug, title, tag }) => ({ id, slug: otherSlug, title, tag }));
  // Trang Lịch sử đủ 7 mốc có chữ và ảnh thì kể chuyện theo khung; các mốc và ảnh đã nằm trong khung không lặp lại bên dưới.
  const khung = await khungLichSu(topic);
  const daDung = new Set(khung?.map((k) => k.anh.src));
  return (
    <>
      <JsonLd data={breadcrumbJsonLd([{ name: 'Giới thiệu', path: '/gioi-thieu' }, { name: topic.title, path: `/gioi-thieu/${topic.slug}` }])} />
      <Hreflang path={`/gioi-thieu/${topic.slug}`} item={{ kind: 'page', id: topic.id }} />
      {slug === SU_TO_SLUG ? (
        <TieuSuSuToOdysseyView detail={topic} others={others} slug={slug} />
      ) : khung ? (
        <GioiThieuDetailLayout
          detail={{
            ...topic,
            milestones: [],
            galleryImages: topic.galleryImages.filter((g) => !daDung.has(getImageUrl(g.url))),
            mainContentHtml: boAnhDaDung(topic.mainContentHtml, daDung),
          }}
          others={others}
          slug={slug}
          keChuyen={<KeChuyen id="lich-su" tieuDe="DẤU MỐC LỊCH SỬ & CÔNG HẠNH" khung={khung} kieu="canh" taiNgay />}
        />
      ) : (
        <GioiThieuDetailLayout detail={topic} others={others} slug={slug} />
      )}
    </>
  );
}
