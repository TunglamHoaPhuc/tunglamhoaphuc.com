// Cổng hỏi đáp của trợ lý (RV-03.4): POST {question}, trả về từng dòng JSON (lib/tro-ly/events.ts). Trợ lý chỉ dùng các bài đang công
// khai trên trang. Đang tắt, hết lượt hay mô hình hỏng đều là một câu trả lời 200 "rest", để trang quay về tìm kiếm thường.
// Không liên quan tới /api/ask-ai (trang Tiếng Tạng).
import { throttleIp } from "@/lib/throttle-ip";
import { overLimit, tooMany } from "@/lib/rate-limit";
import { json, readBody, workerEnv } from "@/lib/tibetan/server";
import { answerQuestion, eventStream } from "@/lib/tro-ly/answer";
import { MAX_QUESTION } from "@/lib/tro-ly/events";
import { findPassages } from "@/lib/tro-ly/find";
import { takeTurn } from "@/lib/tro-ly/store";
import { assistantSettings } from "@/lib/tro-ly/settings";
import { siteDb } from "@/lib/v3-db";
import { getSettings } from "@/lib/tlhp-site/siteData";

/** Số câu một khách được hỏi trong một phút. */
const LIMIT_PER_MINUTE = 4;

/** Chỉ nhận câu hỏi gửi từ chính trang này: trình duyệt luôn kèm Origin với POST. */
function sameOrigin(request: Request): boolean {
	const origin = request.headers.get("origin");
	if (!origin) return false;
	try {
		return new URL(origin).host === (request.headers.get("host") ?? new URL(request.url).host);
	} catch {
		return false;
	}
}

/** Khóa đếm của một khách: địa chỉ IP băm cùng ngày, để bộ đếm không giữ địa chỉ thật. */
async function visitorKey(request: Request): Promise<string> {
	const ip = throttleIp(request.headers.get("cf-connecting-ip") ?? "local");
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`tro-ly|${new Date().toISOString().slice(0, 10)}|${ip}`));
	return [...new Uint8Array(digest).slice(0, 16)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function POST(request: Request) {
	if (!sameOrigin(request)) return json({ message: "Yêu cầu không hợp lệ." }, 403);
	const body = await readBody(request);
	const question = typeof body?.question === "string" ? body.question.replace(/\s+/g, " ").trim() : "";
	if (question.length < 2 || question.length > MAX_QUESTION) return json({ message: `Mời quý vị nhập câu hỏi, tối đa ${MAX_QUESTION} ký tự.` }, 400);
	const key = await visitorKey(request);
	if (await overLimit({ headers: { get: () => key } }, "tro-ly", LIMIT_PER_MINUTE)) return tooMany();

	const [db, { AI }, settings] = await Promise.all([siteDb(), workerEnv(), getSettings().catch(() => ({}))]);
	const { on, dailyCap } = assistantSettings(settings);
	const events = answerQuestion(question, { on: on && !!db, find: findPassages, ai: AI, takeTurn: async () => !!db && takeTurn(db, dailyCap) });
	return new Response(eventStream(events), { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Content-Type-Options": "nosniff" } });
}
