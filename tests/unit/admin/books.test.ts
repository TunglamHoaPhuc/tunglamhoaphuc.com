// The screen Sách over HTTP (RV-24.3): draft and publish kept apart, order, addresses, the trash, the PDF and the groups of the old books.
import { beforeEach, describe, expect, it } from "vitest";
import { affectsPublicSite } from "../../../src/admin/http/publicEffect";
import { isPdf } from "../../../src/admin/books/extras";
import { emptyMeta, OLD_BOOKS, READER_GROUPS, readMeta, readPublished } from "../../../src/libs/books/document";
import type { BookDetail, ChapterDetail } from "../../../src/admin/books/types";
import { contentWorld } from "../helpers/contentWorld";

type World = Awaited<ReturnType<typeof contentWorld>>;
type Client = Awaited<ReturnType<World["as"]>>;
let w: World;
let editor: Client;
let clock: { now: Date };

const row = (sql: string, ...args: (string | number)[]) => ({ ...(w.raw.prepare(sql).get(...args) as Record<string, unknown>) });
const PDF = new TextEncoder().encode(`%PDF-1.4\n${"x".repeat(200)}\n%%EOF\n`);

/** Every call a second later, as people do: "changed since the publish" is told by time. */
async function call<T = BookDetail>(client: Client, method: string, path: string, body?: unknown): Promise<T> {
	clock.now = new Date(clock.now.getTime() + 1000);
	const answer = await client.call(method, path, body);
	if (answer.status >= 300) throw new Error(`${method} ${path}: ${answer.status} ${JSON.stringify(answer.error)}`);
	return answer.data as T;
}
async function chapterOf(volumeId: string, title: string, bodyHtml: string): Promise<ChapterDetail> {
	const made = await call<ChapterDetail>(editor, "POST", `book-volumes/${volumeId}/chapters`, { title });
	return call<ChapterDetail>(editor, "PUT", `book-chapters/${made.id}`, { version: made.version, title, bodyHtml });
}
/** A book with two chapters, published. */
async function published(title = "Sách thử"): Promise<{ book: BookDetail; chapters: ChapterDetail[] }> {
	const made = await call(editor, "POST", "books", { title });
	const chapters = [await chapterOf(made.volumes[0].id, "Mở đầu", "<p>Một</p>"), await chapterOf(made.volumes[0].id, "Mở đầu", "<p>Hai</p>")];
	const book = await call(editor, "POST", `books/${made.id}/publish`, { version: made.version });
	return { book, chapters };
}

beforeEach(async () => {
	w = await contentWorld();
	clock = { now: new Date("2026-12-25T03:00:00.000Z") };
	w.deps.now = () => clock.now;
	editor = await w.as("editor@example.test");
});

