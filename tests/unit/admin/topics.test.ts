// Chủ đề (RV-30.1, RV-30.2) and the temple of a post (RV-28.1): tagging through the forms, the list and its order, merging without losing a
// link, the trash, the proposed list, and old versions of a post.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PROPOSED_GROUPS } from "../../../src/admin/topics/proposed";
import { slugify } from "../../../src/admin/slug";
import { trashableOf } from "../../../src/admin/trash";
import { SYSTEM_ROLES } from "../../../src/admin/rbac/catalog";
import { contentWorld, type ContentWorld } from "../helpers/contentWorld";

type Raw = Record<string, unknown>;
const row = (w: ContentWorld, sql: string, ...args: (string | number | null)[]) => w.raw.prepare(sql).get(...args) as Raw | undefined;
const rows = (w: ContentWorld, sql: string, ...args: (string | number | null)[]) => w.raw.prepare(sql).all(...args) as Raw[];
const links = (w: ContentWorld, topicId: string) => rows(w, "SELECT entity_type || ':' || entity_id AS k, position FROM topic_item WHERE topic_id = ? ORDER BY k", topicId).map((item) => item.k);

function post(w: ContentWorld, id: string, date = "2026-05-01", status = "published") {
	w.raw
		.prepare("INSERT INTO post (id, slug, title, section, category_id, published_date, status, extra, search_text) VALUES (?, ?, ?, 'tri-tue-phat-phap', 'post:tri-tue-phat-phap:phap-am', ?, ?, '{}', '')")
		.run(id, id, `Bài ${id}`, date, status);
}

async function world() {
	const w = await contentWorld();
	for (const [id, date] of [["p1", "2026-05-01"], ["p2", "2026-05-02"], ["p3", "2026-05-03"]]) post(w, id, date);
	const editor = await w.as("editor@example.test");
	const topic = async (title: string, over: Raw = {}) => {
		const made = await editor.call("POST", "topics", { title, groupName: "Tu tập", ...over });
		expect(made.status, JSON.stringify(made.json)).toBe(200);
		return made.data as Raw & { id: string; version: number; slug: string };
	};
	const tag = async (id: string, topicIds: string[], over: Raw = {}) => {
		const now = await editor.call("GET", `posts/${id}`);
		const saved = await editor.call("PATCH", `posts/${id}`, { version: now.data.version, topicIds, ...over });
		return saved;
	};
	return { w, editor, topic, tag };
}

describe("rights on topics", () => {
	it("lets an author look and tag nothing new into the list; a viewer of posts only reads the box", async () => {
		const { w, topic } = await world();
		const made = await topic("Bố thí");
		const author = await w.as("author@example.test");
		expect((await author.call("GET", "topics")).status).toBe(200);
		expect((await author.call("GET", `topics/${made.id}`)).status).toBe(200);
		expect((await author.call("POST", "topics", { title: "X", groupName: "Y" })).status).toBe(403);
		expect((await author.call("POST", "topics/seed", {})).status).toBe(403);
		expect((await author.call("PUT", `topics/${made.id}`, { title: "X", version: 1 })).status).toBe(403);
		expect((await author.call("PUT", "topics/order", { groupName: "Tu tập", ids: [made.id] })).status).toBe(403);
		expect((await author.call("PUT", `topics/${made.id}/items`, { version: 1, items: [] })).status).toBe(403);
		expect((await author.call("POST", `topics/${made.id}/merge`, { version: 1, intoId: "x", intoVersion: 1 })).status).toBe(403);
		expect((await author.call("DELETE", `topics/${made.id}`)).status).toBe(403);
		const viewer = await w.as("viewer@example.test");
		expect((await viewer.call("GET", "topics")).status).toBe(403);
		expect((await viewer.call("GET", "topics/options")).data.topics).toHaveLength(1);
		expect((await viewer.call("GET", "topics/statue-options")).status).toBe(403);
	});

	it("the migration gives the sample roles what the code gives them", () => {
		const sql = readFileSync("migrations/0011_chu-de-va-chua.sql", "utf8");
		expect(sql.replace(/^--.*$/gm, "")).not.toMatch(/\b(DROP|DELETE\s+FROM|UPDATE\s+`?\w+`?\s+SET)\b/i);
		const of = (id: string) => [...SYSTEM_ROLES.find((role) => role.id === id)!.grants.keys()].filter((key) => key.startsWith("topics.")).sort();
		expect(of("role-super-admin")).toEqual(["topics.create", "topics.delete", "topics.publish", "topics.update", "topics.view"]);
		for (const id of ["role-admin", "role-editor"]) expect(of(id)).toEqual(["topics.create", "topics.delete", "topics.update", "topics.view"]);
		expect(of("role-author")).toEqual(["topics.view"]);
	});
});

