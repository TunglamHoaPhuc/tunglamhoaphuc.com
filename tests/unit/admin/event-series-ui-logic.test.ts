// RV-33: the pure parts of the "Dòng sự kiện và khóa tu" screens.
import { describe, expect, it } from "vitest";
import type { InstanceRow } from "@/admin/eventSeries/types";
import { byYear, changedKeys, checkForm, clearCopy, clipOf, facebookShareUrl, hasContent, lastDayLike, mergeDocs, nextError, publishLacks, publishWarnings, putBack, screenOrder, targetNote, newTalkKey, nextStep, placeOf, pointBoxes, publishPlan, readCopy, sameDoc, serverErrors, stageReport, toSend, withEndDate, withStartDate, withSuggested, withTags, writeCopy } from "@/components/admin/event-series/logic";
import { emptyDoc, emptyTalk, type EventDoc } from "@/libs/eventSeries/document";

const doc = (change: Partial<EventDoc> = {}): EventDoc => ({ ...emptyDoc("Vu Lan 2026", "2026-08-27", "2026-08-28"), ...change });
const talk = (key: string, change = {}) => ({ ...emptyTalk(key), ...change });

describe("toSend and checkForm", () => {
	it("leaves out wholly empty rows and an editor's empty paragraph", () => {
		const form = doc({
			introHtml: "<p></p>",
			newsHtml: "<p>&nbsp;</p>",
			sessions: [{ label: "", date: "2026-08-27", start: "", end: "" }, { label: "Khai khóa", date: "2026-08-27", start: "08:00", end: "" }],
			talks: [talk("a"), talk("b", { title: "Hiếu đạo", points: ["", "Ý hai", " "], quotes: [{ text: "", time: "" }] })],
		});
		const sent = toSend(form).doc;
		expect(sent.sessions).toHaveLength(1);
		expect(sent.talks.map((one) => one.key)).toEqual(["b"]);
		expect(sent.talks[0].points).toEqual(["Ý hai"]);
		expect(sent.talks[0].quotes).toEqual([]);
		expect([sent.introHtml, sent.newsHtml]).toEqual(["", ""]);
		expect(checkForm(form)).toEqual({});
		expect(sameDoc(form, { ...form, talks: [form.talks[1]] })).toBe(true);
	});
	it("names an error by the row on screen, not by the row that was sent", () => {
		const form = doc({
			sessions: [{ label: "", date: "2026-08-27", start: "", end: "" }, { label: "Khai khóa", date: "2026-08-27", start: "", end: "" }],
			talks: [talk("a"), talk("b", { title: "Hiếu đạo", duration: "chín mươi phút", quotes: [{ text: "", time: "" }, { text: "Lời", time: "xx" }] })],
		});
		expect(Object.keys(checkForm(form)).sort()).toEqual(["sessions.1.start", "talks.1.duration", "talks.1.quotes.1.time"]);
		expect(serverErrors({ "doc.talks.0.title": "x", slug: "y" }, toSend(form).path)).toEqual({ "talks.1.title": "x", slug: "y" });
	});
	it("keeps a picture-only body", () => {
		expect(hasContent('<p><img src="/anh-goc/a.webp"></p>')).toBe(true);
		expect(hasContent("<p> </p><p><br></p>")).toBe(false);
	});
	it("says where an error is", () => {
		expect(placeOf("talks.1.title")).toEqual({ place: "trong", label: "Trong khóa tu, bài 2" });
		expect(placeOf("sessions.0.start").label).toBe("Trước khóa tu, buổi 1");
		expect(placeOf("newsHtml")).toEqual({ place: "sau", label: "Sau khóa tu" });
		expect(placeOf("version").place).toBe("duyet");
		// the row inside the talk too: a talk may have ten quotes
		expect(placeOf("talks.0.quotes.1.time").label).toBe("Trong khóa tu, bài 1, lời trích 2");
		expect(placeOf("talks.2.points.4").label).toBe("Trong khóa tu, bài 3, ý 5");
		expect(placeOf("talks.0.clips.0.title").label).toBe("Trong khóa tu, bài 1, clip 1");
	});
	it("says how to put a wrong value right, without the words of a programmer", () => {
		const errors = checkForm(doc({ talks: [talk("a", { title: "T", audioUrl: "bai.mp3", duration: "45", quotes: [{ text: "Lời", time: "12" }] })] }));
		expect(errors).toEqual({
			"talks.0.audioUrl": "Địa chỉ tệp chưa đúng. Hãy tải tệp lên bằng nút ở trên, hoặc dán địa chỉ bắt đầu bằng https://.",
			"talks.0.duration": "Ghi thời lượng theo phút và giây, ví dụ 45:30 hoặc 1:05:30.",
			"talks.0.quotes.0.time": "Ghi mốc giờ theo phút và giây, ví dụ 12:30.",
		});
	});
	it("walks through the errors down the screen, then starts again", () => {
		const paths = ["talks.10.title", "endDate", "talks.2.quotes.1.time", "sessions.0.start", "talks.2.title", "slug"];
		expect([...paths].sort(screenOrder)).toEqual(["endDate", "slug", "sessions.0.start", "talks.2.title", "talks.2.quotes.1.time", "talks.10.title"]);
		expect(nextError(paths, "")).toBe("endDate");
		expect(nextError(paths, "sessions.0.start")).toBe("talks.2.title");
		// the last one was put right meanwhile: the walk goes on from where it was
		expect(nextError(["endDate", "talks.10.title"], "talks.2.title")).toBe("talks.10.title");
		expect(nextError(paths, "talks.10.title")).toBe("endDate");
		expect(nextError([], "x")).toBeNull();
	});
	it("puts a removed row back where it was, or last when the list got shorter", () => {
		expect(putBack(["a", "c"], 1, "b")).toEqual(["a", "b", "c"]);
		expect(putBack(["a"], 5, "b")).toEqual(["a", "b"]);
	});
});

