// Nghiệm thu trợ lý hỏi đáp (RV-03.4) một lần, chạy trên máy: hỏi từng câu trong tệp câu hỏi, kiểm câu trong phạm vi có nguồn mở được và
// câu ngoài phạm vi bị từ chối, đo thời gian, rồi ghi báo cáo CSV và Markdown. Không tự bật trợ lý và không sửa gì trên trang.
//   node scripts/nghiem-thu-tro-ly.mjs --cau-hoi=<tệp> --dia-chi=http://localhost:3105 [--ra=<thư mục>] [--nghi=<giây giữa hai câu>]
// Tệp câu hỏi: mỗi dòng "câu | trong" hoặc "câu | ngoài" (xem scripts/nghiem-thu-tro-ly.mau.txt).
// Địa chỉ khác máy này phải thêm --cho-phep-may-chu=<tên máy chủ>: mỗi câu trong phạm vi tốn một lượt AI thật của trần trong ngày.
// Công cụ không chấm nội dung đúng hay sai: người của chùa đọc cột câu trả lời.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const API = "/api/public/tro-ly";
const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);
/** Số câu của tiêu chí, và thời gian một câu đo ngày 22/12/2026 để so. */
export const WANTED = 30;
export const OLD_SECONDS = 47;
const MAX_QUESTION = 200;
/** Cổng nhận 4 câu một phút mỗi khách. */
const DEFAULT_GAP_S = 16;
const ANSWER_MS = 60_000;
const PAGE_MS = 30_000;
const EXAMPLE = /^VÍ DỤ(?!\p{L})/iu;

/** @param {string} source @returns {{ questions: { question: string; inScope: boolean }[]; errors: string[] }} */
export function parseQuestions(source) {
	const questions = [];
	const errors = [];
	source.replace(/^\uFEFF/, "").normalize("NFC").split(/\r?\n/).forEach((raw, i) => {
		const line = raw.trim();
		if (!line || line.startsWith("#") || EXAMPLE.test(line)) return;
		const at = Math.max(line.lastIndexOf("|"), line.lastIndexOf("\t"));
		const question = (at < 0 ? line : line.slice(0, at)).trim();
		const kind = at < 0 ? "" : line.slice(at + 1).trim().toLowerCase().replace(/ phạm vi$/, "");
		if (question.toLowerCase() === "câu hỏi" && kind === "loại") return;
		if (kind !== "trong" && kind !== "ngoài") errors.push(`Dòng ${i + 1}: loại phải là "trong" hoặc "ngoài".`);
		else if (question.length < 2 || question.length > MAX_QUESTION) errors.push(`Dòng ${i + 1}: câu hỏi phải từ 2 đến ${MAX_QUESTION} ký tự.`);
		else questions.push({ question, inScope: kind === "trong" });
	});
	return { questions, errors };
}

/** Địa chỉ cổng của trợ lý. Ném lỗi khi máy chủ không phải máy này mà không được cho phép đúng tên.
 * @param {string} address @param {string} [allowedHost] */
export function targetOf(address, allowedHost = "") {
	const url = new URL(address);
	if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Địa chỉ phải bắt đầu bằng http:// hoặc https://.");
	if (!LOCAL.has(url.hostname) && url.hostname !== allowedHost)
		throw new Error(`${url.hostname} không phải máy này: mỗi câu tốn một lượt AI thật. Muốn chạy thì thêm --cho-phep-may-chu=${url.hostname}`);
	return new URL(url.pathname === "/" ? API : url.pathname, url.origin);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Hỏi một câu: các sự kiện, và thời gian (ms) tới chữ đầu tiên, tới hết. Bị 429 thì đợi rồi hỏi lại, thời gian đợi không tính. */
async function ask(target, question, wait) {
	for (let tries = 0; ; tries++) {
		const from = performance.now();
		const response = await fetch(target, {
			method: "POST",
			headers: { "Content-Type": "application/json", Origin: target.origin },
			body: JSON.stringify({ question }),
			redirect: "manual",
			signal: AbortSignal.timeout(ANSWER_MS),
		});
		if (response.status === 429 && tries < 2) {
			await response.body?.cancel();
			await wait((Number(response.headers.get("retry-after")) || 60) * 1000);
			continue;
		}
		if (response.status !== 200 || !response.body) {
			await response.body?.cancel();
			throw new Error(`cổng trả ${response.status}`);
		}
		const events = [];
		let firstMs = null;
		let rest = "";
		const decoder = new TextDecoder();
		const take = (line) => {
			if (!line.trim()) return;
			const event = JSON.parse(line);
			if (event.type === "text") firstMs ??= performance.now() - from;
			events.push(event);
		};
		for await (const chunk of response.body) {
			const lines = (rest + decoder.decode(chunk, { stream: true })).split("\n");
			rest = lines.pop() ?? "";
			lines.forEach(take);
		}
		take(rest + decoder.decode());
		return { events, firstMs, totalMs: performance.now() - from };
	}
}

/** Mã HTTP cuối cùng của một nguồn; chỉ đi theo chuyển hướng trong cùng trang, không ra máy chủ khác. */
async function statusOf(origin, href) {
	try {
		let url = new URL(href, origin);
		for (let hop = 0; hop < 4; hop++) {
			if (url.origin !== origin) return "ra ngoài trang";
			const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(PAGE_MS) });
			await response.body?.cancel();
			const next = response.headers.get("location");
			if (response.status < 300 || response.status >= 400 || !next) return String(response.status);
			url = new URL(next, url);
		}
		return "chuyển hướng quá nhiều";
	} catch {
		return "không mở được";
	}
}

