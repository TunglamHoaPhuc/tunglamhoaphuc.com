// /api/public/sach/<slug>/pdf: tải PDF của một sách đã xuất bản và được phép tải (src/lib/books/pdf.ts).
import { servePdf } from "@/lib/books/pdf";
import { openBook } from "@/lib/books/source";
import type { AudioReadBucket } from "@/lib/tlhp-content/audioRoute";
import { overLimit, tooMany } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

async function bucket(): Promise<AudioReadBucket | undefined> {
	try {
		return ((await import("cloudflare:workers" as string)) as { env?: { MEDIA?: AudioReadBucket } }).env?.MEDIA;
	} catch {
		return undefined;
	}
}

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
	// Trình tải tệp hỏi nhiều khoảng một lúc nên phanh rộng.
	if (await overLimit(request, "sach-pdf", 120)) return tooMany();
	const found = await openBook((await params).slug);
	return servePdf(found?.pdf ?? null, found?.book.title ?? "", await bucket(), request.headers.get("range"));
}
