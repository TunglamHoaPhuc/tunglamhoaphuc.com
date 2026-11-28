// Một trang danh sách Trí Tuệ Phật Pháp (12 mục), cho phần đổi trang, sắp xếp và tìm kiếm ở các trang con.
// ?kind=audio|video|book|article&sap-xep=moi-nhat|xem-nhieu&q=…&trang=2[&muc=<chuyên mục bài viết>]
// → { items, total, pageCount, page }. Cùng cách với /api/public/dong-chay; tham số bị giới hạn (src/features/tri-tue-sub/query.ts).
import { NextRequest, NextResponse } from "next/server";
import { normalizeSubQuery, subPage } from "@/features/tri-tue-sub/query";
import { subRepo } from "@/features/tri-tue-sub/source";
import { overLimit } from "@/lib/rate-limit";
import { PUBLIC_CACHE } from "@/lib/v3-data";

/** Tìm kiếm là phần duy nhất không dùng được bản lưu đệm chung của danh sách: mỗi người một từ khóa. Phanh theo người dùng, theo phút. */
const SEARCH_PER_MINUTE = 40;

export async function GET(request: NextRequest) {
	const p = request.nextUrl.searchParams;
	const filter = normalizeSubQuery({ kind: p.get("kind"), muc: p.get("muc"), sort: p.get("sap-xep"), q: p.get("q"), page: Number(p.get("trang") ?? 1) });
	if (filter.q && (await overLimit(request, "tri-tue-search", SEARCH_PER_MINUTE))) {
		return NextResponse.json({ message: "Bạn tìm hơi nhanh, mời đợi một phút rồi thử lại." }, { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": "60" } });
	}
	const data = await subPage(filter, await subRepo());
	return NextResponse.json(data, { headers: filter.q ? { "Cache-Control": "public, max-age=30, s-maxage=30" } : PUBLIC_CACHE });
}
