// RV-30.6, RV-30.7, RV-28.5: V3 đọc chủ đề, pháp thoại liên quan và chùa của bài từ D1; chạy đúng cả khi D1 chưa có migration 0011.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { getTopic, listOpenTopics, mergedTopicPath, relatedTalks, templeNames, topicsOfItem } from "@/lib/topics/read";
import { endOfItem, markTemples, templeMarks, topicPaths } from "@/lib/topics/source";
import type { D1Like } from "@/lib/tlhp-content/sources/d1";
import { isoIn } from "../helpers/d1";
import { copyOfReal, rows, SKIP_REAL } from "../helpers/real-db";
import { book, openTopicsDb, post, statue, tag, talk, topic } from "../helpers/topics-db";

const broken: D1Like = { prepare: () => ({ bind() { return this; }, all: async () => { throw new Error("D1_ERROR: network connection lost"); } }) as never };

/** "niem-phat": ba bài, một tượng, một sách đang hiện; "vang": hai mục đang hiện và nhiều mục không hiện. */
function world() {
	const db = openTopicsDb();
	topic(db, "niem-phat", { title: "Niệm Phật", description: "Pháp môn niệm Phật.", position: 2 });
	topic(db, "vang", { title: "Vắng", position: 1 });
	post(db, "a", { published_date: "2026-01-01" });
	post(db, "b", { published_date: "2026-05-01", temple: "quynh-nhai" });
	talk(db, "c", { published_date: "2025-01-01", temple: "hoa-phuc" });
	statue(db, "s");
	book(db, "k");
	for (const id of ["a", "b"]) tag(db, "niem-phat", "post", id);
	tag(db, "niem-phat", "post", "c", 2);
	tag(db, "niem-phat", "statue", "s", 1);
	tag(db, "niem-phat", "book", "k");
	post(db, "nhap", { status: "draft" });
	post(db, "hen", { status: "scheduled", publish_at: isoIn(1) });
	post(db, "xoa", { deleted_at: isoIn(-1) });
	statue(db, "s-an", { status: "hidden" });
	book(db, "k-nhap", { status: "draft" });
	for (const id of ["a", "b", "nhap", "hen", "xoa", "mat"]) tag(db, "vang", "post", id);
	tag(db, "vang", "statue", "s-an");
	tag(db, "vang", "book", "k-nhap");
	return db;
}

test("chủ đề mở khi có ít nhất 3 mục đang hiện; mục nháp, hẹn giờ, đã xóa, ẩn hay không còn thì không tính", async () => {
	const open = await listOpenTopics(world());
	assert.deepEqual(open.map(({ slug, title, group, items }) => ({ slug, title, group, items })), [{ slug: "niem-phat", title: "Niệm Phật", group: "Tu tập – chuyển hóa", items: 5 }]);
	assert.equal(await getTopic(world(), "vang"), null);
	assert.equal(await getTopic(world(), "khong-co"), null);
});

test("chủ đề nháp, ẩn hay đã xóa thì không mở dù đủ mục", async () => {
	for (const over of [{ status: "draft" }, { status: "hidden" }, { deleted_at: isoIn(-1) }]) {
		const db = openTopicsDb();
		topic(db, "t", over);
		for (const id of ["a", "b", "c"]) { post(db, id); tag(db, "t", "post", id); }
		assert.equal(await getTopic(db, "t"), null);
		assert.deepEqual(await listOpenTopics(db), []);
		assert.deepEqual(await topicsOfItem(db, "post", "a"), []);
	}
});

test("lộ trình: mục admin đã xếp lên trước theo thứ tự, phần còn lại mới nhất trước; liên kết đúng trang của từng loại", async () => {
	const found = await getTopic(world(), "niem-phat");
	assert.deepEqual(found?.entries.map(({ type, href, kind }) => [type, href, kind]), [
		["statue", "/bao-tuong/tuong-s", "Bảo tượng"],
		["post", "/tri-tue-phat-phap/bai-c", "Pháp âm"],
		["post", "/dong-chay-hoang-phap/bai-b", "Bài viết"],
		["post", "/dong-chay-hoang-phap/bai-a", "Bài viết"],
		["book", "/tri-tue-phat-phap/sach-k", "Sách"],
	]);
	assert.equal(found?.description, "Pháp môn niệm Phật.");
});

test("nhóm chủ đề theo thứ tự danh mục, nhóm lạ đứng sau", async () => {
	const db = openTopicsDb();
	for (const id of ["a", "b", "c"]) post(db, id);
	for (const [id, group, position] of [["z", "Nhóm mới của chùa", 1], ["y", "Tu tập – chuyển hóa", 9], ["x", "Tâm lý – chữa lành", 5], ["w", "Tâm lý – chữa lành", 1], ["v", "", 1]] as const) {
		topic(db, id, { group_name: group, position });
		for (const p of ["a", "b", "c"]) tag(db, id, "post", p);
	}
	assert.deepEqual((await listOpenTopics(db)).map(({ slug }) => slug), ["w", "x", "y", "z", "v"]);
});

