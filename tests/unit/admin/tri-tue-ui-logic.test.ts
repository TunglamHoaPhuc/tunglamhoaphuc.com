import { describe, expect, it } from "vitest";
import { addPin, flatSeries, layoutRows, pinName, previewUrl, rowsOf, warningsFor } from "@/components/admin/tri-tue/logic";
import { SECTION_IDS } from "@/libs/triTueSettings";

describe("rowsOf", () => {
	it("takes a bare array, the named list, or the only list of an object", () => {
		expect(rowsOf([{ id: "a" }])).toEqual([{ id: "a" }]);
		expect(rowsOf({ series: [{ id: "a" }], total: 1 }, "series")).toEqual([{ id: "a" }]);
		expect(rowsOf({ items: [{ id: "b" }] })).toEqual([{ id: "b" }]);
		expect(rowsOf(null)).toEqual([]);
		expect(rowsOf({ total: 0 })).toEqual([]);
	});
});

describe("flatSeries", () => {
	it("reads a flat answer and a wrapped one alike", () => {
		expect(flatSeries<{ title: string }>({ title: "A", posts: [1] })?.title).toBe("A");
		const wrapped = flatSeries<{ title: string }>({ series: { title: "B" }, posts: [2] });
		expect(wrapped?.title).toBe("B");
		expect(wrapped?.posts).toEqual([2]);
		expect(flatSeries(null)).toBeNull();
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
	it("accepts a site address or a token, nothing else", () => {
		expect(previewUrl({ url: "/tri-tue-phat-phap?xem-thu=abc" })).toBe("/tri-tue-phat-phap?xem-thu=abc");
		expect(previewUrl({ url: "https://www.tunglamhoaphuc.com/x" })).toBe("https://www.tunglamhoaphuc.com/x");
		expect(previewUrl({ url: "javascript:alert(1)" })).toBeNull();
		expect(previewUrl({ url: "//evil.test" })).toBeNull();
		expect(previewUrl({ token: "abc.def" })).toBe("/tri-tue-phat-phap?xem-thu=abc.def");
		expect(previewUrl({ token: "a b" })).toBeNull();
	});
});
