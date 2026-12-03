// Bộ (series), loại bài và cài đặt trang Trí Tuệ Phật Pháp qua lớp đọc của V3 (bản chép của www, hợp đồng: tasks/trang-tri-tue-hop-dong.md của admin).
// Bảng `series` và hai cột của `post` thuộc migration 0006 (nhánh khác viết): test thêm chúng bằng đúng SQL của hợp đồng để kiểm nhánh
// "đã có bảng", và để nguyên (như D1 thật trước khi chạy migration) để kiểm nhánh "chưa có": không ném lỗi, không ghi nhật ký lỗi.
import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { createD1Repository } from "@/lib/tlhp-content/sources/d1";
import { repositoryFromFiles } from "@/lib/tlhp-content/repository";
import { createFileLoaders } from "@/lib/tlhp-content/sources/files";
import type { Post } from "@/lib/tlhp-content/types";
import { createFakeD1, type FakeD1 } from "../helpers/d1";

const SECTION = "tri-tue-phat-phap";
const CONTRACT_0006 = `
create table series (
  id text primary key not null, slug text not null, section text not null, title text not null, description text not null default '',
  cover_media_id text references media(id), position integer not null default 0, status text not null default 'published', version integer not null default 1,
  created_at text, updated_at text, created_by text, updated_by text, deleted_at text, deleted_by text);
create unique index series_section_slug on series (section, slug) where deleted_at is null;
alter table post add series_id text references series(id);
alter table post add series_position integer not null default 0;
create index post_series on post (series_id, series_position);`;

afterEach(() => mock.restoreAll());

/** Năm bài Trí Tuệ: ba pháp âm (1-3), một video (4), một bài viết (5). */
function world({ with0006 = false } = {}): FakeD1 {
	const db = createFakeD1();
	const cats: [string, string][] = [["phap-am", "Pháp Âm"], ["video-phat-phap", "Video Phật Pháp"], ["bai-viet", "Bài viết"]];
	for (const [slug, name] of cats) db.insert("category", { id: `post:${SECTION}:${slug}`, slug, name, kind: "post", section: SECTION });
	const rows: [string, string][] = [["1", "phap-am"], ["2", "phap-am"], ["3", "phap-am"], ["4", "video-phat-phap"], ["5", "bai-viet"]];
	for (const [id, cat] of rows) db.insert("post", { id, slug: `bai-${id}`, title: `Bài ${id}`, section: SECTION, category_id: `post:${SECTION}:${cat}`, published_date: `2026-10-${10 + Number(id)}`, legacy_views: 10 });
	if (with0006) db.exec(CONTRACT_0006);
	return db;
}
const addSeries = (db: FakeD1, id: string, slug: string, extra: Record<string, unknown> = {}) => db.insert("series", { id, slug, section: SECTION, title: `Bộ ${slug}`, description: `Mô tả ${slug}`, position: 0, status: "published", ...extra });
const link = (db: FakeD1, post: string, series: string | null, position = 0) => db.exec(`update post set series_id = ${series ? `'${series}'` : "null"}, series_position = ${position} where id = '${post}'`);

function seriesWorld(): FakeD1 {
	const db = world({ with0006: true });
	addSeries(db, "s1", "bo-phap-am", { position: 2 });
	addSeries(db, "s2", "bo-video", { position: 1 });
	[["1", 2], ["2", 1], ["3", 3]].forEach(([id, position]) => link(db, String(id), "s1", Number(position)));
	link(db, "4", "s2", 1);
	return db;
}

test("D1 chưa có migration 0006: không có bộ, không lỗi, không ghi nhật ký lỗi, bài vẫn đọc được", async () => {
	const error = mock.method(console, "error", () => {});
	const repo = createD1Repository(world());
	assert.deepEqual(await repo.listSeries(SECTION), []);
	assert.equal(await repo.getSeries(SECTION, "bo-a"), null);
	const { items } = await repo.listPosts({ section: SECTION, excludeSeriesParts: true });
	assert.equal(items.length, 5);
	assert.ok(items.every((item) => item.series === null));
	assert.equal((await repo.getPostBySlug("bai-1", SECTION))?.series, null);
	assert.equal(error.mock.callCount(), 0);
});

