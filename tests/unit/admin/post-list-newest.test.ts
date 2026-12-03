import { describe, expect, it } from "vitest";
import { contentWorld } from "../helpers/contentWorld";

describe("danh sách bài viết, mặc định ngày đăng mới nhất", () => {
	it("bài nháp vừa tạo đứng đầu, trên mọi bài đã có", async () => {
		const w = await contentWorld();
		const client = await w.as("editor@example.test");
		const created = await client.call("POST", "posts", { title: "Bài nháp mới tạo", section: "dong-chay-hoang-phap", categoryId: "post:dong-chay-hoang-phap:cong-tu" });
		expect(created.status, JSON.stringify(created.json)).toBe(200);
		expect(created.data.status).toBe("draft");

		const listed = await client.call("GET", "posts?sort=-publishedDate&perPage=50");
		expect(listed.status).toBe(200);
		const ids = (listed.data as { id: string }[]).map((row) => row.id);
		expect(ids.length).toBeGreaterThan(1);
		expect(ids[0]).toBe(created.data.id);
	});
});
