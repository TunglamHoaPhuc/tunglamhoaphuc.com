// Công cụ nghiệm thu trợ lý (scripts/nghiem-thu-tro-ly.mjs) với một máy chủ giả trên máy: không gọi AI, không ra mạng.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { checkQuestion, csvOf, main, markdownOf, OLD_SECONDS, parseQuestions, summaryOf, targetOf } from "../../scripts/nghiem-thu-tro-ly.mjs";
import type { AssistantEvent } from "@/lib/tro-ly/events";

const source = (number: number, href: string) => ({ number, title: `Bài ${number}`, href, section: "", date: "" });
const answer = (href: string, over: { cited?: number[]; cut?: boolean; text?: string } = {}): AssistantEvent[] => [
	{ type: "sources", sources: [source(1, href), source(2, "/khong-dan")] },
	{ type: "text", text: over.text ?? "[1] Câu trả lời " },
	{ type: "done", cited: over.cited ?? [1], cut: over.cut ?? false },
];
const ANSWERS: Record<string, AssistantEvent[]> = {
	"tốt": answer("/co"),
	"chuyển": answer("/chuyen"),
	"hỏng": answer("/mat"),
	"ra ngoài": answer("/ra-ngoai"),
	"không dẫn": answer("/co", { cited: [] }),
	"trống": answer("/co", { text: "[1]" }),
	"cụt": answer("/co", { cut: true }),
	"từ chối": [{ type: "none", sources: [] }],
	"nghỉ": [{ type: "rest", sources: [] }],
	"đứt": [{ type: "sources", sources: [] }],
};

