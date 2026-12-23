// RV-33: subtitles for YouTube made from a transcript with time marks.
import { describe, expect, it } from "vitest";
import { srtOf } from "@/libs/eventSeries/srt";

type Cue = { no: number; from: number; to: number; lines: string[] };
const ms = (time: string) => {
	const [, h, m, s, rest] = time.match(/^(\d{2}):([0-5]\d):([0-5]\d),(\d{3})$/)!;
	return ((Number(h) * 60 + Number(m)) * 60 + Number(s)) * 1000 + Number(rest);
};
/** Reads the file back the way a player does, and checks on the way what every file must keep. */
function read(text: string): Cue[] {
	expect(text.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
	expect(text.endsWith("\r\n")).toBe(true);
	const cues = text.trimEnd().split("\r\n\r\n").map((block) => {
		const [no, time, ...lines] = block.split("\r\n");
		const [from, to] = time.split(" --> ");
		return { no: Number(no), from: ms(from), to: ms(to), lines };
	});
	const bad = cues.filter((cue, i) => cue.no !== i + 1 || cue.to <= cue.from || (i > 0 && cue.from < cues[i - 1].to) || cue.lines.length < 1 || cue.lines.length > 2 || cue.lines.some((line) => !line.trim() || line.length > 42 || line.includes("-->")));
	expect(bad).toEqual([]);
	return cues;
}
function made(transcript: string, duration = ""): { cues: Cue[]; note: string } {
	const result = srtOf(transcript, duration);
	if (!result.ok) throw new Error(result.reason);
	const cues = read(result.text);
	expect(cues).toHaveLength(result.cues);
	return { cues, note: result.note };
}
const refused = (transcript: string, duration = "") => {
	const result = srtOf(transcript, duration);
	return result.ok ? "" : result.reason;
};
const words = (cues: Cue[]) => cues.flatMap((cue) => cue.lines).join(" ");
const LONG = "Kính thưa đại chúng, hôm nay chúng ta cùng nhắc lại hạnh hiếu của người con Phật. Hiếu là gốc của muôn hạnh lành, là nền của mọi công đức. Ai còn cha mẹ thì nên biết mình đang có phước lớn.";

describe("srtOf", () => {
	it("writes the exact format", () => {
		expect(srtOf("[00:01] Kính thưa đại chúng.\n[1:02:05] Hiếu là gốc.", "1:02:09")).toEqual({
			ok: true,
			cues: 2,
			note: "",
			text: "1\r\n00:00:01,000 --> 01:02:05,000\r\nKính thưa đại chúng.\r\n\r\n2\r\n01:02:05,000 --> 01:02:09,000\r\nHiếu là gốc.\r\n",
		});
	});
	it("cuts a long paragraph where a sentence or a phrase ends, and loses no word", () => {
		const { cues } = made(`[00:10] ${LONG}`, "00:30");
		expect(cues.length).toBeGreaterThan(2);
		expect(words(cues)).toBe(LONG);
		expect(cues[0].from).toBe(10_000);
		expect(cues.at(-1)!.to).toBe(30_000);
		for (const cue of cues) expect(cue.lines.at(-1)).toMatch(/[.,]$/);
	});
	it("shares the time by the length of the words, without a gap", () => {
		const { cues } = made(`[00:00] ${LONG}`, "01:00");
		cues.slice(1).forEach((cue, i) => expect(cue.from).toBe(cues[i].to));
		const speeds = cues.map((cue) => cue.lines.join(" ").length / (cue.to - cue.from));
		expect(Math.max(...speeds) / Math.min(...speeds)).toBeLessThan(1.05);
	});
	it("a paragraph without a mark shares the time of the marked one before it", () => {
		const { cues } = made("[00:05] Đoạn một.\n\nĐoạn hai không có mốc.\n\n[00:20] Đoạn ba.", "00:25");
		expect(words(cues)).toBe("Đoạn một. Đoạn hai không có mốc. Đoạn ba.");
		expect(cues.at(-1)).toMatchObject({ from: 20_000, to: 25_000, lines: ["Đoạn ba."] });
		expect(cues.at(-2)!.to).toBe(20_000);
	});
	it("words before the first mark run from the start to that mark, or go with it when it is 0:00", () => {
		expect(made("Lời mở đầu.\n\n[00:20] Vào bài.", "00:25").cues[0]).toMatchObject({ from: 0, to: 20_000, lines: ["Lời mở đầu."] });
		const { cues } = made("Lời mở đầu.\n\n[00:00] Vào bài.", "00:25");
		expect(cues).toMatchObject([{ from: 0, to: 25_000, lines: ["Lời mở đầu. Vào bài."] }]);
	});
	it("guesses the end of the last paragraph when the length is not known or ends before the last mark, and says so", () => {
		for (const duration of ["", "45", "00:10", "00:05"]) {
			const { cues, note } = made(`[00:10] ${LONG}`, duration);
			const seconds = (cues.at(-1)!.to - 10_000) / 1000;
			expect(seconds).toBeGreaterThan(8);
			expect(seconds).toBeLessThan(25);
			expect(note).toContain("ước lượng");
		}
		expect(made("[00:10] Lời.", "00:05").note).toContain("00:10");
	});
	it("refuses marks that go back or repeat, naming the mark", () => {
		expect(refused("[00:10] A.\n[05:00] B.\n[04:59] C.", "10:00")).toMatch(/04:59.*05:00/);
		expect(refused("[00:10] A.\n[0:10] B.", "10:00")).toContain("0:10");
	});
	it("refuses a transcript without marks, or without words", () => {
		expect(refused(LONG, "10:00")).toContain("chưa có mốc giờ");
		expect(refused("  \n ", "10:00")).toContain("Chưa có bản chép lời");
	});
	it("many words in one second still go forward; more than a second can hold are refused, naming the mark", () => {
		const { cues } = made(`[00:10] ${`${LONG} `.repeat(100)}\n[00:11] Hết.`, "00:15");
		expect(cues.at(-2)!.to).toBe(11_000);
		expect(refused(`[00:10] ${`${LONG} `.repeat(1000)}\n[00:11] Hết.`, "00:15")).toContain("00:10");
	});
	it("nothing in the words can break the file", () => {
		const { cues } = made(`[00:01] Xem 00:01 --> 00:02 và ---> nữa\u0000\u0085.\n1\n\t2  3\n[00:09] ${"x".repeat(100)}`, "00:20");
		expect(words(cues)).toContain("Xem 00:01 → 00:02 và → nữa");
		expect(cues.flatMap((cue) => cue.lines).join("").replace(/ /g, "")).toContain("x".repeat(100));
	});
	it("does not leave one short word alone in the last subtitle", () => {
		const { cues } = made(`[00:00] ${"lời giảng ".repeat(8)}tu`, "00:20");
		expect(cues.at(-1)!.lines.join(" ").length).toBeGreaterThan(20);
	});
	it("the longest transcript takes a moment, whatever is in it", () => {
		for (const text of ["lời ".repeat(75_000), "x".repeat(299_000), "a. ".repeat(100_000), "[00:01] a\n\n".repeat(1) + "b\n\n".repeat(99_000)]) {
			const started = performance.now();
			made(text.startsWith("[") ? text : `[00:01] ${text}`, "9:59:59");
			expect(performance.now() - started).toBeLessThan(3000);
		}
	});
});

describe("marks that would go into the subtitles as words, or be dropped", () => {
	it("refuses a mark written in a way the transcript does not know, and names it", () => {
		for (const [mark, line] of [["61:30", "[61:30] Hai."], ["75:30", "75:30 Hai."], ["00:01.500", "[00:01.500] Hai."], ["00:00:01,000", "00:00:01,000 --> 00:00:05,000"]]) {
			const made = srtOf(`[00:00] Một.\n${line}`, "1:20:00");
			expect(made, line).toEqual({ ok: false, reason: expect.stringContaining(`Mốc [${mark}] chưa đúng dạng`) });
		}
	});
	it("refuses a mark cut off from its words by an empty line; a closing mark, a mark above its words and a time inside a sentence are fine", () => {
		expect(srtOf("[00:01] Một.\n[00:05]\n\nHai.", "00:10")).toEqual({ ok: false, reason: expect.stringContaining("Mốc [00:05] đứng một mình") });
		for (const text of ["[00:01] Một.\n[00:05]\nHai.", "[00:01] Một.\n\n[00:09]\n", "[00:01] Hẹn lúc [75:30] nhé."]) expect(srtOf(text, "00:10").ok, text).toBe(true);
	});
	it("makes the file but says so when the words cannot be read in their time", () => {
		const made = srtOf(`[00:01] ${"một hai ba bốn ".repeat(40)}\n[00:02] Hết.`, "00:10");
		expect(made).toMatchObject({ ok: true, note: expect.stringContaining("Đoạn ở mốc [00:01] có quá nhiều chữ") });
	});
});
