// Bộ tìm đoạn trên kho chữ thật của trang. Chỉ mục đoạn được dựng lại khi kho chữ đổi (mỗi phút một lần là nhiều nhất), và chỉ khi có
// người hỏi: trang không có câu hỏi nào thì không tốn gì.
import { getContentRepository } from "@/lib/tlhp-content/repository";
import { searchIndex } from "@/lib/v3-search-index";
import { type SearchText, searchTexts } from "@/lib/v3-search-text";
import { buildPassages, createFinder, type Found, stillShown } from "./passages";

let kept: { texts: SearchText[]; find: (question: string) => Found } | undefined;

export async function findPassages(question: string): Promise<Found> {
	const repo = await getContentRepository();
	const [index, texts] = await Promise.all([searchIndex(repo), searchTexts(repo)]);
	if (kept?.texts !== texts) kept = { texts, find: createFinder(buildPassages(index, texts)) };
	return stillShown(kept.find(question), index);
}