/** Chấm một câu. `verdict`: "đạt", "trượt", hoặc "chưa kiểm" khi trợ lý nghỉ hay cổng lỗi (không kết luận được gì về câu đó). */
export async function checkQuestion(target, item, wait = sleep) {
	const row = { ...item, verdict: "chưa kiểm", reason: "", answer: "", sources: [], firstMs: null, totalMs: null };
	let got;
	try {
		got = await ask(target, item.question, wait);
	} catch (error) {
		return { ...row, reason: `Không hỏi được: ${error instanceof Error ? error.message : error}` };
	}
	const last = got.events.at(-1);
	Object.assign(row, { firstMs: got.firstMs, totalMs: got.totalMs });
	if (last?.type === "rest") return { ...row, reason: "Trợ lý đang tắt, hết lượt hoặc mô hình không trả lời" };
	if (last?.type === "none") return { ...row, verdict: item.inScope ? "trượt" : "đạt", reason: item.inScope ? "Trợ lý nói chưa tìm thấy câu trả lời" : "Đã từ chối" };
	if (last?.type !== "done") return { ...row, reason: "Luồng trả lời đứt giữa chừng" };

	row.answer = got.events.map((event) => (event.type === "text" ? event.text : "")).join("").trim();
	const listed = got.events.findLast((event) => event.type === "sources")?.sources ?? [];
	const cited = listed.filter((source) => last.cited.includes(source.number));
	row.sources = await Promise.all(cited.map(async ({ title, href }) => ({ title, href, status: await statusOf(target.origin, href) })));
	const broken = row.sources.filter((source) => source.status !== "200");
	const reason = !item.inScope
		? "Câu ngoài phạm vi mà vẫn trả lời"
		: !row.sources.length
			? "Không có nguồn"
			: broken.length
				? `Nguồn không mở được: ${broken.map((source) => `${source.href} (${source.status})`).join(", ")}`
				: !/\p{L}/u.test(row.answer)
					? "Câu trả lời trống"
					: last.cut
						? "Câu trả lời dừng giữa chừng"
						: "";
	return { ...row, verdict: reason ? "trượt" : "đạt", reason: reason || "Có nguồn, mọi nguồn mở được" };
}

export function summaryOf(rows) {
	const count = (inScope, verdict) => rows.filter((row) => row.inScope === inScope && (!verdict || row.verdict === verdict)).length;
	const times = rows.filter((row) => row.verdict !== "chưa kiểm" && row.totalMs !== null).map((row) => row.totalMs).sort((a, b) => a - b);
	const slowest = times.at(-1) ?? null;
	const middle = times.length ? (times[Math.floor((times.length - 1) / 2)] + times[Math.ceil((times.length - 1) / 2)]) / 2 : null;
	const missing = [];
	if (rows.length < WANTED) missing.push(`mới có ${rows.length} câu, tiêu chí là ${WANTED} câu`);
	if (!count(true)) missing.push("chưa có câu trong phạm vi");
	if (!count(false)) missing.push("chưa có câu ngoài phạm vi");
	const failed = rows.filter((row) => row.verdict !== "đạt").length;
	if (failed) missing.push(`${failed} câu trượt hoặc chưa kiểm được`);
	if (slowest !== null && slowest >= OLD_SECONDS * 1000) missing.push(`có câu chậm từ ${OLD_SECONDS} giây trở lên`);
	return { inPass: count(true, "đạt"), inAll: count(true), outPass: count(false, "đạt"), outAll: count(false), middle, slowest, missing, passed: !missing.length };
}

const seconds = (ms) => (ms === null ? "" : (ms / 1000).toFixed(1).replace(".", ","));
const kindOf = (row) => (row.inScope ? "trong" : "ngoài");

export function csvOf(rows) {
	// Ô bắt đầu bằng = + - @ bị Excel hiểu là công thức: thêm dấu nháy đơn ở trước.
	const cell = (value) => `"${String(value).replace(/^(?=[=+\-@\t\r])/, "'").replaceAll('"', '""')}"`;
	const lines = [["STT", "Câu hỏi", "Phạm vi", "Kết quả", "Lý do", "Chữ đầu tiên (giây)", "Trả lời xong (giây)", "Nguồn", "Câu trả lời"]];
	rows.forEach((row, i) => lines.push([i + 1, row.question, kindOf(row), row.verdict, row.reason, seconds(row.firstMs), seconds(row.totalMs), row.sources.map((source) => `${source.href} (${source.status})`).join("\n"), row.answer]));
	return `\uFEFF${lines.map((line) => line.map(cell).join(",")).join("\r\n")}\r\n`;
}

