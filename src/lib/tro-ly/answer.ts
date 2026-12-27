// Luồng trả lời của trợ lý (RV-03.4, RV-03.5): tìm đoạn → nhận lượt → hỏi mô hình → gửi chữ dần. Mọi thứ bên ngoài (mô hình, bộ đếm, bộ
// tìm đoạn) được đưa vào từ ngoài để kiểm thử thay được; binding Workers AI thật chỉ chạy trên bản đã đưa lên.
import { answerText } from "@/lib/tibetan/api";
import { SEARCH_SECTIONS } from "@/lib/v3-search";
import type { AssistantEvent, AssistantSource } from "./events";
import type { Found, Passage } from "./passages";
import { citedNumbers, cleanAnswer, MAX_ANSWER_TOKENS, messagesFor, MODEL, NO_SOURCE, pagesOf } from "./prompt";

export type AssistantAi = { run(model: string, input: Record<string, unknown>): Promise<unknown> };

export type AnswerDeps = {
	on: boolean;
	find: (question: string) => Promise<Found> | Found;
	ai: AssistantAi | undefined;
	/** Nhận một lượt của ngày; `false` là hết lượt. Chỉ gọi khi đã có nguồn và sắp hỏi mô hình. */
	takeTurn: () => Promise<boolean>;
	/** Chờ tìm nguồn và nhận lượt (đọc D1). */
	findMs?: number;
	/** Chờ mô hình ra chữ đầu tiên, và chờ cả câu trả lời (mili giây). */
	firstTextMs?: number;
	wholeMs?: number;
};

const FIND_MS = 10_000;
const FIRST_TEXT_MS = 10_000;
const WHOLE_MS = 25_000;
/** Chặn trên số ký tự nhận từ mô hình (120 chữ là khoảng 700 ký tự). */
const MAX_ANSWER_CHARS = 1_800;

export function sourcesOf(passages: Passage[]): AssistantSource[] {
	return pagesOf(passages).map((href, i) => {
		const passage = passages.find((item) => item.href === href) as Passage;
		return { number: i + 1, title: passage.title, href, section: SEARCH_SECTIONS.find((section) => section.slug === passage.section)?.name ?? "", date: passage.date };
	});
}

class TimeUp extends Error {}

/** `work`, hoặc lỗi TimeUp khi tới giờ `until`. */
async function before<T>(work: Promise<T>, until: number): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		return await Promise.race([
			work,
			new Promise<never>((_, reject) => {
				timer = setTimeout(() => reject(new TimeUp()), Math.max(0, until - Date.now()));
			}),
		]);
	} finally {
		clearTimeout(timer);
	}
}

/** Chữ trong một sự kiện của Workers AI: `{response}` của các mô hình cũ, `{choices:[{delta:{content}}]}` của các mô hình mới. */
function deltaOf(data: string): string {
	try {
		const event = JSON.parse(data) as { response?: unknown; choices?: { delta?: { content?: unknown } }[] };
		const text = event.choices?.[0]?.delta?.content ?? event.response;
		return typeof text === "string" ? text : "";
	} catch {
		return "";
	}
}

/** Chữ của mô hình khi nó tới; đọc cả câu trả lời dạng luồng SSE lẫn dạng trọn gói. Quá giờ thì ném TimeUp và ngừng đọc. */
async function* modelText(result: unknown, firstBy: number, allBy: number): AsyncGenerator<string> {
	if (!(result instanceof ReadableStream)) {
		yield answerText(result);
		return;
	}
	const reader = (result as ReadableStream<Uint8Array>).getReader();
	const decoder = new TextDecoder();
	let rest = "";
	let started = false;
	try {
		for (;;) {
			const { value, done } = await before(reader.read(), started ? allBy : Math.min(firstBy, allBy));
			rest += done ? decoder.decode() : decoder.decode(value, { stream: true });
			const lines = rest.split("\n");
			rest = done ? "" : (lines.pop() ?? "");
			for (const line of lines) {
				if (!line.startsWith("data:")) continue;
				const text = deltaOf(line.slice(5).trim());
				if (!text) continue;
				started = true;
				yield text;
			}
			if (done) return;
		}
	} finally {
		// Khách đóng trang hoặc quá giờ: báo mô hình ngừng viết, không đợi.
		void reader.cancel().catch(() => undefined);
	}
}

/**
 * Các sự kiện của một câu hỏi. Không bao giờ ném lỗi ra ngoài.
 * Câu trả lời chỉ được hiện khi đã dẫn ít nhất một nguồn có thật: mô hình được dặn mở đầu bằng số nguồn, nên thường chữ chảy ra ngay;
 * câu nào chưa dẫn nguồn thì giữ lại tới khi thấy, và hết câu mà vẫn không có thì coi như chưa tìm thấy trong bài của chùa.
 */
