// RV-33: the whole talk on YouTube in the form: what is pasted, what is saved, and what must never be lost.
import { describe, expect, it } from "vitest";
import { blankTalk, checkForm, clipOf, placeOf, readCopy, sameDoc, screenOrder, stageReport, toSend, typedVideo, videoText, withVideo } from "@/components/admin/event-series/logic";
import { emptyDoc, emptyTalk, readEventDoc, type EventDoc } from "@/libs/eventSeries/document";

const doc = (videoId: string, change = {}): EventDoc => ({ ...emptyDoc("Vu Lan 2026", "2026-08-27"), talks: [{ ...emptyTalk("a"), videoId, ...change }] });

describe("the video of a whole talk", () => {
	it("takes any address of YouTube and keeps its code", () => {
		for (const url of ["https://youtu.be/abcdefghijk?si=x", "https://www.youtube.com/watch?v=abcdefghijk&t=3", "https://m.youtube.com/watch?app=desktop&v=abcdefghijk", "https://www.youtube.com/live/abcdefghijk", "https://www.youtube.com/embed/abcdefghijk", " https://studio.youtube.com/video/abcdefghijk/edit "]) expect(withVideo(url), url).toBe("abcdefghijk");
		expect(clipOf("abcdefghijk")).toBeNull();
	});
	it("a text that is no such address stays as typed and is refused, never saved as empty or as a code", () => {
		// the last one has the eleven letters of a code
		for (const typed of ["https://youtu.be/abc", "https://vimeo.com/123", "video hôm qua ", "hoangphap12"]) {
			const held = withVideo(typed);
			expect(videoText(held)).toBe(typed);
			const form = doc(held);
			expect(blankTalk(form.talks[0])).toBe(false);
			expect(sameDoc(form, doc(""))).toBe(false);
			expect(checkForm(form)).toEqual({ "talks.0.videoId": expect.stringContaining("Chưa nhận ra đường dẫn YouTube") });
		}
		expect([withVideo(""), withVideo("  "), videoText("abcdefghijk"), videoText("")]).toEqual(["", "", "", ""]);
	});
	it("a whole address still in the box is sent as its code, though the box was never left", () => {
		const form = doc(typedVideo("https://youtu.be/abcdefghijk"));
		expect(videoText(form.talks[0].videoId)).toBe("https://youtu.be/abcdefghijk");
		expect(toSend(form).doc.talks[0].videoId).toBe("abcdefghijk");
		expect(checkForm(form)).toEqual({});
		expect(typedVideo("  ")).toBe("");
	});
	it("a talk with only a video is sent", () => {
		const form = doc("abcdefghijk");
		expect(toSend(form).doc.talks).toHaveLength(1);
		expect(checkForm(form)).toEqual({});
		expect(blankTalk(emptyTalk("a"))).toBe(true);
	});
	it("its error is found in the talk, between the sound and the transcript", () => {
		expect(placeOf("talks.1.videoId")).toEqual({ place: "trong", label: "Trong khóa tu, bài 2" });
		expect(["talks.0.transcript", "talks.0.videoId", "talks.0.duration"].sort(screenOrder)).toEqual(["talks.0.duration", "talks.0.videoId", "talks.0.transcript"]);
	});
	it("is not asked for in the list of what is missing", () => {
		expect(stageReport(doc("", { title: "T" }), "trong").missing.map((item) => item.path)).not.toContain("talks.0.videoId");
	});
	it("a copy kept in the browser before this field existed is read as having no video, and differs in nothing else", () => {
		const old = JSON.parse(JSON.stringify(doc("", { title: "T" })), (key, value) => (key === "videoId" ? undefined : value)) as EventDoc;
		expect(old.talks[0]).not.toHaveProperty("videoId");
		const copy = readCopy({ getItem: () => JSON.stringify({ base: old, doc: old, savedAt: 1 }), setItem: () => {}, removeItem: () => {} }, "i")!;
		expect(sameDoc(copy.doc, readEventDoc(old)!)).toBe(true);
		expect(copy.base.talks[0].videoId).toBe("");
	});
});
