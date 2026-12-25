// Một trang danh sách Trí Tuệ Phật Pháp (12 mục), cho phần đổi trang, sắp xếp và tìm kiếm ở các trang con.
// ?kind=audio|video|book|article&sap-xep=moi-nhat|xem-nhieu&q=…&trang=2[&muc=<chuyên mục bài viết>][&nhom=<nhóm độc giả, chỉ với kind=book>]
// → { items, total, pageCount, page }. Cùng cách với /api/public/dong-chay; tham số bị giới hạn (src/features/tri-tue-sub/query.ts).
import { NextRequest, NextResponse } from "next/server";
import { isKnownMuc, normalizeSubQuery, subPage } from "@/features/tri-tue-sub/query";
import { subRepo } from "@/features/tri-tue-sub/source";
import { overLimit } from "@/lib/rate-limit";
import { PUBLIC_CACHE } from "@/lib/v3-data";

/** Mọi yêu cầu (đổi trang, sắp xếp, lọc) dựng lại danh sách ở máy chủ khi chưa có bản lưu đệm: phanh rộng theo người dùng, theo phút. */
const ANY_PER_MINUTE = 120;
/** Tìm kiếm là phần duy nhất không dùng được bản lưu đệm chung của danh sách: mỗi người một từ khóa. Phanh theo người dùng, theo phút. */
const SEARCH_PER_MINUTE = 40;

const slow = (message: string) => NextResponse.json({ message }, { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": "60" } });

export async function GET(request: NextRequest) {
	const p = request.nextUrl.searchParams;
	const filter = normalizeSubQuery({ kind: p.get("kind"), muc: p.get("muc"), sort: p.get("sap-xep"), q: p.get("q"), page: Number(p.get("trang") ?? 1) });
	if (await overLimit(request, "tri-tue", ANY_PER_MINUTE)) return slow("Bạn xem hơi nhanh, mời đợi một phút rồi thử lại.");
	if (filter.q && (await overLimit(request, "tri-tue-search", SEARCH_PER_MINUTE))) return slow("Bạn tìm hơi nhanh, mời đợi một phút rồi thử lại.");
	const repo = await subRepo();
	if (!(await isKnownMuc(repo, filter.muc))) return NextResponse.json({ message: "Chuyên mục không có." }, { status: 400, headers: { "Cache-Control": "no-store" } });
	const data = await subPage({ ...filter, nhom: p.get("nhom") }, repo);
	return NextResponse.json(data, { headers: filter.q ? { "Cache-Control": "public, max-age=30, s-maxage=30" } : PUBLIC_CACHE });
}