describe("creating and editing a topic", () => {
	it("makes it with an unaccented address, a revision and an audit entry; the name is needed and the address is one of a kind", async () => {
		const { w, editor, topic } = await world();
		const made = await topic("  Giới   luật ", { keywords: ["ngũ giới", "ngũ giới", " "], description: "Năm giới" });
		expect(made).toMatchObject({ title: "Giới luật", slug: "gioi-luat", status: "published", keywords: ["ngũ giới"], version: 1, position: 1, items: [] });
		expect(row(w, "SELECT summary FROM revision WHERE entity_type = 'topic' AND entity_id = ?", made.id)).toEqual({ summary: "Tạo chủ đề" });
		expect(row(w, "SELECT user_email FROM audit_log WHERE action = 'topic.create' AND entity_id = ?", made.id)).toEqual({ user_email: "editor@example.test" });
		expect((await editor.call("POST", "topics", { title: "", groupName: "Tu tập" })).status).toBe(400);
		expect((await editor.call("POST", "topics", { title: "A", groupName: "" })).status).toBe(400);
		const twice = await editor.call("POST", "topics", { title: "Giới luật", groupName: "Khác" });
		expect(twice.status).toBe(409);
		expect(twice.error.code).toBe("slug_taken");
	});

	it("saves changes once: the second editor with the old version gets a conflict", async () => {
		const { w, editor, topic } = await world();
		const made = await topic("Thiền");
		const saved = await editor.call("PUT", `topics/${made.id}`, { version: 1, title: "Thiền định", groupName: "Mảng khác", status: "draft" });
		expect(saved.data).toMatchObject({ title: "Thiền định", slug: "thien", groupName: "Mảng khác", status: "draft", version: 2 });
		const late = await editor.call("PUT", `topics/${made.id}`, { version: 1, title: "Thiền tông" });
		expect(late.status).toBe(409);
		expect(late.error.code).toBe("conflict");
		expect(row(w, "SELECT title FROM topic WHERE id = ?", made.id)).toEqual({ title: "Thiền định" });
	});

	it("puts a group in order, and refuses a list that is no longer the group", async () => {
		const { editor, topic } = await world();
		const [a, b, c] = [await topic("A"), await topic("B"), await topic("C")];
		const sorted = await editor.call("PUT", "topics/order", { groupName: "Tu tập", ids: [c.id, a.id, b.id] });
		expect((sorted.data.topics as Raw[]).map((item) => item.title)).toEqual(["C", "A", "B"]);
		expect((await editor.call("PUT", "topics/order", { groupName: "Tu tập", ids: [a.id, b.id] })).status).toBe(409);
		expect((await editor.call("PUT", "topics/order", { groupName: "Tu tập", ids: [a.id, b.id, b.id] })).status).toBe(409);
	});
});

