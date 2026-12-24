import { serveAudio, type AudioReadBucket } from "@/lib/tlhp-content/audioRoute";

// /anh-goc/audio/<năm>/<tháng>/<tệp>: tách khỏi route ảnh chỉ vì dòng `dynamic` dưới đây.
// Thiếu nó, yêu cầu đi qua Workers Cache; lớp đệm đó bỏ header Range ở lần xin đầu của mỗi địa chỉ, Worker trả cả tệp (200) và trình
// duyệt coi tệp là không tua được. "force-dynamic" cho yêu cầu đi thẳng tới Worker, Range còn nguyên, trả 206.
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ key: string[] }> };

export async function GET(request: Request, { params }: Context) {
	const { key } = await params;
	let bucket: AudioReadBucket | undefined;
	try {
		bucket = ((await import("cloudflare:workers" as string)) as { env?: { MEDIA?: AudioReadBucket } }).env?.MEDIA;
	} catch {
		// npm run dev: không có Worker, nên không có kho R2
	}
	return serveAudio(key, bucket, request.headers.get("range"));
}