describe("a book from draft to the site", () => {
	it("starts as a draft with one volume, PDF off, and nothing the public can read", async () => {
		const book = await call(editor, "POST", "books", { title: "Pháp Hoa Giảng Giải" });
		expect(book).toMatchObject({ slug: "phap-hoa-giang-giai", status: "draft", slugLocked: false, hasChanges: true, meta: emptyMeta("Pháp Hoa Giảng Giải") });
		expect(book.volumes.map((volume) => volume.title)).toEqual(["Quyển 1"]);
		expect(row("SELECT published_json, published_at FROM book")).toEqual({ published_json: null, published_at: null });
		expect(row("SELECT action FROM audit_log WHERE entity_type = 'book'")).toEqual({ action: "book.create" });
	});

	it("is refused by a publish while it has no chapter, or a chapter without text (named)", async () => {
		const book = await call(editor, "POST", "books", { title: "A" });
		expect((await editor.call("POST", `books/${book.id}/publish`, { version: book.version })).error).toMatchObject({ code: "not_ready" });
		await call(editor, "POST", `book-volumes/${book.volumes[0].id}/chapters`, { title: "Chương trống" });
		expect((await editor.call("POST", `books/${book.id}/publish`, { version: book.version })).error.message).toContain("Chương trống");
	});

	it("publishes a copy: later edits of the book, a chapter, the order and a deletion show only after the next publish", async () => {
		const { book, chapters } = await published();
		expect(book).toMatchObject({ status: "published", hasChanges: false, slugLocked: true });
		expect(chapters.map((chapter) => chapter.slug)).toEqual(["mo-dau", "mo-dau-2"]);
		const copy = () => readPublished(row("SELECT published_json FROM book").published_json)!;
		expect(copy().volumes[0].chapters.map((chapter) => chapter.id)).toEqual(chapters.map((chapter) => chapter.id));

		await call(editor, "PUT", `book-chapters/${chapters[0].id}`, { version: chapters[0].version, title: "Lời dẫn", bodyHtml: "<p>Mới</p>" });
		expect(row("SELECT body_html, published_html FROM book_chapter WHERE id = ?", chapters[0].id)).toEqual({ body_html: "<p>Mới</p>", published_html: "<p>Một</p>" });
		let now = await call(editor, "GET", `books/${book.id}`);
		expect(now.hasChanges).toBe(true);
		now = await call(editor, "PUT", `books/${book.id}`, { version: now.version, meta: { ...now.meta, title: "Tên mới" } });
		expect(row("SELECT title FROM book")).toEqual({ title: "Sách thử" });
		now = await call(editor, "PUT", `books/${book.id}/order`, { version: now.version, volumes: [{ id: now.volumes[0].id, chapters: [chapters[1].id, chapters[0].id] }] });
		expect(copy().title).toBe("Sách thử");
		expect(copy().volumes[0].chapters.map((chapter) => chapter.title)).toEqual(["Mở đầu", "Mở đầu"]);

		await call(editor, "POST", `books/${book.id}/publish`, { version: now.version });
		expect(row("SELECT title FROM book")).toEqual({ title: "Tên mới" });
		expect(copy().volumes[0].chapters.map((chapter) => chapter.title)).toEqual(["Mở đầu", "Lời dẫn"]);

		now = await call(editor, "DELETE", `book-chapters/${chapters[1].id}`);
		expect(now.hasChanges).toBe(true);
		expect(row("SELECT published_html FROM book_chapter WHERE id = ?", chapters[1].id).published_html).toBe("<p>Hai</p>");
		await call(editor, "POST", `books/${book.id}/publish`, { version: now.version });
		expect(row("SELECT published_html FROM book_chapter WHERE id = ?", chapters[1].id).published_html).toBeNull();
		expect(copy().volumes[0].chapters).toHaveLength(1);
	});

	it("comes off the site and goes back up", async () => {
		const { book } = await published();
		const hidden = await call(editor, "POST", `books/${book.id}/unpublish`, { version: book.version });
		expect(hidden.status).toBe("hidden");
		expect((await editor.call("POST", `books/${book.id}/unpublish`, { version: hidden.version })).status).toBe(409);
		expect((await call(editor, "POST", `books/${book.id}/publish`, { version: hidden.version })).status).toBe("published");
	});

	it("cleans what the editor sends and keeps the pictures of the draft and of the published text in use", async () => {
		const made = await call(editor, "POST", "books", { title: "A" });
		const chapter = await chapterOf(made.volumes[0].id, "C", '<p onclick="x()">Chữ<script>alert(1)</script></p><img data-media-id="media-a" src="/anh-goc/tlhp-media/cms/media-a/v1/sen.webp">');
		expect(chapter.bodyHtml).not.toMatch(/script|onclick/);
		const uses = () => (w.raw.prepare("SELECT media_id, field FROM media_usage WHERE entity_type = 'book_chapter' ORDER BY field, media_id").all() as { media_id: string; field: string }[]).map((use) => `${use.field}:${use.media_id}`);
		expect(uses()).toEqual(["draft:media-a"]);
		await call(editor, "POST", `books/${made.id}/publish`, { version: made.version });
		await call(editor, "PUT", `book-chapters/${chapter.id}`, { version: chapter.version, title: "C", bodyHtml: "<p>Không ảnh</p>" });
		expect(uses()).toEqual(["published:media-a"]);
	});
});

