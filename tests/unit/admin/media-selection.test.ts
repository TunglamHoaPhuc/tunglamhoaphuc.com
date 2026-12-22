import { describe, expect, it } from "vitest";
import { addSelected, toggleSelected } from "@/components/admin/media/selection";

const item = (id: string) => ({ id });
const ids = (items: { id: string }[]) => items.map((one) => one.id).join("");

describe("picking several pictures", () => {
	it("keeps the order of the ticks, not the order of the list", () => {
		let list: { id: string }[] = [];
		for (const id of ["c", "a", "b", "z", "y"]) list = toggleSelected(list, item(id));
		expect(ids(list)).toBe("cabzy");
	});
	it("a second tick takes the picture out; ticked again it goes to the end", () => {
		let list = [item("a"), item("b"), item("c")];
		list = toggleSelected(list, item("a"));
		expect(ids(list)).toBe("bc");
		expect(ids(toggleSelected(list, item("a")))).toBe("bca");
	});
	it("addSelected never repeats and never takes out", () => {
		const list = [item("a"), item("b")];
		expect(ids(addSelected(list, item("a")))).toBe("ab");
		expect(ids(addSelected(list, item("c")))).toBe("abc");
		expect(ids(list)).toBe("ab");
	});
});
