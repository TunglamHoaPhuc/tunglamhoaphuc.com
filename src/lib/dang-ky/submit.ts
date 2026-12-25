// CK-01.1: một lần gửi biểu mẫu đăng ký, từ yêu cầu tới câu trả lời. Không ghi nhật ký thông tin người gửi ở đâu cả: khi hỏng chỉ có một câu cố định.
import type { D1Like } from "@/lib/tlhp-content/sources/d1";
import { overLimit } from "@/lib/rate-limit";
import { counterKey, issueToken, MIN_FILL_MS, readToken, tokenDay } from "./protect";
import { readRegistration, type Errors } from "./rules";
import { countOf, countUp, keepDays, saltOf, saltOfToday, saveRegistration } from "./store";

/** Lượt gửi hợp lệ của một địa chỉ mạng trong một giờ: đủ cho cả nhóm đăng ký chung một mạng, không đủ để rải rác. */
export const PER_HOUR = 60;
/** Lượt gửi trùng số điện thoại trong một giờ: không để ai dò xem số nào đã đăng ký. */
export const DUPLICATES_PER_HOUR = 10;
const MAX_BYTES = 8 * 1024;

export type Reply = { ok: true; den: string } | { ok: false; ma: "loi" | "het-han" | "dong" | "trung" | "nhieu" | "tu-choi"; thongBao: string; loi?: Errors; the?: string };

const answer = (status: number, body: Reply, extra: Record<string, string> = {}) =>
	Response.json(body, { status, headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer", ...extra } });

const REFUSED: Reply = { ok: false, ma: "tu-choi", thongBao: "Không gửi được đăng ký. Quý vị hãy tải lại trang rồi thử lại, hoặc liên hệ nhà chùa." };
const TOO_MANY: Reply = { ok: false, ma: "nhieu", thongBao: "Mạng này đã gửi nhiều đăng ký trong giờ qua. Quý vị thử lại sau một giờ, hoặc liên hệ nhà chùa." };

/** Chỉ nhận từ chính trang này: trình duyệt luôn gửi Origin với POST, thiếu hay khác host là từ chối. */
function sameOrigin(request: Request): boolean {
	try {
		const origin = new URL(request.headers.get("origin") ?? "");
		return origin.host === (request.headers.get("host") ?? new URL(request.url).host);
	} catch {
		return false;
	}
}

async function bodyOf(request: Request): Promise<Record<string, unknown> | null> {
	if (!/^application\/json\b/i.test(request.headers.get("content-type") ?? "") || Number(request.headers.get("content-length") ?? 0) > MAX_BYTES) return null;
	const text = await request.text();
	if (text.length > MAX_BYTES) return null;
	try {
		const body: unknown = JSON.parse(text);
		return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
	} catch {
		return null;
	}
}

export async function submitRegistration(request: Request, db: D1Like | null, now = new Date()): Promise<Response> {
	if (!sameOrigin(request)) return answer(403, REFUSED);
	// Phanh thô trước khi chạm D1; con số chặt hơn theo giờ ở dưới.
	if (await overLimit(request, "dang-ky", 30, now.getTime())) return answer(429, TOO_MANY, { "Retry-After": "60" });
	const body = await bodyOf(request);
	// `website` là ô bẫy: người dùng không thấy, chỉ máy điền.
	if (!body || body.website) return answer(400, REFUSED);
	if (!db) return answer(503, { ok: false, ma: "dong", thongBao: "Hiện chưa nhận đăng ký qua trang web. Quý vị vui lòng liên hệ nhà chùa." });
	try {
		const day = tokenDay(body.the);
		const salt = day ? await saltOf(db, day, now) : null;
		const form = salt ? await readToken(body.the as string, salt) : null;
		if (!form || !salt) {
			if (!day) return answer(400, REFUSED);
			// Trang mở từ hôm kia: trao thẻ mới, giữ nguyên những gì đã điền. Người gửi đã điền xong rồi, nên thẻ này tính như đã mở đủ lâu để bấm lại ngay.
			return answer(409, { ok: false, ma: "het-han", thongBao: "Trang đã mở quá lâu. Quý vị bấm Gửi đăng ký một lần nữa.", the: await issueToken(await saltOfToday(db, now), await keepDays(db), new Date(now.getTime() - MIN_FILL_MS)) });
		}
		if (now.getTime() - form.issued < MIN_FILL_MS) return answer(400, { ok: false, ma: "tu-choi", thongBao: "Biểu mẫu vừa mở. Quý vị đợi vài giây rồi bấm gửi lại." });

		const { value, errors } = readRegistration(body);
		if (errors) return answer(422, { ok: false, ma: "loi", thongBao: "Còn ô chưa đúng. Quý vị xem lại các ô được đánh dấu.", loi: errors });

		const today = await saltOfToday(db, now);
		const ip = request.headers.get("cf-connecting-ip");
		if ((await countUp(db, await counterKey(today, "gui", ip, now), today.day)) > PER_HOUR) return answer(429, TOO_MANY, { "Retry-After": "3600" });

		// Hết lượt gửi trùng thì từ chối TRƯỚC khi xem số điện thoại, để số đã và chưa đăng ký nhận cùng một câu trả lời.
		const duplicates = await counterKey(today, "trung", ip, now);
		if ((await countOf(db, duplicates)) >= DUPLICATES_PER_HOUR) return answer(429, TOO_MANY, { "Retry-After": "3600" });

		const saved = await saveRegistration(db, value, form, salt, now);
		if (saved.result === "saved") return answer(200, { ok: true, den: `/dang-ky/xac-nhan/${saved.confirm}` });
		if (saved.result === "closed") return answer(409, { ok: false, ma: "dong", thongBao: "Khóa tu này đã ngừng nhận đăng ký.", loi: { eventId: "Khóa tu này đã ngừng nhận đăng ký." } });
		if ((await countUp(db, duplicates, today.day)) > DUPLICATES_PER_HOUR) return answer(429, TOO_MANY, { "Retry-After": "3600" });
		return answer(409, { ok: false, ma: "trung", thongBao: "Số điện thoại này đã được dùng để đăng ký khóa tu này. Cần xem lại hay thay đổi, Quý vị vui lòng liên hệ nhà chùa.", loi: { phone: "Số điện thoại này đã đăng ký khóa tu này." } });
	} catch {
		// Không kèm lỗi gốc: câu lỗi của D1 có thể mang theo giá trị vừa gửi.
		console.error("[dang-ky] Không ghi được đăng ký");
		return answer(500, { ok: false, ma: "tu-choi", thongBao: "Máy chủ đang bận, đăng ký chưa được ghi. Quý vị thử lại sau ít phút." });
	}
}
