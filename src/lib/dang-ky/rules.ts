// CK-01.1: luật của biểu mẫu đăng ký khóa tu. Thuần túy, dùng chung cho trình duyệt (báo lỗi ngay) và máy chủ (nơi quyết định thật).

export const LIMITS = { name: 100, dharmaName: 60, email: 254, note: 500, participants: 50 } as const;

/** Số ngày lưu khi admin chưa chọn (khóa `dang-ky.cau-hinh` của www, src/admin/registrations/config.ts: hai bên phải bằng nhau). */
export const DEFAULT_DAYS = 90;
export const MAX_DAYS = 730;
export const CONFIG_KEY = "dang-ky.cau-hinh";

export type Field = "eventId" | "fullName" | "dharmaName" | "phone" | "email" | "participants" | "note" | "consent";
export type Errors = Partial<Record<Field, string>>;
export type Registration = { eventId: string; fullName: string; dharmaName: string; phone: string; email: string; participants: number; note: string };

/** Một dòng chữ người dùng gõ: chuẩn Unicode, bỏ ký tự điều khiển và ký tự ẩn đổi chiều chữ, gộp khoảng trắng. */
const line = (value: unknown) => (typeof value === "string" ? value : "").normalize("NFC").replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim();
const block = (value: unknown) =>
	(typeof value === "string" ? value : "").normalize("NFC").replace(/\r\n?/g, "\n").replace(/(?!\n)[\p{Cc}\p{Cf}]/gu, "").replace(/[^\S\n]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();

/**
 * Số điện thoại viết theo một cách duy nhất, để "+84 912 345 678", "0912.345.678" và "84912345678" là cùng một số; rỗng khi không phải số
 * điện thoại. Số Việt Nam thành 0…, số nước ngoài (phải có mã nước) thành +….
 */
export function phoneKey(value: unknown): string {
	const typed = line(value).replace(/[\s.()-]/g, "");
	if (!/^\+?\d+$/.test(typed)) return "";
	const number = typed.replace(/^00/, "+");
	const home = number.replace(/^\+?84(?=[235789]\d{8,9}$)/, "0");
	if (/^0(?:[35789]\d{8}|2\d{8,9})$/.test(home)) return home;
	return /^\+(?!84)[1-9]\d{7,14}$/.test(home) ? home : "";
}

const EMAIL = /^[^\s@<>",;:\\()[\]]+@[^\s@<>",;:\\()[\]]+\.[^\s@<>",;:\\()[\]]+$/;
/** Kể cả tên miền trần: trình đọc thư tự biến nó thành liên kết trong thư nhắc. */
const LINK = /https?:|www\.|[a-z0-9-]{2,}\.(?:com|net|org|vn|info|biz|xyz|top|site|shop|store|online|club|vip|pro|app|link|live|io|cc|ly|gl|ru|cn)\b/i;

/** Đọc và kiểm những gì gửi lên. `value` chỉ có khi không còn lỗi nào. */
export function readRegistration(input: Record<string, unknown>): { value: Registration; errors: null } | { value: null; errors: Errors } {
	const errors: Errors = {};
	const eventId = line(input.eventId);
	const fullName = line(input.fullName);
	const dharmaName = line(input.dharmaName);
	const phone = phoneKey(input.phone);
	const email = line(input.email);
	const note = block(input.note);
	const participants = typeof input.participants === "number" ? input.participants : /^\d{1,4}$/.test(line(input.participants)) ? Number(line(input.participants)) : NaN;

	if (!eventId || eventId.length > 120) errors.eventId = "Chọn khóa tu muốn đăng ký.";
	if (fullName.length < 2 || !/\p{L}/u.test(fullName)) errors.fullName = "Nhập họ và tên.";
	else if (fullName.length > LIMITS.name) errors.fullName = `Họ tên dài nhất ${LIMITS.name} ký tự.`;
	else if (LINK.test(fullName)) errors.fullName = "Họ tên không chứa đường dẫn.";
	if (dharmaName.length > LIMITS.dharmaName) errors.dharmaName = `Pháp danh dài nhất ${LIMITS.dharmaName} ký tự.`;
	else if (LINK.test(dharmaName)) errors.dharmaName = "Pháp danh không chứa đường dẫn.";
	if (!phone) errors.phone = "Nhập số điện thoại đúng, ví dụ 0912 345 678.";
	if (email && (email.length > LIMITS.email || !EMAIL.test(email))) errors.email = "Email chưa đúng, ví dụ ten@gmail.com.";
	if (!Number.isInteger(participants) || participants < 1 || participants > LIMITS.participants) errors.participants = `Số người từ 1 đến ${LIMITS.participants}.`;
	if (note.length > LIMITS.note) errors.note = `Ghi chú dài nhất ${LIMITS.note} ký tự.`;
	if (input.consent !== true) errors.consent = "Cần đồng ý để nhà chùa dùng thông tin này cho việc đăng ký.";

	return Object.keys(errors).length ? { value: null, errors } : { value: { eventId, fullName, dharmaName, phone, email, participants, note }, errors: null };
}

/** Câu về việc dùng và giữ dữ liệu, theo số ngày admin đặt. */
export const keepNote = (days: number) => `Thông tin chỉ dùng cho việc tổ chức khóa tu này và được xóa sau ${days} ngày kể từ khi khóa tu kết thúc.`;

export const STATUS_TEXT: Record<string, string> = { new: "Đã tiếp nhận", confirmed: "Đã xác nhận", cancelled: "Đã hủy" };

/** Đường dẫn tới biểu mẫu với khóa tu đã chọn sẵn. */
export const registerPath = (slug: string) => `/dang-ky?khoa=${encodeURIComponent(slug)}`;