describe("tagging through the post form", () => {
	it("saves the tags with the post: version, revision and audit; nothing else about the post changes", async () => {
		const { w, editor, topic, tag } = await world();
		const [a, b] = [await topic("A"), await topic("B")];
		const before = row(w, "SELECT title, series_id, category_id, extra, published_date FROM post WHERE id = 'p1'");
		const saved = await tag("p1", [b.id, a.id]);
		expect(saved.status, JSON.stringify(saved.json)).toBe(200);
		expect(saved.data.version).toBe(2);
		expect(saved.data.topicIds).toEqual([a.id, b.id].sort());
		expect((await editor.call("GET", "posts/p1")).data.topicIds).toEqual([a.id, b.id].sort());
		expect(row(w, "SELECT title, series_id, category_id, extra, published_date FROM post WHERE id = 'p1'")).toEqual(before);
		expect(JSON.parse(row(w, "SELECT snapshot FROM revision WHERE entity_type = 'post' AND entity_id = 'p1' AND version = 2")!.snapshot as string).topicIds).toEqual([a.id, b.id].sort());
		expect(row(w, "SELECT data_after FROM audit_log WHERE action = 'post.update' AND entity_id = 'p1'")!.data_after).toContain(a.id);
		// Taking one off leaves the other's place in its topic alone.
		w.raw.prepare("UPDATE topic_item SET position = 7 WHERE topic_id = ? AND entity_id = 'p1'").run(b.id);
		expect((await tag("p1", [b.id])).status).toBe(200);
		expect(rows(w, "SELECT topic_id, position FROM topic_item WHERE entity_id = 'p1'")).toEqual([{ topic_id: b.id, position: 7 }]);
	});

	it("a save that does not name the tags keeps them; an unknown tag and an old version are refused and write nothing", async () => {
		const { w, editor, topic, tag } = await world();
		const a = await topic("A");
		await tag("p1", [a.id]);
		const renamed = await editor.call("PATCH", "posts/p1", { version: 2, title: "Tên mới" });
		expect(renamed.data.topicIds).toEqual([a.id]);
		const bad = await tag("p1", ["topic-khong-co"]);
		expect(bad.status).toBe(400);
		expect(bad.error.fields.topicIds).toBeTruthy();
		expect((await editor.call("PATCH", "posts/p1", { version: 1, topicIds: [] })).status).toBe(409);
		expect(links(w, a.id)).toEqual(["post:p1"]);
	});

	it("makes a post with tags and a temple, and a copy carries both", async () => {
		const { editor, topic } = await world();
		const a = await topic("A");
		const made = await editor.call("POST", "posts", { title: "Bài mới", section: "dong-chay-hoang-phap", categoryId: "post:dong-chay-hoang-phap:cong-tu", topicIds: [a.id], temple: "quynh-nhai" });
		expect(made.status, JSON.stringify(made.json)).toBe(200);
		expect(made.data).toMatchObject({ topicIds: [a.id], temple: "quynh-nhai" });
		const copy = await editor.call("POST", `posts/${made.data.id}/duplicate`, {});
		expect(copy.status, JSON.stringify(copy.json)).toBe(200);
		expect(copy.data).toMatchObject({ topicIds: [a.id], temple: "quynh-nhai" });
	});

	it("an old version brings its tags and temple back; a tag merged since comes back as the one it went into, a removed one is let go", async () => {
		const { w, editor, topic, tag } = await world();
		const [a, b, c] = [await topic("A"), await topic("B"), await topic("C")];
		await tag("p1", [a.id, c.id], { temple: "hoa-phuc" }); // version 2
		await tag("p1", [], { temple: "" }); // version 3
		expect(row(w, "SELECT temple FROM post WHERE id = 'p1'")).toEqual({ temple: "" });
		expect((await editor.call("POST", `topics/${a.id}/merge`, { version: 1, intoId: b.id, intoVersion: 1 })).status).toBe(200);
		expect((await editor.call("DELETE", `topics/${c.id}`)).status).toBe(204);
		const back = await editor.call("POST", "posts/p1/revisions/2/restore", { version: 3 });
		expect(back.status, JSON.stringify(back.json)).toBe(200);
		expect(back.data).toMatchObject({ topicIds: [b.id], temple: "hoa-phuc" });
	});

	it("a version made before the tags existed leaves them and the temple as they are", async () => {
		const { w, editor, topic, tag } = await world();
		const a = await topic("A");
		await editor.call("PATCH", "posts/p1", { version: 1, title: "Tên hai" }); // version 2
		const old = JSON.parse(row(w, "SELECT snapshot FROM revision WHERE entity_type = 'post' AND entity_id = 'p1' AND version = 2")!.snapshot as string);
		delete old.topicIds;
		delete old.temple;
		w.raw.prepare("UPDATE revision SET snapshot = ? WHERE entity_type = 'post' AND entity_id = 'p1' AND version = 2").run(JSON.stringify(old));
		await tag("p1", [a.id], { temple: "hoa-phuc", title: "Tên ba" }); // version 3
		const back = await editor.call("POST", "posts/p1/revisions/2/restore", { version: 3 });
		expect(back.status, JSON.stringify(back.json)).toBe(200);
		expect(back.data).toMatchObject({ title: "Tên hai", topicIds: [a.id], temple: "hoa-phuc" });
	});

	it("compares two versions by the names of the topics", async () => {
		const { editor, topic, tag } = await world();
		const a = await topic("Bố thí");
		await tag("p1", [a.id]);
		await tag("p1", []);
		const compared = await editor.call("GET", "posts/p1/revisions/2/diff/3");
		expect(compared.status, JSON.stringify(compared.json)).toBe(200);
		expect(JSON.stringify(compared.data)).toContain("Bố thí");
	});

	it("takes a temple only from the list", async () => {
		const { tag } = await world();
		expect((await tag("p1", [], { temple: "chua-khac" })).status).toBe(400);
		expect((await tag("p1", [], { temple: "hoa-phuc" })).data.temple).toBe("hoa-phuc");
	});
});

