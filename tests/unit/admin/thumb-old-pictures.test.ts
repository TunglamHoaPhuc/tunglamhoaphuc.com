// The rows imported from the old site have no mime type. Their small preview in the admin must still be the small picture, never the
// original file (hundreds of KB for a 96 px box), while a sound or a subtitle file keeps its own address.
import { describe, expect, it } from "vitest";
import { mediaRows } from "../../../src/admin/eventSeries/common";
import { thumbAt } from "../../../src/admin/media/service";
import { world, type Seed } from "../helpers/adminWorld";

const SEEDS: Seed[] = [{ id: "root", email: "root@example.test", roleId: "role-super-admin" }];
const KEY = "tunglamhoaphuc-com/wp-content/uploads/2023/12/1.jpg";
const SMALL = `/anh-goc/s2-cnv03/${KEY}@360`;

describe("the small preview of a picture", () => {
	it("is the small picture when the type is an image, or unknown with a picture's file name", () => {
		const url = `/anh-goc/s2-cnv03/${KEY}`;
		expect(thumbAt(url, "image/jpeg")).toBe(SMALL);
		expect(thumbAt(url, "")).toBe(SMALL);
		expect(thumbAt(url.replace(".jpg", ".JPEG"), "")).toMatch(/\.JPEG@360$/);
	});

	it("stays the file itself for anything that is not a picture, and empty for no address", () => {
		expect(thumbAt("/anh-goc/s2-cnv03/cms/a/v1/bai.mp3", "audio/mpeg")).toBe("/anh-goc/s2-cnv03/cms/a/v1/bai.mp3");
		expect(thumbAt("/anh-goc/s2-cnv03/cms/a/v1/bai.mp3", "")).toBe("/anh-goc/s2-cnv03/cms/a/v1/bai.mp3");
		expect(thumbAt("/anh-goc/s2-cnv03/cms/a/v1/phu-de.srt", "")).toBe("/anh-goc/s2-cnv03/cms/a/v1/phu-de.srt");
		expect(thumbAt("", "")).toBe("");
	});
});

describe("a picture of the old site (no mime type in its row)", () => {
	const setup = async () => {
		const w = await world(SEEDS);
		w.raw.prepare("INSERT INTO media (id, r2_key, filename, mime) VALUES ('old', ?, '1.jpg', NULL)").run(KEY);
		return { w, root: await w.as("root@example.test") };
	};

	it("shows small in the gallery of a post and as the post's picture", async () => {
		const { root } = await setup();
		const post = (await root.call("POST", "posts", { title: "Bài cũ", section: "dong-chay-hoang-phap", summary: "T", contentHtml: "<p>x</p>", thumbnailMediaId: "old" })).json as { data: { id: string; version: number } };
		const saved = await root.call("PUT", `posts/${post.data.id}/gallery`, { version: post.data.version, items: [{ mediaId: "old", title: "", caption: "" }] });
		expect(saved.status, JSON.stringify(saved.json)).toBe(200);
		const gallery = (await root.call("GET", `posts/${post.data.id}/gallery`)).json as { data: { items: { url: string; thumbUrl: string }[] } };
		expect(gallery.data.items[0]).toMatchObject({ url: `/anh-goc/s2-cnv03/${KEY}`, thumbUrl: SMALL });
		expect(JSON.stringify((await root.call("GET", `posts/${post.data.id}`)).json)).toContain(`"thumbUrl":"${SMALL}"`);
	});

	it("shows small in an event series", async () => {
		const { w } = await setup();
		expect((await mediaRows(w.db, ["old"])).get("old")).toMatchObject({ thumbUrl: SMALL });
	});
});