describe("dates", () => {
	it("a one-day holding moves whole, a longer one only keeps its end after its start", () => {
		const one = doc({ endDate: "2026-08-27", sessions: [{ label: "", date: "2026-08-27", start: "08:00", end: "" }] });
		expect(withStartDate(one, "2026-09-01")).toMatchObject({ startDate: "2026-09-01", endDate: "2026-09-01", sessions: [{ date: "2026-09-01" }] });
		expect(withStartDate(doc(), "2026-08-26")).toMatchObject({ startDate: "2026-08-26", endDate: "2026-08-28" });
		expect(withStartDate(doc(), "2026-09-05")).toMatchObject({ endDate: "2026-09-05" });
		expect(lastDayLike("2027-08-16", { startDate: "2026-08-27", endDate: "2026-08-28" })).toBe("2027-08-17");
		expect(lastDayLike("2027-08-16", undefined)).toBe("2027-08-16");
		expect(withEndDate({ ...doc(), sessions: [{ label: "", date: "2026-08-28", start: "08:00", end: "" }] }, "2026-08-27").sessions[0].date).toBe("2026-08-27");
	});
});

describe("what is missing and what comes next", () => {
	const announced = doc({ eventCategoryId: "c", location: "Chùa", description: "Mời", coverMediaId: "m", sessions: [{ label: "", date: "2026-08-27", start: "08:00", end: "" }] });
	const full = { ...announced, talks: [talk("a", { title: "T", speaker: "S", audioUrl: "https://x/a.mp3", points: ["1"], transcript: "lời" })], newsHtml: "<p>Tin</p>", newsCategoryId: "n", gallery: [{ mediaId: "m", title: "", caption: "" }] };
	it("tells empty, partial and done apart", () => {
		expect(stageReport(doc(), "truoc")).toMatchObject({ state: "empty" });
		expect(stageReport(doc({ location: "Chùa" }), "truoc").state).toBe("partial");
		expect(stageReport(announced, "truoc")).toEqual({ state: "done", missing: [] });
		expect(stageReport(doc(), "trong").missing).toEqual([{ text: "Thêm bài pháp thoại", path: "talks", name: "bài pháp thoại", must: true }]);
		// an empty talk is ready on screen: the way leads into it, not to a button that would add a second one
		expect(stageReport(doc({ talks: [talk("a")] }), "trong").missing).toMatchObject([{ text: "Nhập tên bài pháp thoại", path: "talks.0.title" }]);
		expect(stageReport(doc({ sessions: [{ label: "", date: "2026-08-27", start: "", end: "" }] }), "truoc").missing.find((m) => m.name === "giờ")?.path).toBe("sessions.0.start");
		expect(stageReport(full, "trong").state).toBe("done");
		expect(stageReport(full, "sau").state).toBe("done");
	});
	it("does not ask the kind of an event that was there already, and names the talk when there are several", () => {
		expect(stageReport(doc({ linked: [{ type: "event", id: "e" }] }), "truoc").missing.map((m) => m.path)).not.toContain("eventCategoryId");
		const two = doc({ talks: [talk("x"), talk("a", { title: "A" }), talk("b", { audioUrl: "https://x/b.mp3" })] });
		expect(stageReport(two, "trong").missing[0]).toMatchObject({ text: "Bài 1: tải tệp âm thanh", path: "talks.1.audioUrl" });
	});
	it("tells what is needed from what is only good to have", () => {
		const must = (form: EventDoc, stage: "truoc" | "trong" | "sau") => stageReport(form, stage).missing.filter((m) => m.must).map((m) => m.name);
		expect(must(doc(), "truoc")).toEqual(["địa điểm", "thông báo", "giờ"]);
		const plain = { ...announced, coverMediaId: null, eventCategoryId: null };
		expect(stageReport(plain, "truoc")).toMatchObject({ state: "ready", missing: [{ name: "loại sự kiện", must: false }, { name: "ảnh bìa", must: false }] });
		expect(must(doc({ talks: [talk("a", { transcript: "lời" })] }), "trong")).toEqual(["tên bài", "tệp âm thanh"]);
		expect(must(doc(), "sau")).toEqual(["bài tin hoặc ảnh"]);
		// pictures alone are enough for the news place, but it needs its category
		expect(must(doc({ gallery: full.gallery }), "sau")).toEqual(["chuyên mục bài tin"]);
	});
	it("follows the calendar", () => {
		const now = { dirty: false, status: "draft", hasChanges: true } as const;
		expect(nextStep(doc(), { ...now, today: "2026-08-01" })).toMatchObject({ place: "truoc", path: "location" });
		expect(nextStep(announced, { ...now, today: "2026-08-01" })).toMatchObject({ place: "duyet" });
		expect(nextStep(announced, { ...now, today: "2026-08-27" })).toMatchObject({ place: "trong", path: "talks" });
		expect(nextStep(doc(), { ...now, today: "2026-08-29" })).toMatchObject({ place: "trong" });
		// what is only good to have never stands before the publishing: it is named beside it
		const thin = { ...full, coverMediaId: null, talks: [talk("a", { title: "T", audioUrl: "https://x/a.mp3" })], gallery: [] };
		expect(nextStep(thin, { ...now, today: "2026-08-29" })).toMatchObject({ place: "duyet", text: expect.stringContaining("Xuất bản"), later: ["người giảng", "5 ý tóm tắt", "bản chép lời", "ảnh trong album", "ảnh bìa"] });
		expect(nextStep(thin, { ...now, today: "2026-08-01" }).later).toEqual(["ảnh bìa"]);
		expect(nextStep(full, { today: "2026-08-29", dirty: false, status: "published", hasChanges: false }).text).toBe("");
		expect(nextStep(full, { today: "2026-08-29", dirty: true, status: "published", hasChanges: false }).text).toContain("Xuất bản lại");
	});
	it("says before publishing what goes where", () => {
		expect(publishPlan(doc()).map((line) => line.made)).toEqual([true, false, false, true]);
		// an empty holding is not promised hours, a place and words it does not have
		expect(publishPlan(doc())[0]).toMatchObject({ text: "Một sự kiện chỉ có ngày.", missing: "Còn thiếu: địa điểm, thông báo, giờ." });
		expect(publishPlan(doc())[3].text).toBe("Mới có tên kỳ và ngày. Nằm trong dòng thời gian qua các năm.");
		expect(publishPlan(doc({ location: "Chùa" }))[0]).toMatchObject({ text: "Một sự kiện với ngày và địa điểm.", missing: "Còn thiếu: thông báo, giờ." });
		expect(publishPlan(full)[0]).toMatchObject({ text: "Một sự kiện với ngày, giờ, địa điểm và thông báo.", missing: "" });
		expect(publishPlan(full)[3].text).toBe("Gồm thông báo, 1 bài pháp thoại, bài tin và album 1 ảnh. Nằm trong dòng thời gian qua các năm.");
		expect(publishPlan({ ...full, newsCategoryId: null })[1].missing).toBe("Còn thiếu: chuyên mục bài tin.");
		// the event that was there already has its own hours
		expect(publishPlan(doc({ linked: [{ type: "event", id: "e" }] }))[0].missing).toBe("");
		expect(publishLacks(doc()).map((m) => m.name)).toEqual(["địa điểm", "thông báo", "giờ"]);
		expect(publishLacks(doc({ linked: [{ type: "event", id: "e" }] })).map((m) => m.name)).toEqual(["địa điểm", "thông báo"]);
		expect(publishLacks(announced)).toEqual([]);
		expect(publishPlan(full)[1].text).toBe("Một bài gồm bài tin và album 1 ảnh.");
		expect(publishPlan({ ...full, talks: [...full.talks, talk("b", { title: "B" })] })[2].text).toBe("1 bài Pháp Âm. 1 bài chưa có âm thanh chỉ hiện ở trang của kỳ.");
	});
});