describe("tagging a statue", () => {
	it("saves with the statue's own version and history", async () => {
		const { w, editor, topic } = await world();
		const [a, b] = [await topic("A"), await topic("B")];
		const now = await editor.call("GET", "statues/statue-1");
		expect(now.data.topicIds).toEqual([]);
		const saved = await editor.call("PATCH", "statues/statue-1", { version: now.data.version, topicIds: [a.id, b.id] });
		expect(saved.status, JSON.stringify(saved.json)).toBe(200);
		expect(saved.data.topicIds).toEqual([a.id, b.id].sort());
		const renamed = await editor.call("PATCH", "statues/statue-1", { version: saved.data.version, name: "Đức Bổn Sư" });
		expect(renamed.data.topicIds).toEqual([a.id, b.id].sort());
		expect(links(w, a.id)).toEqual(["statue:statue-1"]);
		const made = await editor.call("POST", "statues", { name: "Tượng mới", topicIds: [b.id] });
		expect(made.data.topicIds).toEqual([b.id]);
		expect((await editor.call("PATCH", "statues/statue-1", { version: renamed.data.version, topicIds: ["khong-co"] })).status).toBe(400);
	});
});

describe("merging two topics", () => {
	it("moves every link, once each, keeps the order, and remembers where the topic went", async () => {
		const { w, editor, topic, tag } = await world();
		const [a, b, old] = [await topic("Bố thí ba la mật", { keywords: ["cho đi", "BỐ THÍ", "Cho Đi"] }), await topic("Bố thí"), await topic("Rất cũ")];
		expect((await editor.call("POST", `topics/${old.id}/merge`, { version: 1, intoId: a.id, intoVersion: 1 })).status).toBe(200); // a is at version 2
		await tag("p1", [a.id, b.id]);
		await tag("p2", [a.id]);
		await tag("p3", [b.id]);
		const statue = await editor.call("GET", "statues/statue-1");
		await editor.call("PATCH", "statues/statue-1", { version: statue.data.version, topicIds: [a.id] });
		const union = new Set([...links(w, a.id), ...links(w, b.id)]);
		const versions = rows(w, "SELECT id, version FROM post ORDER BY id");
		await editor.call("PUT", `topics/${b.id}/items`, { version: 1, items: [{ type: "post", id: "p3" }, { type: "post", id: "p1" }] }); // b at version 2

		const kept = await editor.call("POST", `topics/${a.id}/merge`, { version: 2, intoId: b.id, intoVersion: 2 });
		expect(kept.status, JSON.stringify(kept.json)).toBe(200);
		expect(new Set(links(w, b.id))).toEqual(union);
		expect(links(w, b.id)).toHaveLength(4);
		expect(links(w, a.id)).toEqual([]);
		expect((kept.data.items as Raw[]).map((item) => item.id).slice(0, 2)).toEqual(["p3", "p1"]);
		expect(kept.data).toMatchObject({ version: 3, keywords: ["Bố thí ba la mật", "cho đi", "Rất cũ"] });
		expect(row(w, "SELECT merged_into, deleted_at IS NOT NULL AS gone FROM topic WHERE id = ?", a.id)).toEqual({ merged_into: b.id, gone: 1 });
		expect(row(w, "SELECT merged_into FROM topic WHERE id = ?", old.id)).toEqual({ merged_into: b.id }); // no chain
		expect(rows(w, "SELECT id, version FROM post ORDER BY id")).toEqual(versions); // an open form of a post still saves
		expect((await editor.call("GET", "posts/p2")).data.topicIds).toEqual([b.id]);
		const log = JSON.parse(row(w, "SELECT data_before FROM audit_log WHERE action = 'topic.merge' AND entity_id = ?", a.id)!.data_before as string);
		expect(log.items).toEqual(["post:p1", "post:p2", "statue:statue-1"]);
		// A form opened before the merge still names the old tag: it saves as the one that stayed.
		expect((await tag("p2", [a.id])).data.topicIds).toEqual([b.id]);
	});

	it("refuses itself, a topic that is gone and an old version of either, and then changes nothing", async () => {
		const { w, editor, topic, tag } = await world();
		const [a, b] = [await topic("A"), await topic("B")];
		await tag("p1", [a.id]);
		expect((await editor.call("POST", `topics/${a.id}/merge`, { version: 1, intoId: a.id, intoVersion: 1 })).status).toBe(400);
		expect((await editor.call("POST", `topics/${a.id}/merge`, { version: 1, intoId: "khong-co", intoVersion: 1 })).status).toBe(400);
		expect((await editor.call("POST", `topics/${a.id}/merge`, { version: 9, intoId: b.id, intoVersion: 1 })).status).toBe(409);
		expect((await editor.call("POST", `topics/${a.id}/merge`, { version: 1, intoId: b.id, intoVersion: 9 })).status).toBe(409);
		expect(links(w, a.id)).toEqual(["post:p1"]);
		expect(links(w, b.id)).toEqual([]);
	});
});

