import { describe, expect, it } from "vitest";
import { addPicked, GALLERY_MAX, pickedMessage, type GalleryItem } from "@/components/admin/post-gallery/logic";

const item = (mediaId: string): GalleryItem => ({ mediaId, title: "", caption: "", url: `/${mediaId}`, thumbUrl: `/${mediaId}t`, width: 1, height: 1, sizeBytes: 1 });
const list = (n: number, from = 0) => Array.from({ length: n }, (_, i) => item(`m${from + i}`));

describe("pictures picked from the library for a post", () => {
	it("go after the ones there, in the order they were picked; what is there keeps its caption", () => {
		const there = { ...item("a"), caption: "Đã ghi" };
		const out = addPicked([there], [item("c"), item("a"), item("b")]);
		expect(out.items.map((one) => one.mediaId)).toEqual(["a", "c", "b"]);
		expect(out.items[0].caption).toBe("Đã ghi");
		expect(out).toMatchObject({ added: 2, duplicates: 1, dropped: 0 });
	});
	it("more than 25 at once is fine: that limit is for files from the computer", () => {
		expect(addPicked([], list(60))).toMatchObject({ added: 60, duplicates: 0, dropped: 0 });
	});
	it("stops at 300 and counts what was left out, repeated pictures apart", () => {
		const out = addPicked(list(298), [item("m0"), item("x"), item("y"), item("z"), item("w")]);
		expect(out.items).toHaveLength(GALLERY_MAX);
		expect(out.items.slice(-2).map((one) => one.mediaId)).toEqual(["x", "y"]);
		expect(out).toMatchObject({ added: 2, duplicates: 1, dropped: 2 });
	});
	it("a full gallery takes none and loses none", () => {
		const out = addPicked(list(300), [item("x")]);
		expect(out.items).toHaveLength(300);
		expect(out).toMatchObject({ added: 0, duplicates: 0, dropped: 1 });
	});
	it("says the numbers in plain words", () => {
		expect(pickedMessage({ added: 3, duplicates: 0, dropped: 0 })).toBe("Đã thêm 3 ảnh vào danh sách.");
		expect(pickedMessage({ added: 2, duplicates: 1, dropped: 2 })).toBe("Đã thêm 2 ảnh vào danh sách. 1 ảnh đã có trong bài nên được bỏ qua. 2 ảnh bị bỏ vì thư viện chứa tối đa 300 ảnh.");
		expect(pickedMessage({ added: 0, duplicates: 4, dropped: 0 })).toBe("Không thêm ảnh nào. 4 ảnh đã có trong bài nên được bỏ qua.");
	});
});