export async function* answerQuestion(question: string, deps: AnswerDeps): AsyncGenerator<AssistantEvent> {
	if (!deps.on) {
		yield { type: "rest", sources: [] };
		return;
	}
	const findBy = Date.now() + (deps.findMs ?? FIND_MS);
	let passages: Passage[] = [];
	try {
		({ passages } = await before(Promise.resolve(deps.find(question)), findBy));
	} catch (error) {
		console.error("tro-ly: không tìm được nguồn", error);
		yield { type: "rest", sources: [] };
		return;
	}
	if (!passages.length) {
		yield { type: "none", sources: [] };
		return;
	}
	const sources = sourcesOf(passages);
	const turn = deps.ai
		? await before(deps.takeTurn(), findBy).catch((error: unknown) => {
				console.error("tro-ly: không nhận được lượt hỏi", error instanceof TimeUp ? "quá giờ" : error);
				return false;
			})
		: false;
	if (!deps.ai || !turn) {
		yield { type: "rest", sources };
		return;
	}
	yield { type: "sources", sources };

	const firstBy = Date.now() + (deps.firstTextMs ?? FIRST_TEXT_MS);
	const allBy = Date.now() + (deps.wholeMs ?? WHOLE_MS);
	let raw = "";
	/** Phần đầu của `raw` đã gửi đi. */
	let sent = 0;
	let open = false;
	let cut = false;
	const flush = function* (all: boolean): Generator<AssistantEvent> {
		// Gửi tới khoảng trắng cuối cùng, để một địa chỉ web đang viết dở không lọt qua bộ lọc.
		const end = all ? raw.length : raw.search(/\s\S*$/);
		if (end <= sent) return;
		const text = cleanAnswer(raw.slice(sent, end));
		sent = end;
		if (text) yield { type: "text", text };
	};
	try {
		const run = deps.ai.run(MODEL, {
			messages: messagesFor(question, passages),
			max_completion_tokens: MAX_ANSWER_TOKENS,
			temperature: 0.1,
			stream: true,
			chat_template_kwargs: { enable_thinking: false },
		});
		const result = await before(run, firstBy).catch((error: unknown) => {
			// Luồng tới sau khi đã hết giờ chờ: hủy ngay, không để mô hình viết tiếp cho không ai đọc.
			void run.then((late) => (late instanceof ReadableStream ? late.cancel() : undefined)).catch(() => undefined);
			throw error;
		});
		for await (const text of modelText(result, firstBy, allBy)) {
			raw += text;
			if (raw.includes(NO_SOURCE)) break;
			if (!open) open = citedNumbers(raw, sources.length).length > 0;
			if (open) yield* flush(false);
			if (raw.length > MAX_ANSWER_CHARS) {
				cut = true;
				break;
			}
		}
	} catch (error) {
		console.error("tro-ly: mô hình không trả lời trọn", error instanceof TimeUp ? "quá giờ" : error);
		if (!open) {
			yield { type: "rest", sources };
			return;
		}
		cut = true;
	}
	if (raw.includes(NO_SOURCE)) {
		// Kể cả khi nó đã viết số nguồn ở đầu: giao diện bỏ phần chữ đã gửi.
		yield { type: "none", sources };
		return;
	}
	const said = /[\p{L}\p{N}]/u.test(cleanAnswer(raw).replace(/\[[\d,;\s]+\]/g, ""));
	if (!open || !said) {
		// Mô hình không viết chữ nào, hay bị ngắt khi mới viết số nguồn, là nó hỏng; viết mà không dẫn nguồn, hoặc chỉ viết số nguồn, là
		// bài của chùa chưa có câu trả lời.
		yield raw.trim() && !(open && cut) ? { type: "none", sources } : { type: "rest", sources };
		return;
	}
	yield* flush(!cut);
	yield { type: "done", cited: citedNumbers(raw, sources.length), cut };
}

/** Các sự kiện thành thân của một Response, mỗi dòng một JSON. Khách ngắt kết nối thì bộ sinh dừng và mô hình được báo ngừng. */
export function eventStream(events: AsyncGenerator<AssistantEvent>): ReadableStream<Uint8Array> {
	const encoder = new TextEncoder();
	return new ReadableStream<Uint8Array>({
		async pull(controller) {
			const { value, done } = await events.next();
			if (done) controller.close();
			else controller.enqueue(encoder.encode(`${JSON.stringify(value)}\n`));
		},
		async cancel() {
			await events.return(undefined);
		},
	});
}