test("lọc theo loại: theo slug chuyên mục và theo trường đã lưu của bài (pháp âm, YouTube, sách)", async () => {
	const db = world();
	db.exec(`update post set extra = '{"audioUrl":"https://x.example/a.mp3","duration":"10:00"}' where id = '5'`);
	db.exec(`update post set extra = '{"book":{"title":"Sách","author":"A"}}' where id = '1'`);
	const repo = createD1Repository(db);
	const ids = async (kind: "audio" | "video" | "book" | "article") => (await repo.listPosts({ section: SECTION, kind, sort: "oldest" })).items.map((item) => item.id);
	assert.deepEqual(await ids("audio"), ["2", "3", "5"]);
	assert.deepEqual(await ids("video"), ["4"]);
	assert.deepEqual(await ids("book"), ["1"]);
	assert.deepEqual(await ids("article"), []);
});

test("bộ: danh sách theo vị trí, chỉ đếm phần đang hiển thị, lượt xem và ngày mới nhất của các phần", async () => {
	const list = await createD1Repository(seriesWorld()).listSeries(SECTION);
	assert.deepEqual(list.map((item) => item.slug), ["bo-video", "bo-phap-am"]);
	const bo = list[1];
	assert.equal(bo.partCount, 3);
	assert.equal(bo.kind, "audio");
	assert.equal(bo.latestDate, "2026-10-13");
	assert.equal(bo.viewsTotal, 30);
	assert.equal(bo.coverUrl, null);
	assert.equal(bo.description, "Mô tả bo-phap-am");
	assert.deepEqual(await createD1Repository(seriesWorld()).listSeries("dong-chay-hoang-phap"), []);
});

test("bộ: getSeries trả các phần theo series_position, mỗi phần biết bộ của mình", async () => {
	const repo = createD1Repository(seriesWorld());
	const detail = await repo.getSeries(SECTION, "bo-phap-am");
	assert.deepEqual(detail?.parts.map((part) => part.id), ["2", "1", "3"]);
	assert.deepEqual(detail?.parts[0].series, { id: "s1", slug: "bo-phap-am", title: "Bộ bo-phap-am", position: 1, count: 3 });
	assert.equal(await repo.getSeries(SECTION, "khong-co"), null);
	assert.equal(await repo.getSeries("dong-chay-hoang-phap", "bo-phap-am"), null);
	assert.deepEqual((await repo.getPostBySlug("bai-2", SECTION))?.series, { id: "s1", slug: "bo-phap-am", title: "Bộ bo-phap-am", position: 1, count: 3 });
});

test("bộ chỉ đếm phần đang hiển thị: nháp và thùng rác không tính; bộ hết phần thì biến mất", async () => {
	const db = seriesWorld();
	db.exec("update post set status = 'draft' where id = '1'");
	db.exec("update post set deleted_at = '2026-11-01T00:00:00Z' where id = '3'");
	db.exec("update post set deleted_at = '2026-11-01T00:00:00Z' where id = '4'");
	const repo = createD1Repository(db);
	const detail = await repo.getSeries(SECTION, "bo-phap-am");
	assert.equal(detail?.partCount, 1);
	assert.deepEqual(detail?.parts.map((part) => part.id), ["2"]);
	assert.equal(detail?.parts[0].series?.count, 1);
	assert.equal(detail?.viewsTotal, 10);
	assert.deepEqual((await repo.listSeries(SECTION)).map((item) => item.id), ["s1"]);
	assert.equal(await repo.getSeries(SECTION, "bo-video"), null);
});

test("bộ nháp hoặc đã xóa không hiện ở đâu; bài của nó là bài thường", async () => {
	const db = seriesWorld();
	db.exec("update series set status = 'draft' where id = 's1'");
	db.exec("update series set deleted_at = '2026-11-01T00:00:00Z' where id = 's2'");
	const repo = createD1Repository(db);
	assert.deepEqual(await repo.listSeries(SECTION), []);
	assert.equal(await repo.getSeries(SECTION, "bo-phap-am"), null);
	const { items } = await repo.listPosts({ section: SECTION, excludeSeriesParts: true });
	assert.deepEqual(items.map((item) => item.id).sort(), ["1", "2", "3", "4", "5"]);
});

