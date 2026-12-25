import { describe, expect, it } from "vitest";
import { byGroup, publicNote, searchTopics, toggled, wordsOf } from "@/components/admin/topics/logic";

const topics = [
	{ title: "Chữa lành", keywords: ["bình an"], groupName: "Đời sống" },
	{ title: "Bình an nội tâm", keywords: [], groupName: "Đời sống" },
	{ title: "Đại bi", keywords: ["Chú Đại Bi"], groupName: "Kinh chú" },
];

describe("the topic box", () => {
	it("finds without accents, names before related words", () => {
		expect(searchTopics(topics, "chua lanh").map((t) => t.title)).toEqual(["Chữa lành"]);
		expect(searchTopics(topics, "BINH AN").map((t) => t.title)).toEqual(["Bình an nội tâm", "Chữa lành"]);
		expect(searchTopics(topics, "dai chu").map((t) => t.title)).toEqual(["Đại bi"]);
		expect(searchTopics(topics, "  ")).toHaveLength(3);
		expect(searchTopics(topics, "xyz")).toEqual([]);
	});
	it("groups in the order given, ticks and unticks to the same list, and reads the words box", () => {
		expect(byGroup(topics).map((group) => [group.name, group.topics.length])).toEqual([["Đời sống", 2], ["Kinh chú", 1]]);
		expect(toggled(toggled(["a", "c"], "b"), "b")).toEqual(["a", "c"]);
		expect(toggled(["b"], "a")).toEqual(["a", "b"]);
		expect(wordsOf("một\n hai  ba, một;\n")).toEqual(["một", "hai ba"]);
	});
	it("says when the site opens the page", () => {
		expect(publicNote({ status: "published", publicCount: 1 })).toBe("Còn thiếu 2 mục đã đăng để mở trang");
		expect(publicNote({ status: "published", publicCount: 3 })).toBe("Đã mở trang chủ đề");
		expect(publicNote({ status: "draft", publicCount: 9 })).toContain("Bản nháp");
	});
});
