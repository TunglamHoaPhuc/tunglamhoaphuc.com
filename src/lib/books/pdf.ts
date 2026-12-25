// RV-24.3: tệp PDF của một sách, đọc từ R2. Chỉ nhận đúng tệp ghi trong bản ĐÃ XUẤT BẢN và khi sách bật "Cho tải PDF"; khóa R2 không bao giờ lấy từ
// địa chỉ người xem gõ. Hỗ trợ `Range` để tải tiếp khi đứt mạng, cùng cách với tệp âm thanh.
import { PDF_KEY, type BookPdf } from "@/lib/books/document";
import { parseRange, type AudioReadBucket } from "@/lib/tlhp-content/audioRoute";

/** `Content-Disposition` với tên tiếng Việt: bản không dấu cho trình duyệt cũ, bản đủ dấu ở `filename*` (RFC 6266). */
export function attachment(title: string): string {
	const name = title.normalize("NFC").replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120).trim() || "Sách";
	const plain = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").replace(/[^\x20-\x7e]/g, "").replace(/[%;]/g, "").trim() || "sach";
	const encoded = encodeURIComponent(`${name}.pdf`).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
	return `attachment; filename="${plain}.pdf"; filename*=UTF-8''${encoded}`;
}

const missing = () => new Response("Không có tệp này.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

export async function servePdf(pdf: BookPdf | null, title: string, bucket: AudioReadBucket | undefined, rangeHeader: string | null): Promise<Response> {
	if (!pdf || !bucket || !PDF_KEY.test(pdf.key)) return missing();
	const range = parseRange(rangeHeader);
	let object;
	try {
		object = await bucket.get(pdf.key, range ? { range } : undefined);
	} catch {
		// Chỉ khoảng nằm ngoài tệp mới là 416; kho tệp lỗi thì báo bận để trình duyệt thử lại được.
		if (range && "offset" in range && range.offset >= pdf.size) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${pdf.size}` } });
		console.error("[sach] không đọc được tệp PDF từ kho");
		return new Response("Chưa tải được tệp. Mời bạn thử lại sau ít phút.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "30" } });
	}
	if (!object) return missing();
	const headers: Record<string, string> = {
		"Content-Type": "application/pdf",
		"Content-Disposition": attachment(title),
		"Accept-Ranges": "bytes",
		// Gỡ sách hay tắt "Cho tải PDF" phải có hiệu lực ngay, nên không để bản nào nằm lại ở bộ nhớ đệm chung.
		"Cache-Control": "private, no-cache",
		"X-Content-Type-Options": "nosniff",
	};
	if (object.httpEtag) headers.ETag = object.httpEtag;
	if (range && object.range) {
		const { offset, length } = object.range;
		return new Response(object.body, { status: 206, headers: { ...headers, "Content-Range": `bytes ${offset}-${offset + length - 1}/${object.size}`, "Content-Length": String(length) } });
	}
	return new Response(object.body, { status: 200, headers: { ...headers, "Content-Length": String(object.size) } });
}
