import { describe, expect, it } from "vitest";
import { figuresFrom } from "@/components/admin/content/insertFigures";

describe("figures made from library pictures", () => {
	it("keeps the order and takes the description and the caption of the library", () => {
		const out = figuresFrom([
			{ id: "m2", url: "/anh-goc/2.webp", alt: " Hai ", caption: "Chú thích hai" },
			{ id: "m1", url: "/anh-goc/1.webp", alt: "", caption: "" },
		]);
		expect(out).toEqual([
			{ type: "figureImage", attrs: { src: "/anh-goc/2.webp", mediaId: "m2", alt: "Hai", caption: "Chú thích hai", width: null, align: null } },
			{ type: "figureImage", attrs: { src: "/anh-goc/1.webp", mediaId: "m1", alt: "", caption: "", width: null, align: null } },
		]);
	});
	it("no picture makes no figure", () => {
		expect(figuresFrom([])).toEqual([]);
	});
});