describe("what a topic holds", () => {
	it("lists it in the site's order, counts what the site shows, and keeps a hand-made order", async () => {
		const { w, editor, topic, tag } = await world();
		const a = await topic("A");
		post(w, "nhap", "2026-06-01", "draft");
		for (const id of ["p1", "p2", "p3", "nhap"]) await tag(id, [a.id]);
		const seen = await editor.call("GET", `topics/${a.id}`);
		expect((seen.data.items as Raw[]).map((item) => item.id)).toEqual(["nhap", "p3", "p2", "p1"]);
		expect(seen.data).toMatchObject({ itemCount: 4, publicCount: 3 });
		const items = ["p1", "p2", "nhap", "p3"].map((id) => ({ type: "post", id }));
		const ordered = await editor.call("PUT", `topics/${a.id}/items`, { version: 1, items });
		expect((ordered.data.items as Raw[]).map((item) => item.id)).toEqual(["p1", "p2", "nhap", "p3"]);
		expect((await editor.call("PUT", `topics/${a.id}/items`, { version: 2, items: items.slice(1) })).status).toBe(409);
		post(w, "p4", "2026-07-01");
		await tag("p4", [a.id]);
		expect(((await editor.call("GET", `topics/${a.id}`)).data.items as Raw[]).map((item) => item.id)).toEqual(["p1", "p2", "nhap", "p3", "p4"]);
		// A post in the trash is not counted, and comes back with its tag.
		w.raw.prepare("UPDATE post SET deleted_at = '2026' WHERE id = 'p4'").run();
		expect((await editor.call("GET", "topics")).data.topics[0]).toMatchObject({ itemCount: 4, publicCount: 3 });
	});

	it("counts books once their table is there", async () => {
		const { w, editor, topic } = await world();
		const a = await topic("A");
		w.raw.prepare("INSERT INTO book (id, slug, title, status, draft_json) VALUES ('sach-1', 'sach-1', 'Sách một', 'published', '{}')").run();
		w.raw.prepare("INSERT INTO topic_item (topic_id, entity_type, entity_id) VALUES (?, 'book', 'sach-1')").run(a.id);
		expect((await editor.call("GET", `topics/${a.id}`)).data).toMatchObject({ itemCount: 1, publicCount: 1, items: [{ type: "book", title: "Sách một" }] });
		expect((await editor.call("GET", "topics")).data.topics[0]).toMatchObject({ itemCount: 1, publicCount: 1 });
	});
});

