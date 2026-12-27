// Một trang danh sách Dòng chảy hoằng pháp (12 bài), cho phần phân trang, lọc và sắp xếp ở trình duyệt.
// ?trang=2&danh-muc=cong-tu&sap-xep=newest; bản dịch thêm &ngon-ngu=en (ngôn ngữ chưa mở thì bỏ qua).
import { NextRequest, NextResponse } from "next/server";
import { dongChayPage } from "@/lib/dong-chay";
import { openStrings } from "@/lib/ngon-ngu/ban-dich";
import { articlesIn } from "@/lib/ngon-ngu/dong-chay";
import type { Lang } from "@/lib/ngon-ngu/giao-dien";
import { markTemples, templeMarks } from "@/lib/topics/source";
import { PUBLIC_CACHE } from "@/lib/v3-data";

export async function GET(request: NextRequest) {
	const q = request.nextUrl.searchParams;
	const temples = templeMarks();
	const data = await dongChayPage({
		page: Number(q.get("trang") ?? 1),
		category: q.get("danh-muc") ?? undefined,
		sort: q.get("sap-xep") ?? undefined,
	});
	const lang = q.get("ngon-ngu");
	const items = lang && (await openStrings(lang)) ? await articlesIn(data.items, lang as Lang) : data.items;
	return NextResponse.json({ ...data, items: markTemples(items, await temples) }, { headers: PUBLIC_CACHE });
}