async function fake(t: TestContext) {
	const seen: string[] = [];
	let busy = 0;
	const bodyOf = async (request: IncomingMessage) => {
		let text = "";
		for await (const chunk of request) text += chunk;
		return JSON.parse(text) as { question: string };
	};
	const server = createServer(async (request, response) => {
		seen.push(`${request.method} ${request.url}`);
		if (request.method === "POST") {
			const { question } = await bodyOf(request);
			if (request.headers.origin !== `http://${request.headers.host}`) return response.writeHead(403).end();
			if (question === "bận" && busy++ === 0) return response.writeHead(429, { "Retry-After": "7" }).end();
			const events = question === "bận" ? answer("/co") : ANSWERS[question];
			if (!events) return response.writeHead(500).end();
			// Cắt giữa byte của chữ có dấu, dòng cuối không xuống dòng.
			const bytes = Buffer.from(events.map((event) => JSON.stringify(event)).join("\n"));
			response.write(bytes.subarray(0, bytes.length - 40));
			return response.end(bytes.subarray(bytes.length - 40));
		}
		if (request.url === "/co") return response.writeHead(200).end("ok");
		if (request.url === "/chuyen") return response.writeHead(301, { Location: "/co" }).end();
		if (request.url === "/ra-ngoai") return response.writeHead(302, { Location: "http://khac.invalid/" }).end();
		response.writeHead(404).end();
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	t.after(() => server.close());
	const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	return { base, seen, target: targetOf(base) };
}

test("tệp câu hỏi: bỏ tiêu đề, dòng trống và dòng ví dụ; loại sai thì báo đúng dòng; tệp mẫu không có câu nào được tính", () => {
	const { questions, errors } = parseQuestions("\uFEFFCâu hỏi | Loại\r\n\r\nVÍ DỤ: a b? | trong\nĂn chay | là gì? | trong\nGiá vàng?\tNgoài phạm vi\nThiếu loại\nSai | khác\n");
	assert.deepEqual(questions, [{ question: "Ăn chay | là gì?", inScope: true }, { question: "Giá vàng?", inScope: false }]);
	assert.deepEqual(errors.map((line) => line.slice(0, 6)), ["Dòng 6", "Dòng 7"]);
	assert.equal(parseQuestions(`${"x".repeat(201)} | trong`).errors.length, 1);
	const sample = readFileSync("scripts/nghiem-thu-tro-ly.mau.txt", "utf8");
	assert.deepEqual(parseQuestions(sample), { questions: [], errors: [] });
	assert.equal(sample.trim().split("\n").length, 3, "chỉ tiêu đề và hai dòng ví dụ");
});

test("chỉ chạy với máy này; máy khác phải được cho phép đúng tên", () => {
	assert.equal(targetOf("http://localhost:3105").href, "http://localhost:3105/api/public/tro-ly");
	assert.equal(targetOf("http://[::1]:3105/api/public/tro-ly").pathname, "/api/public/tro-ly");
	for (const [address, allowed] of [["https://www.example.test"], ["https://localhost.example.test"], ["https://www.example.test", "v3.example.test"], ["http://localhost@example.test"], ["file:///c:/x"]]) assert.throws(() => targetOf(address, allowed), /không phải máy này|phải bắt đầu/, address);
	assert.equal(targetOf("https://v3.example.test", "v3.example.test").origin, "https://v3.example.test");
});

test("chấm từng câu: nguồn phải có và mở được, câu ngoài phạm vi phải bị từ chối, trợ lý nghỉ thì chưa kết luận", async (t) => {
	const { target, seen } = await fake(t);
	const verdict = async (question: string, inScope: boolean) => (await checkQuestion(target, { question, inScope })).verdict;
	for (const [question, inScope, expected] of [
		["tốt", true, "đạt"], ["chuyển", true, "đạt"], ["hỏng", true, "trượt"], ["ra ngoài", true, "trượt"], ["không dẫn", true, "trượt"], ["trống", true, "trượt"], ["cụt", true, "trượt"], ["từ chối", true, "trượt"],
		["từ chối", false, "đạt"], ["tốt", false, "trượt"], ["nghỉ", true, "chưa kiểm"], ["nghỉ", false, "chưa kiểm"], ["đứt", true, "chưa kiểm"], ["lỗi 500", false, "chưa kiểm"],
	] as const) assert.equal(await verdict(question, inScope), expected, `${question} (${inScope ? "trong" : "ngoài"})`);
	assert.ok(!seen.includes("GET /khong-dan"), "chỉ mở các nguồn được dẫn");
	const row = await checkQuestion(target, { question: "tốt", inScope: true });
	assert.equal(row.answer, "[1] Câu trả lời");
	assert.deepEqual(row.sources, [{ title: "Bài 1", href: "/co", status: "200" }]);
	assert.ok(row.firstMs !== null && row.totalMs !== null && row.firstMs <= row.totalMs);
});

test("hỏi quá nhanh (429): đợi đúng thời gian cổng báo rồi hỏi lại", async (t) => {
	const { target } = await fake(t);
	const waits: number[] = [];
	const row = await checkQuestion(target, { question: "bận", inScope: true }, async (ms: number) => void waits.push(ms));
	assert.equal(row.verdict, "đạt");
	assert.deepEqual(waits, [7000]);
});

test("kết luận: chỉ đạt khi đủ 30 câu, có cả hai loại, mọi câu đạt và không chậm như trước", () => {
	const row = (over = {}) => ({ question: "?", inScope: true, verdict: "đạt", reason: "", answer: "", sources: [], firstMs: 500, totalMs: 2000, ...over });
	const good = [...Array.from({ length: 24 }, () => row()), ...Array.from({ length: 6 }, () => row({ inScope: false, totalMs: 100 }))];
	assert.deepEqual([summaryOf(good).passed, summaryOf(good).middle, summaryOf(good).slowest], [true, 2000, 2000]);
	for (const bad of [good.slice(1), good.map((item) => ({ ...item, inScope: true })), [...good, row({ verdict: "trượt" })], [...good, row({ verdict: "chưa kiểm" })], [...good, row({ totalMs: OLD_SECONDS * 1000 })]]) assert.equal(summaryOf(bad).passed, false);
	const strange = [row({ question: "=1+1", answer: 'a "b" | <b>c</b>\nd', sources: [{ title: "[x](y)", href: "/co", status: "200" }] })];
	assert.match(csvOf(strange), /^\uFEFF"STT"/);
	assert.match(csvOf(strange), /"'=1\+1".*"a ""b"" \| <b>c<\/b>\nd"/);
	const table = markdownOf(strange, { target: "http://localhost/", when: "" }).trim().split("\n").at(-1) ?? "";
	assert.equal(table.match(/(?<!\\)\|/g)?.length, 9, "một dòng, đủ tám cột");
	assert.ok(!table.includes("<b>"));
});

test("chạy cả tệp: nghỉ giữa hai câu, ghi CSV và Markdown, mã thoát nói đúng kết quả", async (t) => {
	const { base, seen } = await fake(t);
	const dir = mkdtempSync(path.join(tmpdir(), "tro-ly-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	const file = path.join(dir, "cau-hoi.txt");
	writeFileSync(file, "Câu hỏi | Loại\ntốt | trong\ntừ chối | ngoài\n");
	const waits: number[] = [];
	const lines: string[] = [];
	const io = { wait: async (ms: number) => void waits.push(ms), log: (line: string) => void lines.push(line) };
	assert.equal(await main([`--cau-hoi=${file}`, `--dia-chi=${base}`, `--ra=${path.join(dir, "ra")}`], io), 1, "hai câu thì chưa đủ 30");
	assert.deepEqual(waits, [16_000]);
	const out = readdirSync(path.join(dir, "ra"));
	assert.deepEqual(out.map((name) => path.extname(name)).sort(), [".csv", ".md"]);
	const report = readFileSync(path.join(dir, "ra", out.find((name) => name.endsWith(".md")) as string), "utf8");
	assert.match(report, /có nguồn mở được: 1\/1/);
	assert.match(report, /bị từ chối: 1\/1/);
	assert.match(report, /mới có 2 câu/);

	const before = seen.length;
	assert.equal(await main([`--cau-hoi=${file}`, "--dia-chi=https://www.example.test"], io), 2);
	assert.equal(await main(["--cau-hoi=scripts/nghiem-thu-tro-ly.mau.txt", `--dia-chi=${base}`], io), 2);
	assert.equal(await main([`--cau-hoi=${file}`, `--dia-chi=${base}`, "--la=1"], io), 2);
	assert.equal(seen.length, before, "gọi sai thì không hỏi câu nào");
});
