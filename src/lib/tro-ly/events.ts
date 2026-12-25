// Những gì cổng /api/public/tro-ly gửi về trình duyệt, mỗi dòng một JSON. Tệp này không có mã máy chủ: giao diện nhập kiểu và hàm đọc.

/** Một bài đã dùng để trả lời. Máy chủ dựng từ các đoạn nó tìm được, không bao giờ từ chữ mô hình viết. */
export type AssistantSource = { number: number; title: string; href: string; /** Tên chuyên mục. */ section: string; /** YYYY-MM-DD hoặc "". */ date: string };

export type AssistantEvent =
	/** Các bài sắp dùng, gửi trước khi có chữ nào. */
	| { type: "sources"; sources: AssistantSource[] }
	| { type: "text"; text: string }
	/** Trả lời xong; `cited` là số các nguồn được dẫn. `cut`: dừng giữa chừng. */
	| { type: "done"; cited: number[]; cut: boolean }
	/** Bài của chùa chưa có câu trả lời. */
	| { type: "none"; sources: AssistantSource[] }
	/** Trợ lý nghỉ (hết lượt trong ngày, đang tắt, hoặc không trả lời được): khách dùng tìm kiếm, kèm các bài gần nhất nếu có. */
	| { type: "rest"; sources: AssistantSource[] };

export const MAX_QUESTION = 200;

/** Đọc luồng NDJSON thành từng sự kiện; dòng hỏng thì bỏ. */
export async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<AssistantEvent> {
	const reader = body.getReader();
	const decoder = new TextDecoder();
	let rest = "";
	try {
		for (;;) {
			const { value, done } = await reader.read();
			rest += done ? decoder.decode() : decoder.decode(value, { stream: true });
			const lines = rest.split("\n");
			rest = done ? "" : (lines.pop() ?? "");
			for (const line of lines) {
				if (!line.trim()) continue;
				try {
					yield JSON.parse(line) as AssistantEvent;
				} catch {
					// dòng không trọn vẹn
				}
			}
			if (done) return;
		}
	} finally {
		reader.releaseLock();
	}
}