describe("the trash", () => {
	it("hides a topic's tags while it is there, through saves of the posts, and brings them back with it", async () => {
		const { w, editor, topic, tag } = await world();
		const [a, b] = [await topic("A"), await topic("B")];
		await tag("p1", [a.id]);
		expect((await editor.call("DELETE", `topics/${a.id}`)).status).toBe(204);
		expect((await editor.call("GET", "posts/p1")).data.topicIds).toEqual([]);
		await tag("p1", [b.id]);
		expect(links(w, a.id)).toEqual(["post:p1"]);
		expect(trashableOf("topic")).toMatchObject({ module: "topics", label: "Chủ đề" });
		const root = await w.as("root@example.test");
		const back = await root.call("POST", `trash/topic/${a.id}/restore`, {});
		expect(back.status, JSON.stringify(back.json)).toBe(200);
		expect((await editor.call("GET", "posts/p1")).data.topicIds).toEqual([a.id, b.id].sort());
	});
});

describe("the proposed list", () => {
	const all = PROPOSED_GROUPS.flatMap((group) => group.tags.map((tag) => ({ ...tag, group: group.name })));

	it("has every tag in one group only, with an address of its own and proper spelling", () => {
		expect(PROPOSED_GROUPS).toHaveLength(9);
		expect(new Set(all.map((tag) => tag.core)).size).toBe(all.length);
		expect(new Set(all.map((tag) => slugify(tag.title))).size).toBe(all.length);
		for (const tag of all) {
			expect(slugify(tag.title)).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
			expect(tag.title).toBe(tag.title.trim().normalize("NFC"));
			expect(tag.title).not.toMatch(/�|\?/);
		}
	});

	it("loads once; loading again changes nothing, and never writes over what somebody changed, merged, removed or made", async () => {
		const { w, editor, topic } = await world();
		const own = await topic(all[0].title, { groupName: "Mảng riêng", description: "Của tôi" });
		const first = await editor.call("POST", "topics/seed", {});
		expect(first.data).toEqual({ added: all.length - 1, skipped: 1, drafts: all.filter((tag) => tag.unsure).length });
		const list = (await editor.call("GET", "topics")).data as { groups: string[]; topics: (Raw & { id: string; version: number })[] };
		expect(list.topics).toHaveLength(all.length);
		expect(list.groups.slice(0, 9)).toEqual(PROPOSED_GROUPS.map((group) => group.name));
		expect(list.topics.find((item) => item.id === own.id)).toMatchObject({ groupName: "Mảng riêng", description: "Của tôi" });

		const [x, y, z] = list.topics.filter((item) => item.id !== own.id);
		await editor.call("PUT", `topics/${x.id}`, { version: 1, title: "Tên nhà chùa chọn", slug: "ten-nha-chua-chon" });
		await editor.call("DELETE", `topics/${y.id}`);
		await editor.call("POST", `topics/${z.id}/merge`, { version: 1, intoId: x.id, intoVersion: 2 });
		const before = rows(w, "SELECT * FROM topic ORDER BY id");
		expect((await editor.call("POST", "topics/seed", {})).data).toEqual({ added: 0, skipped: all.length, drafts: 0 });
		expect(rows(w, "SELECT * FROM topic ORDER BY id")).toEqual(before);
		expect(row(w, "SELECT COUNT(*) AS n FROM audit_log WHERE action = 'topic.seed'")).toEqual({ n: 1 });
	});
});
