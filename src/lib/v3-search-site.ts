// Chạy một lượt tìm kiếm trên toàn site, dùng chung cho /tim-kiem và các bản dịch của nó.
import { getContentRepository } from "@/lib/tlhp-content/repository";
import { type SearchItem, searchItems } from "@/lib/v3-search";
import { searchIndex } from "@/lib/v3-search-index";
import { searchBodies, searchTexts } from "@/lib/v3-search-text";

/** Kết quả theo tiêu đề và tóm tắt trước, rồi tới các trang chỉ khớp trong thân bài. */
export async function searchSite(q: string): Promise<SearchItem[]> {
  const repo = await getContentRepository();
  const [index, texts] = await Promise.all([
    searchIndex(repo),
    searchTexts(repo).catch((error: unknown) => {
      console.error("tim-kiem: không đọc được thân bài", error);
      return [];
    }),
  ]);
  const found = searchItems(index, q);
  return [...found, ...searchBodies(index, texts, q, found)];
}
