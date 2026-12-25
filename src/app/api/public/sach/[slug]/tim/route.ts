// /api/public/sach/<slug>/tim?q=…: tìm trong một sách (src/lib/books/search.ts). Lời văn cả sách ở lại máy chủ; trả { q, hits, total }.
import { cleanQuery, searchBook } from "@/lib/books/search";
import { openBook } from "@/lib/books/source";
import { overLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const refuse = (message: string, status: number, headers: Record<string, string> = {}) => Response.json({ message }, { status, headers: { "Cache-Control": "no-store", ...headers } });

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
	if (await overLimit(request, "sach-tim", 40)) return refuse("Bạn tìm hơi nhanh, mời đợi một phút rồi thử lại.", 429, { "Retry-After": "60" });
	const found = await openBook((await params).slug);
	if (!found) return refuse("Không có sách này.", 404);
	const q = cleanQuery(new URL(request.url).searchParams.get("q"));
	return Response.json(searchBook(await found.texts(), q), { headers: { "Cache-Control": "public, max-age=60" } });
}