describe("two editors", () => {
	it("joins different parts and names the parts both changed", () => {
		const base = doc();
		const mine = { ...base, location: "Chính điện", description: "Của tôi" };
		const theirs = { ...base, description: "Của người kia", tags: ["Vu Lan"] };
		const merged = mergeDocs(base, mine, theirs);
		expect(merged.doc).toMatchObject({ location: "Chính điện", description: "Của tôi", tags: ["Vu Lan"] });
		expect(merged.both).toEqual(["description"]);
		expect(mergeDocs(base, mine, { ...mine }).both).toEqual([]);
		// the server trims and cleans what it stores: that is nobody's change
		const sent = { ...base, description: "Mời " };
		const held = { ...base, description: "Mời" };
		expect(mergeDocs(sent, { ...sent, description: "Mời về chùa" }, { ...held, location: "Sân" }, held)).toMatchObject({ both: [], doc: { description: "Mời về chùa", location: "Sân" } });
		expect(changedKeys(base, theirs)).toEqual(["description", "tags"]);
	});
});

describe("the copy in the browser", () => {
	const store = () => {
		const map = new Map<string, string>();
		return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) };
	};
	it("comes back as written, and a broken or refused one does no harm", () => {
		const one = store();
		expect(readCopy(one, "i")).toBeNull();
		expect(writeCopy(one, "i", { base: doc(), doc: doc({ location: "Chùa" }), savedAt: 5 })).toBe(true);
		expect(readCopy(one, "i")?.doc.location).toBe("Chùa");
		clearCopy(one, "i");
		expect(readCopy(one, "i")).toBeNull();
		one.setItem("tq-kt-draft:i", "{");
		expect(readCopy(one, "i")).toBeNull();
		expect(writeCopy({ ...one, setItem: () => { throw new Error("full"); } }, "i", { base: doc(), doc: doc(), savedAt: 1 })).toBe(false);
	});
});