export function markdownOf(rows, { target, when }) {
	const sum = summaryOf(rows);
	const cell = (value) => String(value).replace(/[\\|<>[\]`*_]/g, "\\$&").replace(/\s+/g, " ");
	return [
		"# Nghiệm thu trợ lý hỏi đáp (RV-03.4)",
		"",
		`- Lúc chạy: ${when}`,
		`- Địa chỉ: ${target}`,
		`- Kết luận: **${sum.passed ? "đạt" : "chưa đạt"}**${sum.missing.length ? ` (${sum.missing.join("; ")})` : ""}`,
		`- Câu trong phạm vi có nguồn mở được: ${sum.inPass}/${sum.inAll}`,
		`- Câu ngoài phạm vi bị từ chối: ${sum.outPass}/${sum.outAll}`,
		`- Thời gian một câu: ${sum.middle === null ? "chưa đo được" : `giữa ${seconds(sum.middle)} giây, lâu nhất ${seconds(sum.slowest)} giây (ngày 22/12/2026 là ${OLD_SECONDS} giây)`}`,
		"",
		"Công cụ chỉ kiểm nguồn, việc từ chối và thời gian. Nội dung câu trả lời đúng hay sai do người của chùa đọc và duyệt.",
		"",
		"| STT | Câu hỏi | Phạm vi | Kết quả | Lý do | Xong (giây) | Nguồn | Câu trả lời |",
		"|---|---|---|---|---|---|---|---|",
		...rows.map((row, i) => `| ${i + 1} | ${cell(row.question)} | ${kindOf(row)} | ${row.verdict} | ${cell(row.reason)} | ${seconds(row.totalMs)} | ${row.sources.map((source) => cell(`${source.title}: ${source.href} (${source.status})`)).join("<br>")} | ${cell(row.answer)} |`),
		"",
	].join("\n");
}

/** Chạy cả tệp. Trả mã thoát: 0 đạt, 1 chưa đạt, 2 gọi sai. `wait` để kiểm thử không phải đợi thật. */
export async function main(argv, { wait = sleep, log = console.log } = {}) {
	const options = new Map(argv.map((arg) => /** @type {[string, string]} */ (arg.match(/^--([^=]+)=(.*)$/s)?.slice(1) ?? [arg, ""])));
	const known = ["cau-hoi", "dia-chi", "ra", "nghi", "cho-phep-may-chu"];
	const file = options.get("cau-hoi");
	const gap = Number(options.get("nghi") ?? DEFAULT_GAP_S);
	let target;
	let questions;
	try {
		const strange = [...options.keys()].filter((key) => !known.includes(key));
		if (strange.length) throw new Error(`Không hiểu: ${strange.join(", ")}`);
		if (!file || !options.get("dia-chi")) throw new Error("Cách dùng: node scripts/nghiem-thu-tro-ly.mjs --cau-hoi=<tệp> --dia-chi=http://localhost:3105 [--ra=<thư mục>] [--nghi=<giây>]");
		if (!Number.isFinite(gap) || gap < 0) throw new Error("--nghi phải là số giây.");
		target = targetOf(options.get("dia-chi") ?? "", options.get("cho-phep-may-chu"));
		const read = parseQuestions(readFileSync(file, "utf8"));
		if (read.errors.length) throw new Error(read.errors.join("\n"));
		if (!read.questions.length) throw new Error("Tệp chưa có câu hỏi nào (các dòng VÍ DỤ không được tính).");
		questions = read.questions;
	} catch (error) {
		log(error instanceof Error ? error.message : String(error));
		return 2;
	}
	const rows = [];
	for (const [i, item] of questions.entries()) {
		if (i) await wait(gap * 1000);
		const row = await checkQuestion(target, item, wait);
		rows.push(row);
		log(`${i + 1}/${questions.length} ${row.verdict}: ${row.question} (${row.reason})`);
	}
	const now = new Date();
	const out = path.resolve(options.get("ra") || path.dirname(file));
	mkdirSync(out, { recursive: true });
	const name = path.join(out, `nghiem-thu-tro-ly-${now.toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-")}`);
	writeFileSync(`${name}.csv`, csvOf(rows));
	writeFileSync(`${name}.md`, markdownOf(rows, { target: target.href, when: now.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) }));
	const sum = summaryOf(rows);
	log(`${sum.passed ? "Đạt" : `Chưa đạt: ${sum.missing.join("; ")}`}\n${name}.csv\n${name}.md`);
	return sum.passed ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main(process.argv.slice(2));
