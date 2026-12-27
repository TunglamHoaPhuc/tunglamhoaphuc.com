// Tìm kiếm trên toàn site, chạy ở máy chủ (/tim-kiem?q=&muc=&trang=), cùng luật xếp hạng với www: lib/v3-search.ts là bản chép
// của www, lib/v3-search-index.ts dựng chỉ mục từ kho nội dung đọc D1, lib/v3-search-text.ts tìm thêm trong thân bài (PT-10). Trang kết quả không để máy tìm kiếm lập chỉ mục.
import type { Metadata } from "next";
import { readSearchQuery } from "@/lib/v3-search";
import { searchSite } from "@/lib/v3-search-site";
import { getSettings } from "@/lib/tlhp-site/siteData";
import { assistantSettings } from "@/lib/tro-ly/settings";
import SearchView from "./SearchView";

export const metadata: Metadata = {
  title: "Tìm kiếm – Tùng Lâm Hòa Phúc",
  robots: { index: false, follow: true },
};

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function TimKiemPage({ searchParams }: Props) {
  const params = await searchParams;
  const query = readSearchQuery(params);
  const [results, settings] = await Promise.all([query.q ? searchSite(query.q) : [], getSettings().catch(() => ({}))]);
  return <SearchView query={query} results={results} assistant={assistantSettings(settings).on ? { auto: params.hoi === "1" } : null} />;
}
