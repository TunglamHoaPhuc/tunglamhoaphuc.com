// Đếm số câu trợ lý trả lời mỗi ngày trên toàn trang (bảng `assistant_usage`, migration 0016 của admin). Cùng với src/lib/dang-ky/store.ts, đây là chỗ trang công
// khai ghi vào D1: mỗi lượt hỏi một câu lệnh, cộng và so trần trong cùng câu lệnh đó, nên nhiều lượt cùng lúc không thể vượt trần.
import type { D1Like } from "@/lib/tlhp-content/sources/d1";

/** Ngày theo giờ UTC, trùng với ngày Cloudflare tính lại phần miễn phí (7 giờ sáng Việt Nam). */
export const usageDay = (now: Date): string => now.toISOString().slice(0, 10);

/** Nhận một lượt của ngày; `false` khi đã đủ trần, hoặc khi không đếm được (chưa có bảng, D1 lỗi): không đếm được thì không gọi AI. */
export async function takeTurn(db: D1Like, cap: number, now = new Date()): Promise<boolean> {
	if (cap < 1) return false;
	try {
		const { results } = await db
			.prepare("insert into assistant_usage (day, asked) values (?, 1) on conflict (day) do update set asked = asked + 1 where asked < ? returning asked")
			.bind(usageDay(now), cap)
			.all();
		return results.length > 0;
	} catch (error) {
		console.error("tro-ly: không đếm được lượt hỏi", error);
		return false;
	}
}
