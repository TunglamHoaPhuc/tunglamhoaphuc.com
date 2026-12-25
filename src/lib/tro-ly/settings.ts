// Cấu hình trợ lý hỏi đáp do admin đặt (khóa setting `tro-ly-ai.cau-hinh`, màn "Trợ lý hỏi đáp"). Đọc khoan dung: chưa có khóa, giá trị
// thiếu hay sai thì coi như TẮT. BẢN GỐC ở repo admin: src/admin/assistant/settings.ts; hai bên phải cùng khóa, cùng giới hạn.

export const ASSISTANT_KEY = "tro-ly-ai.cau-hinh";

/**
 * Trần mặc định và trần cao nhất mỗi ngày. Một lượt nhiều nhất khoảng 2.500 token vào và 400 token ra; với giá của mô hình đang dùng
 * (5.500 và 36.400 neuron một triệu token, tài liệu Cloudflare 25/12/2026) là 13,8 + 14,6 = 28,4 neuron. Cloudflare cho 10.000 neuron miễn
 * phí mỗi ngày, trang Tiếng Tạng dùng chung: 100 lượt tốn 2.840 neuron (28%), 300 lượt tốn 8.520 neuron.
 */
export const DEFAULT_DAILY_CAP = 100;
export const MAX_DAILY_CAP = 300;

export type AssistantSettings = { on: boolean; dailyCap: number };

export function assistantSettings(settings: Record<string, unknown>): AssistantSettings {
	const stored = settings[ASSISTANT_KEY];
	const value = stored && typeof stored === "object" && !Array.isArray(stored) ? (stored as Record<string, unknown>) : {};
	const cap = typeof value.dailyCap === "number" && Number.isInteger(value.dailyCap) && value.dailyCap >= 1 ? Math.min(value.dailyCap, MAX_DAILY_CAP) : DEFAULT_DAILY_CAP;
	return { on: value.on === true, dailyCap: cap };
}
