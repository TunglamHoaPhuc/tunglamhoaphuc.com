import { describe, expect, it } from "vitest";
import { countSmall, SHARP_SIDE, smallPicture, smallPictureNote } from "@/components/admin/media/smallPicture";

const pic = (name: string, width: number | null = null, height: number | null = null) => ({ name, width, height });

describe("a picture too small to be sharp on the site", () => {
	it("by its size: the longer side is under the threshold", () => {
		expect(smallPicture(pic("a.jpg", 668, 444))).toBe("size");
		expect(smallPicture(pic("a.jpg", 444, 668))).toBe("size");
		expect(smallPicture(pic("a.jpg", SHARP_SIDE - 1, 700))).toBe("size");
		expect(smallPicture(pic("a.jpg", SHARP_SIDE, 700))).toBeNull();
		expect(smallPicture(pic("a.jpg", 700, SHARP_SIDE))).toBeNull();
		expect(smallPicture(pic("a.jpg", 1500, 997))).toBeNull();
	});

	it("without a size only the WordPress suffix of the name can tell", () => {
		for (const name of ["le-hoi-668x444.jpg", "/anh-goc/s2-cnv03/uploads/2024/05/le-hoi-568x378.JPEG", "/anh-goc/wordpress/2026/07/a-888x500.png?x=1", "a-168x168.webp", "a-512x340.jfif"]) {
			expect(smallPicture(pic(name)), name).toBe("copy");
		}
		for (const name of ["le-hoi.jpg", "/anh-goc/668x444/le-hoi.jpg", "le-hoi-668x444-ban-2.jpg", "668x444.jpg", "", "/anh-goc/s2-cnv03/a%zz.jpg"]) expect(smallPicture(pic(name)), name).toBeNull();
		// A size of 0 is one the browser could not read, not a small picture.
		expect(smallPicture(pic("a.jpg", 0, 0))).toBeNull();
	});

	it("a suffix that names a large size, and a known large size under any name, are fine", () => {
		expect(smallPicture(pic("nen-1920x1080.jpg"))).toBeNull();
		expect(smallPicture(pic("le-hoi-668x444.jpg", 1500, 997))).toBeNull();
	});

	it("leaves icons, logos, SVG and GIF alone", () => {
		for (const name of ["logo-chua.png", "Logo.webp", "bieu-tuong-sen-300x300.png", "icon_sen.png", "favicon.png", "hoa.svg", "nen.gif"]) expect(smallPicture(pic(name, 200, 200)), name).toBeNull();
		// Only as a word of its own.
		expect(smallPicture(pic("catalogo.jpg", 668, 444))).toBe("size");
		// The folder does not make a photo a logo.
		expect(smallPicture(pic("/anh-goc/s2-cnv03/logo/le-hoi.jpg", 668, 444))).toBe("size");
	});

	it("says the size only when it is known", () => {
		expect(smallPictureNote(pic("a.jpg", 668, 444))).toContain("668 × 444 px");
		const copy = smallPictureNote(pic("a-668x444.jpg"));
		expect(copy).toContain("bản thu nhỏ");
		expect(copy).not.toMatch(/\d/);
		expect(smallPictureNote(pic("a.jpg", 1500, 997))).toBe("");
		expect(smallPictureNote(pic("a.jpg"))).toBe("");
	});

	it("counts them in a gallery by address, as the gallery holds no file name", () => {
		const item = (url: string, width: number | null, height: number | null) => ({ url, width, height });
		expect(countSmall([item("/anh-goc/s2-cnv03/a-668x444.jpg", null, null), item("/anh-goc/s2-cnv03/a.jpg", 1500, 997), item("/anh-goc/s2-cnv03/b.jpg", null, null), item("/anh-goc/s2-cnv03/cms/x/v1/c.webp", 800, 600)])).toBe(2);
		expect(countSmall([])).toBe(0);
	});
});
