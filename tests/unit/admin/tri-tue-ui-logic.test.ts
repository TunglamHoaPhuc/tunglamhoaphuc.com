import { describe, expect, it } from "vitest";
import { withSection } from "@/components/admin/content/editorLogic";
import { addPin, layoutRows, pinName, previewUrl, rowsOf, warningsFor } from "@/components/admin/tri-tue/logic";
import { SECTION_IDS } from "@/libs/triTueSettings";

describe("rowsOf", () => {
	it("takes the named list of the answer, nothing else", () => {
		expect(rowsOf({ series: [{ id: "a" }], total: 1 }, "series")).toEqual([{ id: "a" }]);
		expect(rowsOf({ items: [{ id: "b" }] }, "items")).toEqual([{ id: "b" }]);
		expect(rowsOf({ items: [{ id: "b" }] }, "series")).toEqual([]);
		expect(rowsOf([{ id: "a" }], "items")).toEqual([]);
		expect(rowsOf(null, "items")).toEqual([]);
	});
});

describe("addPin", () => {
	const a = { type: "post", id: "a" } as const;
	it("adds once and stops at the limit", () => {
		const one = addPin([], a, 2);
		expect(one).toEqual([a]);
		expect(addPin(one, a, 2)).toBe(one);
		const two = addPin(one, { type: "series", id: "a" }, 2);
		expect(two).toHaveLength(2);
		expect(addPin(two, { type: "post", id: "z" }, 2)).toBe(two);
	});
});

describe("pinName", () => {
	it("uses the chosen title, then the id's title, then an honest placeholder", () => {
		expect(pinName({ type: "post", id: "p1" }, { "post:p1": "Tên bài" })).toBe("Tên bài");
		expect(pinName({ type: "post", id: "p1" }, { p1: "Theo mã" })).toBe("Theo mã");
		expect(pinName({ type: "series", id: "s1234567890" }, {})).toBe("Bộ chưa rõ tên (mã s1234567)");
	});
});

describe("layoutRows", () => {
	it("keeps the saved order and off switches, drops unknown or repeated rows, appends missing blocks on", () => {
		const rows = layoutRows([{ id: "video", enabled: false }, { id: "nope", enabled: true }, { id: "video", enabled: true }, { id: "book" }]);
		expect(rows.slice(0, 2)).toEqual([{ id: "video", enabled: false }, { id: "book", enabled: true }]);
		expect(rows.map((row) => row.id).sort()).toEqual([...SECTION_IDS].sort());
		expect(rows.slice(2).every((row) => row.enabled)).toBe(true);
	});
	it("gives every block on for nothing saved", () => {
		expect(layoutRows(undefined).map((row) => row.id)).toEqual([...SECTION_IDS]);
	});
});

describe("warningsFor and previewUrl", () => {
	it("filters warnings by block", () => {
		expect(warningsFor([{ block: "featured", message: "x" }, { block: "book", message: "y" }], "book")).toEqual(["y"]);
		expect(warningsFor(undefined, "book")).toEqual([]);
	});
	it("accepts an absolute https address of the public site, nothing else", () => {
		expect(previewUrl({ path: "https://v3.tunglamhoaphuc.com/tri-tue-phat-phap?xem-thu=abc" })).toBe("https://v3.tunglamhoaphuc.com/tri-tue-phat-phap?xem-thu=abc");
		expect(previewUrl({ path: "/tri-tue-phat-phap?xem-thu=abc" })).toBeNull(); // a path would open the admin's own origin
		expect(previewUrl({ path: "http://v3.tunglamhoaphuc.com/x" })).toBeNull();
		expect(previewUrl({ path: "//evil.test" })).toBeNull();
		expect(previewUrl({ path: "javascript:alert(1)" })).toBeNull();
		expect(previewUrl({ path: "https://user:pw@v3.tunglamhoaphuc.com/x" })).toBeNull();
		expect(previewUrl({})).toBeNull();
	});
});

describe("withSection (the post form's Chuyên trang)", () => {
	it("clears the category and, outside Trí Tuệ Phật Pháp, the series and part number of the post", () => {
		const form = { title: "T", section: "tri-tue-phat-phap", categoryId: "c1", seriesId: "series-1", seriesPosition: 3 };
		expect(withSection(form, "dong-chay-hoang-phap")).toEqual({ title: "T", section: "dong-chay-hoang-phap", categoryId: null, seriesId: null, seriesPosition: 0 });
		// staying in (or coming back to) the section keeps the series
		expect(withSection(form, "tri-tue-phat-phap")).toEqual({ title: "T", section: "tri-tue-phat-phap", categoryId: null, seriesId: "series-1", seriesPosition: 3 });
		// a new post that never had one is not given fields it did not have
		expect(withSection({ section: "tri-tue-phat-phap", categoryId: "c1" }, "dong-chay-hoang-phap")).toEqual({ section: "dong-chay-hoang-phap", categoryId: null });
	});
});