test("chủ đề đã gộp trỏ về chủ đề nhận khi chủ đề đó đang mở", async () => {
	const db = world();
	topic(db, "cu", { deleted_at: isoIn(-1), merged_into: "niem-phat" });
	topic(db, "cu-2", { deleted_at: isoIn(-1), merged_into: "vang" });
	assert.equal(await mergedTopicPath(db, "cu"), "/chu-de/niem-phat");
	assert.equal(await mergedTopicPath(db, "cu-2"), null);
	assert.equal(await mergedTopicPath(db, "vang"), null);
});

test("pháp thoại liên quan: cùng chủ đề, chung nhiều chủ đề hơn lên trước rồi mới nhất; bỏ chính nó, mục đã hiện và bài không phải pháp thoại", async () => {
	const db = openTopicsDb();
	topic(db, "t1");
	topic(db, "t2");
	// Chủ đề nháp vẫn là chủ đề đã gắn nhưng chưa công khai: không dùng để gợi ý.
	topic(db, "nhap", { status: "draft" });
	post(db, "goc");
	talk(db, "mot", { published_date: "2026-09-01" });
	talk(db, "hai", { published_date: "2024-01-01", category_id: "c-video", videos: JSON.stringify([{ id: "abcdefghijk", url: "https://www.youtube.com/watch?v=abcdefghijk" }]) });
	talk(db, "ba", { published_date: "2026-10-01" });
	talk(db, "ngoai", {});
	talk(db, "an", { status: "draft" });
	post(db, "bai-thuong", { section: "tri-tue-phat-phap" });
	for (const id of ["goc", "mot", "hai", "ba", "an", "bai-thuong"]) tag(db, "t1", "post", id);
	for (const id of ["goc", "hai"]) tag(db, "t2", "post", id);
	for (const id of ["goc", "ngoai"]) tag(db, "nhap", "post", id);
	const talks = await relatedTalks(db, "post", "goc");
	assert.deepEqual(talks.map(({ slug, kind, videoId }) => [slug, kind, videoId]), [["bai-hai", "Video", "abcdefghijk"], ["bai-ba", "Pháp âm", ""], ["bai-mot", "Pháp âm", ""]]);
	assert.deepEqual((await relatedTalks(db, "post", "goc", { exclude: ["/tri-tue-phat-phap/bai-hai"], limit: 1 })).map(({ slug }) => slug), ["bai-ba"]);
	assert.deepEqual(await relatedTalks(db, "statue", "goc"), []);
});

test("bài Pháp âm chỉ điền cột videos (không có extra.youtubeId) vẫn có nút phát; bài chỉ có extra.youtubeId như trước; có cả hai thì theo videos", async () => {
	const db = openTopicsDb();
	topic(db, "t");
	post(db, "goc");
	talk(db, "cot", { published_date: "2026-03-01", videos: JSON.stringify([{ id: "aaaaaaaaaaa", url: "https://www.youtube.com/watch?v=aaaaaaaaaaa" }]) });
	talk(db, "cu", { published_date: "2026-02-01", extra: JSON.stringify({ youtubeId: "bbbbbbbbbbb" }) });
	talk(db, "ca-hai", { published_date: "2026-01-01", videos: JSON.stringify([{ id: "ccccccccccc" }]), extra: JSON.stringify({ youtubeId: "ddddddddddd" }) });
	for (const id of ["goc", "cot", "cu", "ca-hai"]) tag(db, "t", "post", id);
	assert.deepEqual((await relatedTalks(db, "post", "goc")).map(({ slug, videoId }) => [slug, videoId]), [["bai-cot", "aaaaaaaaaaa"], ["bai-cu", "bbbbbbbbbbb"], ["bai-ca-hai", "ccccccccccc"]]);
});

test("mã video lạ không đi vào trang", async () => {
	const db = openTopicsDb();
	topic(db, "t");
	post(db, "goc");
	talk(db, "x", { videos: '[{"id":"\\"><script>"}]' });
	talk(db, "y", { videos: "không phải JSON" });
	for (const id of ["goc", "x", "y"]) tag(db, "t", "post", id);
	assert.deepEqual((await relatedTalks(db, "post", "goc")).map(({ videoId }) => videoId), ["", ""]);
});

test("chùa của bài: tên ngắn cho mã đã biết; để trống hay mã lạ thì không có dấu", async () => {
	const db = world();
	post(db, "la", { temple: "chua-khac" });
	assert.deepEqual([...(await templeNames(db))].sort(), [["b", "Quỳnh Nhai"], ["c", "Hòa Phúc"]]);
	const marks = await templeMarks({ db });
	assert.deepEqual(markTemples([{ id: "a" }, { id: "b" }], marks), [{ id: "a" }, { id: "b", templeMark: "Quỳnh Nhai" }]);
});

