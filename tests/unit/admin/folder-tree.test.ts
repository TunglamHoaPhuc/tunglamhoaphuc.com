// RV-22.1: pictures sent from an article or a holding are filed under Năm / Tháng / Sự kiện.
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { folderNames, monthOf } from "@/admin/media/folderTreePath";
import { contentWorld, type ContentWorld } from "../helpers/contentWorld";
import { customAccount } from "../helpers/sec2";

type Folder = { id: string; parent_id: string | null; name: string };
const folders = (w: ContentWorld) => w.raw.prepare("SELECT id, parent_id, name FROM media_folder ORDER BY created_at, id").all() as Folder[];
const logged = (w: ContentWorld) => (w.raw.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'media_folder.create'").get() as { n: number }).n;
const VU_LAN = { month: "2026-08", name: "Vu Lan 2026" };

describe("the names", () => {
	it("are the year, the month in two digits and the occasion", () => {
		expect(folderNames(VU_LAN)).toEqual(["2026", "Tháng 08", "Vu Lan 2026"]);
		expect(folderNames({ month: "2025-06N", name: "Vía Quan Âm" })).toEqual(["2025", "Tháng 06N", "Vía Quan Âm"]);
	});
	it("leave out an occasion without a name, and shorten a long one between two words", () => {
		expect(folderNames({ month: "2026-08", name: " … " })).toEqual(["2026", "Tháng 08"]);
		const long = folderNames({ month: "2026-08", name: "Khóa tu mùa hè dành cho các bạn trẻ lần thứ mười hai tại chùa Tùng Lâm Hòa Phúc" })[2];
		expect(long).toBe("Khóa tu mùa hè dành cho các bạn trẻ lần thứ mười hai tại");
		expect(long.length).toBeLessThanOrEqual(60);
	});
	it("take the month of the first day that is one", () => {
		expect(monthOf("2026-08-27", "2026-12-25")).toBe("2026-08");
		expect(monthOf("", null, "2026-12-25")).toBe("2026-12");
		expect(monthOf("27/08/2026")).toBe("");
		expect(folderNames({ month: "", name: "Vu Lan" })).toEqual([]);
	});
});

describe("POST media/folders/tree", () => {
	it("makes the three folders once, however often it is asked, with one line in the log each", async () => {
		const w = await contentWorld();
		const root = await w.as("root@example.test");
		const seen = await root.call("GET", `media/folders/tree?month=2026-08&name=${encodeURIComponent("Vu Lan 2026")}`);
		expect(seen.data).toEqual({ month: "2026-08", path: ["2026", "Tháng 08", "Vu Lan 2026"], folderId: null, canCreate: true });
		expect(folders(w)).toEqual([]);

		const first = await root.call("POST", "media/folders/tree", VU_LAN);
		expect(first.status, JSON.stringify(first.json)).toBe(200);
		const [year, month, occasion] = ["2026", "Tháng 08", "Vu Lan 2026"].map((name) => folders(w).find((folder) => folder.name === name)!);
		expect([year.parent_id, month.parent_id, occasion.parent_id]).toEqual([null, year.id, month.id]);
		expect(first.data.folderId).toBe(occasion.id);
		const again = await root.call("POST", "media/folders/tree", VU_LAN);
		expect(again.data.folderId).toBe(occasion.id);
		expect(folders(w)).toHaveLength(3);
		expect(logged(w)).toBe(3);
		expect((await root.call("GET", "media/folders/tree?month=2026-08&name=Vu%20Lan%202026")).data.folderId).toBe(occasion.id);
	});

	it("uses the folders made by hand, and a leap month is a folder of its own", async () => {
		const w = await contentWorld();
		const root = await w.as("root@example.test");
		const year = (await root.call("POST", "media/folders", { name: "2025" })).data;
		const plain = await root.call("POST", "media/folders/tree", { month: "2025-06", name: "Vía Quan Âm" });
		const leap = await root.call("POST", "media/folders/tree", { month: "2025-06N", name: "Vía Quan Âm" });
		expect(plain.data.folderId).not.toBe(leap.data.folderId);
		expect(folders(w).filter((folder) => folder.name === "2025").map((folder) => folder.id)).toEqual([year.id]);
		expect(folders(w).filter((folder) => folder.parent_id === year.id).map((folder) => folder.name).sort()).toEqual(["Tháng 06", "Tháng 06N"]);
	});

	it("asked by many at once, makes no folder twice", async () => {
		const w = await contentWorld();
		const root = await w.as("root@example.test");
		const editor = await w.as("editor@example.test");
		const answers = await Promise.all(Array.from({ length: 12 }, (_, i) => (i % 2 ? root : editor).call("POST", "media/folders/tree", { month: "2026-08", name: i % 3 ? "Vu Lan 2026" : "Bông Hồng Cài Áo" })));
		expect(answers.map((answer) => answer.status)).toEqual(new Array(12).fill(200));
		expect(new Set(answers.map((answer) => answer.data.folderId)).size).toBe(2);
		expect(folders(w)).toHaveLength(4);
		expect(logged(w)).toBe(4);
	});

	it("a folder made between the look and the write: nothing half made, that folder is used", async () => {
		const w = await contentWorld();
		const root = await w.as("root@example.test");
		const db = w.deps.env.DB;
		const batch = db.batch.bind(db);
		let once = true;
		db.batch = (async (statements: Parameters<typeof batch>[0]) => {
			if (once) {
				once = false;
				w.raw.exec("INSERT INTO media_folder (id, parent_id, name, slug, position, created_at) VALUES ('by-other', NULL, '2026', '2026', 0, '2026')");
			}
			return batch(statements);
		}) as typeof db.batch;
		const answer = await root.call("POST", "media/folders/tree", VU_LAN);
		db.batch = batch;
		expect(answer.status, JSON.stringify(answer.json)).toBe(200);
		expect(folders(w).filter((folder) => folder.name === "2026").map((folder) => folder.id)).toEqual(["by-other"]);
		expect(folders(w)).toHaveLength(3);
		expect(logged(w)).toBe(2);
	});

	it("never goes deeper than the three levels the folder screen allows", async () => {
		const w = await contentWorld();
		const root = await w.as("root@example.test");
		const { folderId } = (await root.call("POST", "media/folders/tree", VU_LAN)).data;
		expect((await root.call("POST", "media/folders", { name: "Sâu hơn", parentId: folderId })).error.code).toBe("too_deep");
	});

	it("refuses a month that is not one", async () => {
		const w = await contentWorld();
		const root = await w.as("root@example.test");
		expect((await root.call("POST", "media/folders/tree", { month: "2026-13", name: "x" })).status).toBe(400);
		expect((await root.call("GET", "media/folders/tree?name=x")).status).toBe(400);
	});
});

describe("someone who may send pictures but not make folders", () => {
	it("makes none, is told so, and gets the folder when it is there already", async () => {
		const w = await contentWorld();
		const author = await w.as("author@example.test"); // media: view, create, update:own
		const without = await author.call("POST", "media/folders/tree", VU_LAN);
		expect(without.data).toMatchObject({ folderId: null, canCreate: false });
		expect(folders(w)).toEqual([]);
		expect((await author.call("POST", "media/folders", { name: "2026" })).status).toBe(403);

		const root = await w.as("root@example.test");
		const made = await root.call("POST", "media/folders/tree", VU_LAN);
		expect((await author.call("POST", "media/folders/tree", VU_LAN)).data).toMatchObject({ folderId: made.data.folderId, canCreate: false });
		// Another occasion of the same month: not the month's folder, none.
		expect((await author.call("POST", "media/folders/tree", { month: "2026-08", name: "Tự Tứ" })).data.folderId).toBeNull();
	});

	it("someone without the right to send pictures is refused", async () => {
		const w = await contentWorld();
		const viewer = await w.as("viewer@example.test");
		expect((await viewer.call("POST", "media/folders/tree", VU_LAN)).status).toBe(403);
		expect((await viewer.call("GET", "media/folders/tree?month=2026-08&name=x")).status).toBe(403);
	});
});

describe("a post that belongs to a holding", () => {
	async function withHolding() {
		const w = await contentWorld();
		w.raw.exec("INSERT INTO event_series (id, slug, title) VALUES ('s1', 'vu-lan', 'Vu Lan')");
		w.raw.exec("INSERT INTO event_instance (id, series_id, slug, title, start_date, end_date, draft_json, preview_nonce) VALUES ('i1', 's1', '2026', 'Vu Lan 2026', '2026-08-27', '2026-08-28', '{}', 'n')");
		w.raw.exec("INSERT INTO event_instance_link (instance_id, entity_type, entity_id, role) VALUES ('i1', 'post', 'post-1060', 'news')");
		return w;
	}
	const OWN = { month: "2026-09", name: "Tin bài", postId: "post-1060" };

	it("is filed with the holding: its first day and its name, not the day the post was published", async () => {
		const w = await withHolding();
		const root = await w.as("root@example.test");
		const answer = await root.call("POST", "media/folders/tree", OWN);
		expect(answer.data).toMatchObject({ month: "2026-08", path: ["2026", "Tháng 08", "Vu Lan 2026"] });
		expect((await root.call("GET", "media/folders/tree?month=2026-09&name=Tin&postId=khong-co")).data.path).toEqual(["2026", "Tháng 09", "Tin"]);
	});

	it("tells the holding's name only to someone who may see both the post and the holding", async () => {
		const w = await withHolding();
		for (const [id, rights] of Object.entries({ "no-events": ["posts.view"], "no-posts": ["eventSeries.view"] })) {
			const client = await w.as(customAccount(w.raw, id, ["media.view", "media.create", ...rights]));
			for (const answer of [await client.call("POST", "media/folders/tree", OWN), await client.call("GET", "media/folders/tree?month=2026-09&name=Tin%20b%C3%A0i&postId=post-1060")]) {
				expect(answer.data, id).toMatchObject({ month: "2026-09", path: ["2026", "Tháng 09", "Tin bài"] });
			}
		}
	});
});

describe("the picture itself", () => {
	it("goes into the folder and gets the month sent with it, so the library finds it by that month", async () => {
		const w = await contentWorld();
		const root = await w.as("root@example.test");
		const { folderId, month } = (await root.call("POST", "media/folders/tree", VU_LAN)).data;
		const bytes = new Uint8Array(await sharp({ create: { width: 40, height: 30, channels: 3, background: "#a33" } }).png().toBuffer());
		const sent = await root.form("POST", "media", { bytes, name: "vu-lan.png" }, { folderId, photoMonth: month });
		expect(sent.status, JSON.stringify(sent.json)).toBe(200);
		expect(w.raw.prepare("SELECT folder_id, photo_month FROM media WHERE id = ?").get(sent.data.id)).toEqual({ folder_id: folderId, photo_month: "2026-08" });
		expect((await root.call("GET", "media?year=2026&month=08")).data.map((row: { id: string }) => row.id)).toEqual([sent.data.id]);
	});
});