describe("two people, addresses and order", () => {
	it("a save that comes too late is a 409 and writes nothing", async () => {
		const book = await call(editor, "POST", "books", { title: "A" });
		await call(editor, "PUT", `books/${book.id}`, { version: 1, meta: { ...book.meta, author: "Một" } });
		const late = await editor.call("PUT", `books/${book.id}`, { version: 1, meta: { ...book.meta, author: "Hai" } });
		expect([late.status, late.error.code]).toEqual([409, "conflict"]);
		const chapter = await chapterOf(book.volumes[0].id, "C", "<p>x</p>");
		expect((await editor.call("PUT", `book-chapters/${chapter.id}`, { version: 1, title: "C", bodyHtml: "" })).status).toBe(409);
	});

	it("refuses the address of a fixed page, an article, a category or another book, but gives a free one from the title, and takes over an old book's", async () => {
		w.raw.prepare("INSERT INTO post (id, slug, title, section, status, published_date) VALUES ('p1', 'bai-co-san', 'x', 'tri-tue-phat-phap', 'published', '2026-01-01')").run();
		const first = await call(editor, "POST", "books", { title: "Bài có sẵn" });
		expect(first.slug).toBe("bai-co-san-2");
		for (const slug of ["bo", "hoc-tieng-tang", "phap-am", "bai-co-san"]) expect((await editor.call("PUT", `books/${first.id}`, { version: 1, slug, meta: first.meta })).error.code).toBe("slug_taken");
		const moved = await call(editor, "PUT", `books/${first.id}`, { version: 1, slug: OLD_BOOKS[0].slug, meta: first.meta });
		expect(moved.slug).toBe(OLD_BOOKS[0].slug);
		const second = await call(editor, "POST", "books", { title: "B" });
		expect((await editor.call("PUT", `books/${second.id}`, { version: 1, slug: OLD_BOOKS[0].slug, meta: second.meta })).error.code).toBe("slug_taken");
	});

	it("locks the address of a book and of a chapter once they have been on the site", async () => {
		const { book, chapters } = await published();
		expect((await editor.call("PUT", `books/${book.id}`, { version: book.version, slug: "khac", meta: book.meta })).error.code).toBe("slug_locked");
		expect((await editor.call("PUT", `book-chapters/${chapters[0].id}`, { version: chapters[0].version, title: "x", slug: "khac", bodyHtml: "" })).error.code).toBe("slug_locked");
	});

	it("moves chapters between volumes, and refuses an order that does not hold exactly what is there", async () => {
		const { book, chapters } = await published();
		const two = await call(editor, "POST", `books/${book.id}/volumes`, { title: "Quyển 2" });
		const [v1, v2] = two.volumes.map((volume) => volume.id);
		const [a, b] = chapters.map((chapter) => chapter.id);
		for (const volumes of [[{ id: v1, chapters: [a] }, { id: v2, chapters: [] }], [{ id: v1, chapters: [a, a, b] }, { id: v2, chapters: [] }], [{ id: v1, chapters: [a, b] }]]) {
			expect((await editor.call("PUT", `books/${book.id}/order`, { version: two.version, volumes })).status).toBe(409);
		}
		const moved = await call(editor, "PUT", `books/${book.id}/order`, { version: two.version, volumes: [{ id: v2, chapters: [b] }, { id: v1, chapters: [a] }] });
		expect(moved.volumes.map((volume) => [volume.id, volume.chapters.map((chapter) => chapter.id)])).toEqual([[v2, [b]], [v1, [a]]]);
		expect(await call<ChapterDetail>(editor, "GET", `book-chapters/${a}`)).toMatchObject({ prevId: b, nextId: null });
	});
});

describe("the trash", () => {
	it("a volume goes only when empty; a chapter comes back only after its volume", async () => {
		const { book, chapters } = await published();
		const volume = book.volumes[0].id;
		expect((await editor.call("DELETE", `book-volumes/${volume}`)).error.code).toBe("not_empty");
		for (const chapter of chapters) await call(editor, "DELETE", `book-chapters/${chapter.id}`);
		await call(editor, "DELETE", `book-volumes/${volume}`);
		const root = await w.as("root@example.test");
		expect((await root.call("POST", `trash/book_chapter/${chapters[0].id}/restore`)).error.code).toBe("volume_deleted");
		expect((await root.call("POST", `trash/book_volume/${volume}/restore`)).status).toBe(200);
		expect((await root.call("POST", `trash/book_chapter/${chapters[0].id}/restore`)).status).toBe(200);
	});

	it("a text the site still reads cannot be removed for good; a book goes with everything it holds", async () => {
		const { book, chapters } = await published();
		await call(editor, "DELETE", `book-chapters/${chapters[0].id}`);
		const root = await w.as("root@example.test");
		expect((await root.call("DELETE", `trash/book_chapter/${chapters[0].id}`)).error.code).toBe("still_live");
		await call(editor, "DELETE", `books/${book.id}`);
		expect((await root.call("DELETE", `trash/book/${book.id}`)).status).toBeLessThan(300);
		for (const table of ["book", "book_volume", "book_chapter"]) expect([table, row(`SELECT COUNT(*) AS n FROM ${table}`).n]).toEqual([table, 0]);
		expect(row("SELECT COUNT(*) AS n FROM revision WHERE entity_type LIKE 'book%'").n).toBe(0);
	});
});

