// Ảnh của một mốc trong Kho Ảnh Tư Liệu: ?moc=<slug bài>. Trình duyệt chỉ hỏi khi cuộn tới gần mốc đó.
import { NextRequest, NextResponse } from "next/server";
import { photosOf } from "@/lib/kho-anh";
import { PUBLIC_CACHE } from "@/lib/v3-data";

export async function GET(request: NextRequest) {
	const slug = request.nextUrl.searchParams.get("moc")?.trim() ?? "";
	const photos = slug && slug.length <= 300 ? await photosOf(slug) : null;
	if (!photos) return NextResponse.json({ error: "Không có mốc này." }, { status: 404 });
	return NextResponse.json({ photos }, { headers: PUBLIC_CACHE });
}
