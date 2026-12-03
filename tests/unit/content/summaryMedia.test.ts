// PostSummary.media (a sound's length, a book's cover and author) and resolveMediaUrls, read without loading each post.
import { describe, expect, it, vi } from "vitest";
import { buildStatements } from "../../../src/db/import";
import { applyMigrations, applyStatements, asD1, openDatabase } from "../../../src/db/nodeSqlite";
import { repositoryFromFiles } from "@/libs/content/repository";
import { createD1Repository } from "@/libs/content/sources/d1";
import { createFileLoaders } from "@/libs/content/sources/files";
import { content, post } from "../helpers/importContent";

const S = "tri-tue-phat-phap";
const tt = (id: string, slug: string, patch = {}) => post(id, { section: S, category: { slug, name: slug }, ...patch });

function db() {
	const d = openDatabase();
	applyMigrations(d);
	applyStatements(d, buildStatements(content({ posts: [tt("1", "phap-am"), tt("2", "an-pham-sach"), tt("3", "bai-viet"), tt("4", "an-pham-sach")] })).statements);
	d.exec("insert into media (id, r2_key, folder, filename) values ('m1', 'bia/s.webp', '', 's.webp')");
	d.exec("insert into media (id, url, folder, filename) values ('m2', 'https://x.example/x.jpg', '', 'x.jpg')");
	d.prepare("update post set extra = ? where id = '1'").run(JSON.stringify({ audioUrl: "https://x.example/a.mp3", duration: "45:10" }));
	d.prepare("update post set extra = ? where id = '2'").run(JSON.stringify({ book: { title: "Sách", author: "Tác giả", coverMediaId: "m1" } }));
	d.prepare("update post set extra = ? where id = '4'").run(JSON.stringify({ book: { title: "Không bìa" } }));
	return d;
}

describe("summary media", () => {
	it("gives a sound its length and a book its cover and author, and others nothing", async () => {
		const items = (await createD1Repository(asD1(db())).listPosts({ section: S, sort: "oldest" })).items;
		const by = Object.fromEntries(items.map((item) => [item.id, item]));
		expect(by["1"].media).toEqual({ duration: "45:10" });
		expect(by["2"].media).toEqual({ cover: expect.stringMatching(/bia\/s\.webp$/), bookAuthor: "Tác giả" });
		expect(by["4"].media).toEqual({ cover: null });
		expect("media" in by["3"]).toBe(false);
	});

	it("survives a malformed extra column", async () => {
		const d = db();
		d.exec("update post set extra = 'không phải JSON' where id = '2'");
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		const items = (await createD1Repository(asD1(d)).listPosts({ section: S })).items;
		expect(items).toHaveLength(4);
		error.mockRestore();
	});

	it("the files read it from the post's extra", async () => {
		const repo = repositoryFromFiles({
			...createFileLoaders(async () => null),
			posts: async () => [tt("1", "x", { extra: { audio: { src: "/a.mp3", duration: "9:00" }, youtubeId: null, book: null } }), tt("2", "y", { extra: { audio: null, youtubeId: null, book: { title: "S", author: "A", cover: "https://c/x.webp", link: null } } }), tt("3", "z")],
		});
		const by = Object.fromEntries((await repo.listPosts({ section: S })).items.map((item) => [item.id, item.media]));
		expect(by).toEqual({ "1": { duration: "9:00" }, "2": { cover: "https://c/x.webp", bookAuthor: "A" }, "3": undefined });
	});
});

describe("resolveMediaUrls", () => {
	it("maps ids to addresses and leaves out the unknown, empty and repeated", async () => {
		const repo = createD1Repository(asD1(db()));
		const out = await repo.resolveMediaUrls(["m1", "m2", "m1", "", "khong-co"]);
		expect(Object.keys(out).sort()).toEqual(["m1", "m2"]);
		expect(out.m1).toMatch(/bia\/s\.webp$/);
		expect(out.m2).toBeTruthy();
		expect(await repo.resolveMediaUrls([])).toEqual({});
	});

	it("reads more than 90 ids in chunks", async () => {
		const d = db();
		const ids = Array.from({ length: 250 }, (_, i) => `x${i}`);
		for (const id of ids) d.prepare("insert into media (id, r2_key, folder, filename) values (?, ?, '', 'f')").run(id, `k/${id}`);
		expect(Object.keys(await createD1Repository(asD1(d)).resolveMediaUrls(ids))).toHaveLength(250);
	});

	it("snapshot and B2 have none", async () => {
		expect(await repositoryFromFiles(createFileLoaders(async () => null)).resolveMediaUrls(["m1"])).toEqual({});
	});
});
