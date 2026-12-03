// PostSummary.media (thời lượng pháp âm, bìa và tác giả sách) và resolveMediaUrls qua lớp đọc của V3; đối chiếu www khi có TLHP_WWW_SRC.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import { createD1Repository } from "@/lib/tlhp-content/sources/d1";
import { createFakeD1 } from "../helpers/d1";

const S = "tri-tue-phat-phap";
const WWW = process.env.TLHP_WWW_SRC;
const SKIP_WWW: string | false = WWW && existsSync(path.join(WWW, "libs/content/sources/d1.ts")) ? false : "TLHP_WWW_SRC chưa đặt: bỏ qua so khớp với www";

function world() {
	const db = createFakeD1();
	for (const slug of ["phap-am", "an-pham-sach", "bai-viet"]) db.insert("category", { id: `post:${slug}`, slug, name: slug, kind: "post", section: S });
	const add = (id: string, cat: string, extra?: string) => db.insert("post", { id, slug: `bai-${id}`, title: `Bài ${id}`, section: S, category_id: `post:${cat}`, published_date: `2026-10-0${id}`, ...(extra ? { extra } : {}) });
	add("1", "phap-am", JSON.stringify({ audioUrl: "https://x.example/a.mp3", duration: "45:10" }));
	add("2", "an-pham-sach", JSON.stringify({ book: { title: "Sách", author: "Tác giả", coverMediaId: "m1" } }));
	add("3", "bai-viet");
	add("4", "an-pham-sach", JSON.stringify({ book: { title: "Không bìa" } }));
	db.insert("media", { id: "m1", r2_key: "bia/s.webp", url: null });
	db.insert("media", { id: "m2", r2_key: null, url: "https://x.example/x.jpg" });
	return db;
}

test("media của bài trong danh sách: thời lượng, bìa, tác giả; bài khác không có khóa media", async () => {
	const items = (await createD1Repository(world()).listPosts({ section: S })).items;
	const by = Object.fromEntries(items.map((item) => [item.id, item]));
	assert.deepEqual(by["1"].media, { duration: "45:10" });
	assert.match(String(by["2"].media?.cover), /bia\/s\.webp$/);
	assert.equal(by["2"].media?.bookAuthor, "Tác giả");
	assert.deepEqual(by["4"].media, { cover: null });
	assert.equal("media" in by["3"], false);
});

test("cột extra hỏng không làm đổ danh sách", async () => {
	const db = world();
	db.exec("update post set extra = 'không phải JSON' where id = '2'");
	assert.equal((await createD1Repository(db).listPosts({ section: S })).items.length, 4);
});

test("resolveMediaUrls: id sang địa chỉ, bỏ id lạ, rỗng, trùng; đọc theo lô", async () => {
	const db = world();
	const repo = createD1Repository(db);
	const out = await repo.resolveMediaUrls(["m1", "m2", "m1", "", "khong-co"]);
	assert.deepEqual(Object.keys(out).sort(), ["m1", "m2"]);
	assert.match(out.m1, /bia\/s\.webp$/);
	assert.deepEqual(await repo.resolveMediaUrls([]), {});
	const ids = Array.from({ length: 250 }, (_, i) => `x${i}`);
	ids.forEach((id) => db.insert("media", { id, r2_key: `k/${id}`, url: null }));
	assert.equal(Object.keys(await createD1Repository(db).resolveMediaUrls(ids)).length, 250);
});

test("V3 và www trả cùng media và cùng địa chỉ ảnh", { skip: SKIP_WWW }, async () => {
	const www = (await import(pathToFileURL(path.join(WWW as string, "libs/content/sources/d1.ts")).href)) as { createD1Repository: typeof createD1Repository };
	const db = world();
	assert.equal(JSON.stringify(await createD1Repository(db).listPosts({ section: S })), JSON.stringify(await www.createD1Repository(db).listPosts({ section: S })));
	const ids = ["m1", "m2", "khong-co"];
	assert.deepEqual(await createD1Repository(db).resolveMediaUrls(ids), await www.createD1Repository(db).resolveMediaUrls(ids));
});