describe("rights", () => {
	it("an author only looks; a person who may delete but not publish does not take off a live book", async () => {
		const { book } = await published();
		const author = await w.as("author@example.test");
		expect((await author.call("GET", "books")).status).toBe(200);
		for (const [method, path, body] of [["POST", "books", { title: "x" }], ["PUT", `books/${book.id}`, {}], ["DELETE", `books/${book.id}`, undefined], ["POST", `books/${book.id}/publish`, { version: 1 }], ["PUT", "book-groups", { books: {} }]] as const) {
			expect([path, (await author.call(method, path, body)).status]).toEqual([path, 403]);
		}
		for (const action of ["view", "delete"]) w.raw.prepare("INSERT INTO role_permission (role_id, module, action, scope) VALUES ('role-viewer', 'books', ?, 'all')").run(action);
		const viewer = await w.as("viewer@example.test");
		expect((await viewer.call("DELETE", `books/${book.id}`)).error.code).toBe("needs_publisher");
	});

	it("drops the cache of the site only for what the site shows", () => {
		for (const [method, path] of [["POST", "books/b/publish"], ["POST", "books/b/unpublish"], ["DELETE", "books/b"], ["POST", "book-groups/publish"]]) expect([path, affectsPublicSite(method, path)]).toEqual([path, true]);
		for (const [method, path] of [["POST", "books"], ["PUT", "books/b"], ["PUT", "books/b/order"], ["POST", "books/pdf"], ["PUT", "book-chapters/c"], ["PUT", "book-groups"]]) expect([path, affectsPublicSite(method, path)]).toEqual([path, false]);
	});
});

describe("the PDF", () => {
	it("knows a PDF by its bytes", () => {
		expect(isPdf(PDF)).toBe(true);
		expect(isPdf(PDF.slice(0, 150))).toBe(false);
		expect(isPdf(new TextEncoder().encode(`<html>${"x".repeat(300)}%%EOF`))).toBe(false);
	});

	it("stores it under sach/ and takes only such a key when the book is saved", async () => {
		const stored = new Map<string, unknown>();
		w.deps.audio = { put: async (key: string, bytes: unknown) => void stored.set(key, bytes) } as never;
		const answer = await editor.form("POST", "books/pdf", { bytes: PDF, name: "Khuyến Phát (tập 1).pdf" });
		expect(answer.data).toMatchObject({ name: "Khuyến Phát (tập 1).pdf", size: PDF.length, key: expect.stringMatching(/^sach\/2026\/12\/khuyen-phat-tap-1-[0-9a-f]{8}\.pdf$/) });
		expect([...stored.keys()]).toEqual([answer.data.key]);
		expect((await editor.form("POST", "books/pdf", { bytes: new TextEncoder().encode("x".repeat(500)), name: "gia.pdf" })).status).toBe(415);
		const book = await call(editor, "POST", "books", { title: "A" });
		expect((await editor.call("PUT", `books/${book.id}`, { version: 1, meta: { ...book.meta, pdf: { ...answer.data, key: "audio/2026/12/x-00000000.mp3" } } })).status).toBe(400);
		expect((await call(editor, "PUT", `books/${book.id}`, { version: 1, meta: { ...book.meta, pdf: answer.data } })).meta).toMatchObject({ pdf: answer.data, pdfAllowed: false });
	});
});

describe("reader groups", () => {
	it("five groups with a name each; an unknown one is refused", async () => {
		expect(READER_GROUPS).toHaveLength(5);
		const book = await call(editor, "POST", "books", { title: "A" });
		expect((await editor.call("PUT", `books/${book.id}`, { version: 1, meta: { ...book.meta, audiences: ["khac"] } })).status).toBe(400);
	});

	it("the old books are sorted in a draft of their own, live only after a publish", async () => {
		const key = OLD_BOOKS[1].slug;
		await call(editor, "PUT", "book-groups", { books: { [key]: ["nguoi-chuyen-tu"], "khong-co": ["nguoi-moi"] } });
		expect(row("SELECT COUNT(*) AS n FROM setting WHERE key = 'sach.nhom-doc-gia'").n).toBe(0);
		await call(editor, "POST", "book-groups/publish");
		const live = JSON.parse(row("SELECT value FROM setting WHERE key = 'sach.nhom-doc-gia'").value as string);
		expect(live[key]).toEqual(["nguoi-chuyen-tu"]);
		expect(live).not.toHaveProperty("khong-co");
		expect((await editor.call("POST", "book-groups/publish")).status).toBe(409);
	});
});

describe("reading what is stored", () => {
	it("never fails on a broken document", () => {
		for (const value of [null, "", "{", "[]", '{"title":""}', 5]) expect(readMeta(value)).toBeNull();
		expect(readPublished('{"title":"A","volumes":[{"id":"v","chapters":[]}]}')).toBeNull();
		expect(readPublished('{"title":"A","pdf":{"key":"../x"},"pdfAllowed":"yes","audiences":["x"],"volumes":[{"id":"v","chapters":[{"id":"c","slug":"s"}]}]}')).toMatchObject({ pdf: null, pdfAllowed: false, audiences: [], volumes: [{ chapters: [{ id: "c", slug: "s", title: "" }] }] });
	});
});