test("D1 chưa có migration 0011: mọi hàm trả rỗng, không ném lỗi, không ghi log", async (t) => {
	const log = t.mock.method(console, "error", () => {});
	const db = openTopicsDb({ topics: false, temple: false, books: false });
	post(db, "a");
	assert.deepEqual(await listOpenTopics(db), []);
	assert.equal(await getTopic(db, "niem-phat"), null);
	assert.equal(await mergedTopicPath(db, "niem-phat"), null);
	assert.deepEqual(await topicsOfItem(db, "post", "a"), []);
	assert.deepEqual(await relatedTalks(db, "post", "a"), []);
	assert.equal((await templeMarks({ db })).size, 0);
	assert.deepEqual(await endOfItem("post", "a", [], { db }), { topics: [], talks: [] });
	assert.deepEqual(await topicPaths(db), []);
	assert.equal(log.mock.callCount(), 0);
});

test("chưa có bảng sách: chủ đề vẫn chạy với bài và tượng", async () => {
	const db = openTopicsDb({ books: false });
	topic(db, "t");
	for (const id of ["a", "b", "c"]) { post(db, id); tag(db, "t", "post", id); }
	tag(db, "t", "book", "k");
	assert.equal((await getTopic(db, "t"))?.items, 3);
	assert.equal((await listOpenTopics(db))[0].items, 3);
});

test("D1 lỗi: phần thêm vào trang cũ thành rỗng và có ghi log; trang của chủ đề thì ném lỗi, không thành 404 bị lưu đệm", async (t) => {
	const log = t.mock.method(console, "error", () => {});
	assert.deepEqual(await endOfItem("post", "a", [], { db: broken }), { topics: [], talks: [] });
	assert.equal((await templeMarks({ db: broken })).size, 0);
	assert.deepEqual(await topicPaths(broken), []);
	assert.equal(log.mock.callCount(), 3);
	await assert.rejects(getTopic(broken, "x"), /network/);
	await assert.rejects(listOpenTopics(broken), /network/);
});

test("D1 chậm: trang bài không đợi quá hạn", async () => {
	const slow: D1Like = { prepare: () => ({ bind() { return this; }, all: () => new Promise(() => {}) }) as never };
	assert.deepEqual(await endOfItem("post", "a", [], { db: slow, timeoutMs: 20 }), { topics: [], talks: [] });
	assert.equal((await templeMarks({ db: slow, timeoutMs: 20 })).size, 0);
});

test("sitemap: /chu-de và các chủ đề đang mở; không có chủ đề nào mở thì không thêm gì", async () => {
	assert.deepEqual(await topicPaths(world()), [{ path: "/chu-de" }, { path: "/chu-de/niem-phat" }]);
	assert.deepEqual(await topicPaths(openTopicsDb()), []);
});

const WWW = process.env.TLHP_WWW_SRC;
const MIGRATION = WWW ? path.resolve(WWW, "../migrations/0011_chu-de-va-chua.sql") : "";
test("migration 0011 của admin có đủ bảng và cột mà V3 đọc", { skip: MIGRATION && existsSync(MIGRATION) ? false : "TLHP_WWW_SRC chưa đặt hoặc chưa có migration 0011" }, () => {
	const sql = readFileSync(MIGRATION, "utf8");
	for (const column of ["slug", "title", "group_name", "description", "position", "status", "merged_into", "deleted_at", "topic_id", "entity_type", "entity_id"]) assert.match(sql, new RegExp(`\`${column}\``));
	assert.match(sql, /ALTER TABLE `post` ADD `temple`/);
});

test("trên bản chép dữ liệu thật: gắn 5 mục thì chủ đề mở, bài thật có trong lộ trình", { skip: SKIP_REAL }, async (t) => {
	const copy = copyOfReal();
	t.after(() => copy.close());
	if (!rows(copy.sqlite, "select name from sqlite_master where name = 'topic'").length) {
		assert.deepEqual(await listOpenTopics(copy.d1), []);
		assert.equal((await templeMarks({ db: copy.d1 })).size, 0);
		return;
	}
	copy.sqlite.exec(`insert into topic (id, slug, title, status) values ('thu-v3', 'thu-v3-chu-de', 'Thử', 'published');
		insert into topic_item (topic_id, entity_type, entity_id) select 'thu-v3', 'post', id from post where status = 'published' and deleted_at is null limit 4;
		insert into topic_item (topic_id, entity_type, entity_id) select 'thu-v3', 'statue', id from statue where status = 'published' and deleted_at is null limit 1;`);
	const found = await getTopic(copy.d1, "thu-v3-chu-de");
	assert.equal(found?.items, 5);
	assert.ok(found?.entries.every((item) => item.title && item.href.startsWith("/")));
});
