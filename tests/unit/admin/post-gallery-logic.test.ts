import { describe, expect, it } from "vitest";
import { capAt, GALLERY_MAX, mergeUploaded, moveItem, removeItem, sizeSaving, type GalleryItem } from "@/components/admin/post-gallery/logic";

const item = (mediaId: string): GalleryItem => ({ mediaId, title: "", caption: "", url: `/${mediaId}`, thumbUrl: `/${mediaId}t`, width: 1, height: 1, sizeBytes: 1 });
const ids = (items: GalleryItem[]) => items.map((i) => i.mediaId).join("");

describe("post gallery logic", () => {
	it("moveItem moves an item and clamps; leaves the input alone", () => {
		const list = [item("a"), item("b"), item("c")];
		expect(ids(moveItem(list, 0, 2))).toBe("bca");
		expect(ids(moveItem(list, 2, 0))).toBe("cab");
		expect(ids(moveItem(list, 1, 9))).toBe("acb");
		expect(ids(moveItem(list, 0, -3))).toBe("abc");
		expect(ids(moveItem(list, 5, 0))).toBe("abc");
		expect(ids(list)).toBe("abc");
	});
	it("removeItem drops one index", () => {
		const list = [item("a"), item("b")];
		expect(ids(removeItem(list, 0))).toBe("b");
		expect(ids(removeItem(list, 7))).toBe("ab");
		expect(ids(list)).toBe("ab");
	});
	it("mergeUploaded appends and skips media already there", () => {
		const out = mergeUploaded([item("a")], [item("a"), item("b"), item("b"), item("c")]);
		expect(ids(out)).toBe("abc");
	});
	it("capAt keeps the first n", () => {
		expect(GALLERY_MAX).toBe(300);
		expect(capAt([item("a"), item("b"), item("c")], 2)).toHaveLength(2);
		expect(capAt(Array.from({ length: 305 }, (_, i) => item(String(i))), GALLERY_MAX)).toHaveLength(300);
	});
	it("sizeSaving gives a rounded percent", () => {
		expect(sizeSaving(1000, 250)).toBe(75);
		expect(sizeSaving(3, 2)).toBe(33);
		expect(sizeSaving(100, 150)).toBe(0);
		expect(sizeSaving(0, 0)).toBe(0);
	});
});
