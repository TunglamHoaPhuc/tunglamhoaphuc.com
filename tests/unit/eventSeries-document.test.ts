// The document of a holding (RV-33): what may be saved, how what is stored is read back, and the words made from it.
import { describe, expect, it } from "vitest";
import { dateRange, emptyDoc, emptyTalk, eventDocSchema, hashtagOf, isDay, MAX_TALKS, publicPath, readEventDoc, secondsOf, shareText, transcriptParts, type EventDoc } from "../../src/libs/eventSeries/document";

const doc = (over: Partial<EventDoc> = {}): EventDoc => ({ ...emptyDoc("Vu Lan 2026", "2026-08-14", "2026-08-16"), ...over });
const errors = (value: unknown) => {
	const result = eventDocSchema.safeParse(value);
	return result.success ? [] : result.error.issues.map((issue) => issue.path.join("."));
};

describe("eventDocSchema", () => {
	it("takes an empty holding and fills in what is left out", () => {
		expect(eventDocSchema.parse({ title: " Vu Lan ", startDate: "2026-08-14", endDate: "2026-08-14" })).toEqual(emptyDoc("Vu Lan", "2026-08-14"));
	});

	it("names the field of each mistake", () => {
		expect(errors(doc({ title: " " }))).toEqual(["title"]);
		expect(errors(doc({ startDate: "2026-02-31" }))).toContain("startDate");
		expect(errors(doc({ endDate: "2026-08-13" }))).toEqual(["endDate"]);
		expect(errors(doc({ sessions: [{ label: "", date: "2026-08-20", start: "08:00", end: "" }] }))).toEqual(["sessions.0.date"]);
		expect(errors(doc({ sessions: [{ label: "", date: "2026-08-14", start: "10:00", end: "09:00" }] }))).toEqual(["sessions.0.end"]);
		expect(errors(doc({ talks: [emptyTalk("a"), emptyTalk("a")] }))).toEqual(["talks"]);
		expect(errors(doc({ talks: Array.from({ length: MAX_TALKS + 1 }, (_, i) => emptyTalk(`t${i}`)) }))).toEqual(["talks"]);
		expect(errors(doc({ talks: [{ ...emptyTalk("a"), audioUrl: "javascript:alert(1)" }] }))).toEqual(["talks.0.audioUrl"]);
		expect(errors(doc({ talks: [{ ...emptyTalk("a"), points: ["1", "2", "3", "4", "5", "6"] }] }))).toEqual(["talks.0.points"]);
		expect(errors(doc({ gallery: [{ mediaId: "m", title: "", caption: "" }, { mediaId: "m", title: "", caption: "" }] }))).toEqual(["gallery"]);
		expect(errors(doc({ linked: [{ type: "event", id: "a" }, { type: "event", id: "b" }] }))).toEqual(["linked"]);
	});
});

describe("readEventDoc", () => {
	it("gives back what the schema stored", () => {
		const saved = eventDocSchema.parse(doc({ talks: [{ ...emptyTalk("a"), points: ["Một"], quotes: [{ text: "Lời", time: "01:00" }] }], linked: [{ type: "post", id: "p" }] }));
		expect(readEventDoc(JSON.stringify(saved))).toEqual(saved);
		expect(readEventDoc(saved)).toEqual(saved);
	});

	it("never fails: junk is null, a wrong part is left empty", () => {
		for (const junk of [null, "", "{", "[]", 7, {}, { title: "A" }, { title: "A", startDate: "2026-02-31" }]) expect(readEventDoc(junk)).toBeNull();
		const read = readEventDoc({ title: "A", startDate: "2026-08-14", endDate: "2020-01-01", talks: [null, { key: "a", audioUrl: "javascript:x", clips: [{ youtubeId: "no" }] }], sessions: "x", gallery: [{}], linked: [{ type: "user", id: "1" }] })!;
		expect(read.endDate).toBe("2026-08-14");
		expect(read.talks).toEqual([emptyTalk("a")]);
		expect([read.sessions, read.gallery, read.linked]).toEqual([[], [], []]);
	});
});

describe("words made from it", () => {
	it("splits a transcript at its time marks and blank lines", () => {
		expect(transcriptParts("Mở đầu\ntiếp\n\n[01:05] Một\nhai\n(1:00:00) - Ba\n2:30 Bốn\n\n\nHết")).toEqual([
			{ seconds: null, mark: "", text: "Mở đầu tiếp" },
			{ seconds: 65, mark: "01:05", text: "Một hai" },
			{ seconds: 3600, mark: "1:00:00", text: "Ba" },
			{ seconds: 150, mark: "2:30", text: "Bốn" },
			{ seconds: null, mark: "", text: "Hết" },
		]);
		expect(transcriptParts("")).toEqual([]);
		expect(secondsOf("99")).toBeNull();
	});

	it("writes dates, hashtags, addresses and the text to share", () => {
		expect([isDay("2026-02-28"), isDay("2026-02-29"), isDay("28/02/2026")]).toEqual([true, false, false]);
		expect(dateRange(doc())).toBe("14/08/2026 – 16/08/2026");
		expect(dateRange(doc({ endDate: "2026-08-14" }))).toBe("14/08/2026");
		expect([hashtagOf("Vu Lan 2026"), hashtagOf("Đức Phật A Di Đà"), hashtagOf("!!")]).toEqual(["#VuLan2026", "#DucPhatADiDa", ""]);
		expect([publicPath("vu-lan"), publicPath("vu-lan", "2026")]).toEqual(["/khoa-tu/vu-lan", "/khoa-tu/vu-lan/2026"]);
		expect(shareText(doc({ location: "Chánh điện", tags: ["Vu Lan"], talks: [{ ...emptyTalk("a"), points: ["Một", "Hai"] }] }), "https://x.vn/a")).toBe(
			"Vu Lan 2026\n\n14/08/2026 – 16/08/2026 · Chánh điện\n\n1. Một\n2. Hai\n\nhttps://x.vn/a\n\n#VuLan",
		);
	});
});

describe("hostile and odd input", () => {
	it("reads a line of blanks cut by U+2028 at once, and keeps its time mark", () => {
		const started = performance.now();
		expect(transcriptParts(`1:00${" ".repeat(200_000)}a\u2028b`)[0]).toMatchObject({ seconds: 60, mark: "1:00", text: "a b" });
		expect(performance.now() - started).toBeLessThan(1000);
	});
	it("takes no sound address that climbs out of its folder", () => {
		const doc = (audioUrl: string) => ({ ...emptyDoc("Kỳ", "2026-08-27"), talks: [{ ...emptyTalk("a"), audioUrl }] });
		expect(eventDocSchema.safeParse(doc("/anh-goc/audio/2026/a.mp3")).success).toBe(true);
		expect(eventDocSchema.safeParse(doc("/anh-goc/../api/x")).success).toBe(false);
	});
	it("reads a transcript of one-word lines without slowing down by its length", () => {
		const started = performance.now();
		const parts = transcriptParts("a\n".repeat(150_000));
		expect(performance.now() - started).toBeLessThan(1000);
		expect(parts).toHaveLength(1);
		expect(parts[0].text).toHaveLength(299_999);
	});
});
