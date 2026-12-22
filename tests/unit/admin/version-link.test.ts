import { describe, expect, it } from "vitest";
import { createVersionLink } from "@/components/admin/post-gallery/versionLink";

// PT-06: the text of a post and its picture gallery share one version on the server, and one page saves both.
describe("version link of a post and its gallery", () => {
	function opened(version = 1) {
		const link = createVersionLink();
		link.read("post", version);
		link.read("gallery", version);
		return link;
	}

	it("follows the page's own saves, in any order and many times", () => {
		const link = opened();
		link.wrote("gallery", 1, 2);
		expect(link.version("post")).toBe(2);
		link.wrote("post", 2, 3);
		link.wrote("post", 3, 4);
		expect(link.version("gallery")).toBe(4);
		link.wrote("gallery", 4, 5);
		expect([link.version("post"), link.version("gallery")]).toEqual([5, 5]);
	});

	it("does not follow when somebody else saved in between", () => {
		// the post was read at 1, somebody else saved (2), then the gallery was read at 2 and saved here
		const link = createVersionLink();
		link.read("post", 1);
		link.read("gallery", 2);
		link.wrote("gallery", 2, 3);
		expect(link.version("post")).toBe(1);
	});

	it("does not follow an answer that already holds somebody else's save", () => {
		const link = opened();
		link.wrote("gallery", 1, 3);
		expect(link.version("post")).toBe(1);
	});

	it("brings a gallery that was read before the text was saved up to date, whenever its answer comes", () => {
		const link = createVersionLink();
		link.read("post", 1);
		link.wrote("post", 1, 2);
		link.read("gallery", 1);
		expect(link.version("gallery")).toBe(2);
	});

	it("runs the saves one after the other, also after one that failed", async () => {
		const link = opened();
		const order: string[] = [];
		const slow = link.inTurn(async () => {
			await new Promise((done) => setTimeout(done, 20));
			order.push("first");
			throw new Error("mất mạng");
		});
		const next = link.inTurn(async () => order.push("second"));
		await expect(slow).rejects.toThrow("mất mạng");
		await next;
		expect(order).toEqual(["first", "second"]);
	});
});