test("excludeSeriesParts chỉ giữ bài không thuộc bộ nào; mặc định hoặc false thì đủ mọi bài; kết hợp với kind", async () => {
	const repo = createD1Repository(seriesWorld());
	assert.deepEqual((await repo.listPosts({ section: SECTION, excludeSeriesParts: true })).items.map((item) => item.id), ["5"]);
	assert.equal((await repo.listPosts({ section: SECTION })).total, 5);
	assert.equal((await repo.listPosts({ section: SECTION, excludeSeriesParts: false })).total, 5);
	assert.equal((await repo.listPosts({ section: SECTION, kind: "audio", excludeSeriesParts: true })).total, 0);
	assert.equal((await repo.listPosts({ section: SECTION, kind: "audio" })).total, 3);
});

test("cài đặt trang: bản đã xuất bản; có draft thì nháp đè lên; khóa lạ, trang khác, giá trị không phải JSON bị bỏ", async () => {
	const db = createFakeD1();
	const set = (key: string, value: unknown) => db.insert("setting", { key, value: typeof value === "string" ? value : JSON.stringify(value) });
	set("page.tri-tue.header", { title: "Đang chạy" });
	set("page.tri-tue.header.draft", { title: "Bản nháp" });
	set("page.tri-tue.audio", { title: "Pháp âm", count: 5 });
	set("page.tri-tue.video.draft", { title: "Chỉ có nháp" });
	set("page.tri-tue.unknown", { x: 1 });
	set("page.tri-tue-khac", { x: 1 });
	set("home.hero", { slides: [] });
	set("page.tri-tue.book", "không phải JSON {");
	const repo = createD1Repository(db);
	assert.deepEqual(await repo.getTriTueSettings(), { header: { title: "Đang chạy" }, audio: { title: "Pháp âm", count: 5 } });
	assert.deepEqual(await createD1Repository(db).getTriTueSettings({ draft: true }), { header: { title: "Bản nháp" }, audio: { title: "Pháp âm", count: 5 }, video: { title: "Chỉ có nháp" } });
	assert.deepEqual(await createD1Repository(createFakeD1()).getTriTueSettings(), {});
});

test("snapshot và B2 trả rỗng: không bộ, không cài đặt, mọi bài không thuộc bộ nào", async () => {
	const post = (id: string, cat: string, patch: Partial<Post> = {}) => ({ id, slug: `bai-${id}`, title: `Bài ${id}`, subtitle: "", section: SECTION, category: { slug: cat, name: cat }, author: "", publishedDate: `2026-10-0${id}`, views: 0, thumbnail: null, banner: null, summary: "", galleryCount: 0, pinned: false, intro: "", contentHtml: "", keywords: [], gallery: [], videos: [], seoTitle: "", seoDescription: "", ogImage: null, extra: { audio: null, youtubeId: null, book: null }, related: [], ...patch }) as Post;
	const repo = repositoryFromFiles({ ...createFileLoaders(async () => null), posts: async () => [post("1", "phap-am"), post("2", "video-phat-phap"), post("3", "bai-viet", { extra: { audio: null, youtubeId: "dQw4w9WgXcQ", book: null } })] });
	assert.deepEqual(await repo.listSeries(SECTION), []);
	assert.equal(await repo.getSeries(SECTION, "bat-ky"), null);
	assert.deepEqual(await repo.getTriTueSettings(), {});
	assert.deepEqual(await repo.getTriTueSettings({ draft: true }), {});
	const { items } = await repo.listPosts({ section: SECTION, excludeSeriesParts: true, sort: "oldest" });
	assert.deepEqual(items.map((item) => [item.id, item.kind, item.series]), [["1", "audio", null], ["2", "video", null], ["3", "video", null]]);
	assert.equal((await repo.listPosts({ kind: "video" })).total, 2);
});