describe("small things", () => {
	it("suggested points never go over written ones unless asked", () => {
		expect(withSuggested(["Có sẵn", ""], ["a", "b"], "blanks")).toEqual(["Có sẵn", "a", "b", "", ""]);
		expect(withSuggested(["Có sẵn"], ["a", "b"], "all")).toEqual(["a", "b", "", "", ""]);
		expect(pointBoxes(["1", "2", "3", "4", "5", "6"])).toHaveLength(5);
	});
	it("reads a YouTube address, not any word of eleven letters", () => {
		expect(clipOf("https://youtu.be/abcdefghijk?t=3")).toBe("abcdefghijk");
		expect(clipOf("https://www.youtube.com/shorts/abcdefghijk")).toBe("abcdefghijk");
		expect(clipOf("abcdefghijk")).toBeNull();
		expect(clipOf("https://youtu.be/abc")).toBeNull();
	});
	it("tags, share address, talk keys", () => {
		expect(withTags(["Vu Lan"], "vu lan, #Báo hiếu ,, Pháp thoại")).toEqual(["Vu Lan", "Báo hiếu", "Pháp thoại"]);
		expect(facebookShareUrl("https://www.tunglamhoaphuc.com/khoa-tu/vu-lan/2026")).toBe("https://www.facebook.com/sharer/sharer.php?u=https%3A%2F%2Fwww.tunglamhoaphuc.com%2Fkhoa-tu%2Fvu-lan%2F2026");
		const picks = [0, 0, 0.5];
		expect(newTalkKey(["bai-000000"], () => picks.shift()!)).toMatch(/^bai-[a-z0-9]{6}$/);
	});
	it("holdings by year, newest first", () => {
		const row = (id: string, startDate: string) => ({ id, startDate }) as InstanceRow;
		expect(byYear([row("a", "2024-08-01"), row("b", "2026-01-01"), row("c", "2026-08-01")]).map((y) => [y.year, y.rows.map((r) => r.id)])).toEqual([["2026", ["c", "b"]], ["2024", ["a"]]]);
	});

	it("warns before publishing about what was hidden or edited on another screen, and about nothing else", () => {
		const item = { target: "news", label: "Dòng Chảy Hoằng Pháp", title: "Tin", adminPath: "/quan-tri/bai-viet/1", publicPath: null } as const;
		expect(publishWarnings([{ ...item, action: "unchanged" }, { ...item, action: "hidden" }, { ...item, action: "linked" }])).toEqual([]);
		expect(publishWarnings([{ ...item, action: "kept_hidden" }])[0]).toMatchObject({ title: "Tin", adminPath: item.adminPath, text: expect.stringContaining("không đổi trạng thái của mục này") });
		expect(publishWarnings([{ ...item, action: "hidden", editedElsewhere: true }])[0]!.text).toContain("đưa cả phần sửa đó lên trang");
		expect(targetNote({ ...item, action: "updated", editedElsewhere: true }, true)).toContain("đã lên trang");
		expect(targetNote({ ...item, action: "kept_hidden" }, true)).toContain("không đổi trạng thái");
		expect(targetNote({ ...item, action: "updated" }, true)).toBe("");
	});
});
