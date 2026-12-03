import { describe, expect, it } from "vitest";
import { BLOCK_GROUPS, groupStatus } from "../../../src/components/admin/tri-tue/logic";

describe("nhóm khối của trang Trí Tuệ Phật Pháp", () => {
	it("mỗi khối thuộc đúng một nhóm", () => {
		const all = BLOCK_GROUPS.flatMap((group) => group.blocks);
		expect(new Set(all).size).toBe(all.length);
		expect(all).toHaveLength(9);
	});
	it("đếm bản nháp, cảnh báo và khối đã xuất bản trong nhóm", () => {
		const blocks = [
			{ block: "book", hasDraft: true, live: { a: 1 } },
			{ block: "article", hasDraft: false, live: null },
			{ block: "header", hasDraft: true, live: null },
		];
		const warnings = [{ block: "book", message: "x" }, { block: "featured", message: "y" }];
		expect(groupStatus(blocks, warnings, ["book", "article"])).toEqual({ drafts: 1, warnings: 1, published: 1, total: 2 });
		expect(groupStatus(blocks, undefined, ["featured"])).toEqual({ drafts: 0, warnings: 0, published: 0, total: 0 });
	});
});
