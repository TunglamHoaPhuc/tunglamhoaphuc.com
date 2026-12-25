// The library's new filters and the change of several pictures at once (RV-22.1, 22.2, 22.4, 22.6), through the API.
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { contentWorld } from "../helpers/contentWorld";
import { customAccount } from "../helpers/sec2";

const CONG_TU = "post:dong-chay-hoang-phap:cong-tu";
const DAI_LE = "post:dong-chay-hoang-phap:dai-le-su-kien";
const D1_MAX_VALUES = 100;

type World = Awaited<ReturnType<typeof contentWorld>>;
type Client = Awaited<ReturnType<World["as"]>>;

/** Pictures by name: their month, folder, ★, uploader. */
function addPictures(w: World, rows: Record<string, { month?: string; owner?: string; folder?: string; starred?: number }>) {
	const add = w.raw.prepare("INSERT INTO media (id, r2_key, filename, mime, photo_month, uploaded_by, folder_id, starred) VALUES (?, ?, ?, 'image/webp', ?, ?, ?, ?)");
	for (const [id, row] of Object.entries(rows)) add.run(id, `cms/${id}/v1/${id}.webp`, `${id}.webp`, row.month ?? null, row.owner ?? null, row.folder ?? null, row.starred ?? 0);
}
const placeIn = (w: World, media: string, type: string, id: string) => w.raw.prepare("INSERT INTO media_usage (media_id, entity_type, entity_id, field) VALUES (?, ?, ?, 'x')").run(media, type, id);
const addPost = (w: World, id: string, title: string, category: string, album: string | null = null) =>
	w.raw.prepare("INSERT INTO post (id, slug, title, section, category_id, published_date, album_id) VALUES (?, ?, ?, 'dong-chay-hoang-phap', ?, '2025-08-20', ?)").run(id, id, title, category, album);
const addAlbum = (w: World, id: string, media: string[]) => {
	w.raw.prepare("INSERT OR IGNORE INTO album (id, title) VALUES (?, '')").run(id);
	media.forEach((one, i) => w.raw.prepare("INSERT INTO album_item (album_id, position, media_id) VALUES (?, ?, ?)").run(id, i + 1, one));
};

async function ids(client: Client, query: string): Promise<string[]> {
	const result = await client.call("GET", `media?pageSize=100&${query}`);
	expect(result.status, JSON.stringify(result.json)).toBe(200);
	const found = (result.data as { id: string }[]).map((row) => row.id);
	expect(result.json.meta.total).toBe(found.length);
	return found;
}
const sorted = async (client: Client, query: string) => (await ids(client, query)).sort();

describe("filters by month", () => {
	const months = { a24: { month: "2024-08" }, b25: { month: "2025-08" }, c25: { month: "2025-06" }, leap: { month: "2025-06N" }, d25: { month: "2025-07" }, none: {} };

	it("a month is that month of every year; the leap month is a choice of its own", async () => {
		const w = await contentWorld();
		addPictures(w, months);
		const root = await w.as("root@example.test");
		expect(await sorted(root, "month=08")).toEqual(["a24", "b25"]);
		expect(await sorted(root, "month=06")).toEqual(["c25"]);
		expect(await sorted(root, "month=06N")).toEqual(["leap"]);
		expect(await sorted(root, "year=2025")).toEqual(["b25", "c25", "d25", "leap"]);
		expect(await sorted(root, "year=2025&month=08")).toEqual(["b25"]);
		expect(await sorted(root, "year=2025&month=06N")).toEqual(["leap"]);
		expect((await root.call("GET", "media?month=13")).status).toBe(400);
		expect((await root.call("GET", "media?year=25")).status).toBe(400);
	});

	it("sorts by month both ways, the leap month after its month, pictures without a month last", async () => {
		const w = await contentWorld();
		addPictures(w, months);
		const root = await w.as("root@example.test");
		expect((await ids(root, "sort=month")).slice(0, 5)).toEqual(["b25", "d25", "leap", "c25", "a24"]);
		expect((await ids(root, "sort=month-asc")).slice(0, 5)).toEqual(["a24", "c25", "leap", "d25", "b25"]);
	});

	it("offers the years there are, the categories of articles and the occasions", async () => {
		const w = await contentWorld();
		addPictures(w, months);
		w.raw.exec("INSERT INTO event_series (id, slug, title, deleted_at) VALUES ('s1', 'vu-lan', 'Vu Lan', NULL), ('s2', 'x', 'Đã xóa', '2026')");
		const options = (await (await w.as("root@example.test")).call("GET", "media/filters")).data;
		expect(options.years).toEqual(["2025", "2024"]);
		expect(options.series).toEqual([{ id: "s1", title: "Vu Lan" }]);
		expect(options.categories.map((row: { id: string }) => row.id)).toContain(DAI_LE);
	});
});

describe("filters by where the picture is used", () => {
	async function places() {
		const w = await contentWorld();
		addPictures(w, Object.fromEntries(["cover", "album1", "album2", "gallery", "other", "event", "holding", "trashed", "lonely"].map((id) => [id, { month: id === "album2" ? "2024-08" : "2025-08" }])));
		addAlbum(w, "al-dai-le", ["album1", "album2"]);
		addPost(w, "p-dai-le", "Đại Lễ Vu Lan Báo Hiếu 2025", DAI_LE, "al-dai-le");
		placeIn(w, "cover", "post", "p-dai-le");
		placeIn(w, "gallery", "post_gallery", "p-dai-le");
		addPost(w, "p-cong-tu", "Cộng tu tháng Bảy", CONG_TU);
		placeIn(w, "other", "post", "p-cong-tu");
		addPost(w, "p-trash", "Vu Lan đã xóa", DAI_LE);
		w.raw.exec("UPDATE post SET deleted_at = '2026' WHERE id = 'p-trash'");
		placeIn(w, "trashed", "post", "p-trash");
		// what an album held once and holds no more
		placeIn(w, "lonely", "album", "al-dai-le");
		w.raw.exec("INSERT INTO calendar_event (id, slug, title, start_date, end_date) VALUES ('ev', 'ev', 'Lễ Phật Đản', '2025-05-12', '2025-05-12')");
		placeIn(w, "event", "calendar_event", "ev");
		w.raw.exec("INSERT INTO event_series (id, slug, title) VALUES ('s1', 'bao-hieu', 'Mùa Báo Hiếu')");
		w.raw.exec("INSERT INTO event_instance (id, series_id, slug, title, start_date, end_date, draft_json, preview_nonce) VALUES ('k1', 's1', '2025', 'Kỳ 2025', '2025-09-01', '2025-09-02', '{}', 'n')");
		w.raw.exec("INSERT INTO event_instance_link (instance_id, entity_type, entity_id, role) VALUES ('k1', 'post', 'p-cong-tu', 'news')");
		placeIn(w, "holding", "event_instance", "k1");
		return { w, root: await w.as("root@example.test") };
	}

	it("a category gives the pictures of its articles: covers, galleries and albums, not those of an article in the trash", async () => {
		const { root } = await places();
		expect(await sorted(root, `categoryId=${encodeURIComponent(DAI_LE)}`)).toEqual(["album1", "album2", "cover", "gallery"]);
	});

	it("an occasion gives the pictures of its holdings and of the articles tied to them", async () => {
		const { root } = await places();
		expect(await sorted(root, "seriesId=s1")).toEqual(["holding", "other"]);
		expect(await ids(root, "seriesId=khong-co")).toEqual([]);
	});

	it("a name is found without accents in any order, in articles, events, holdings and occasions", async () => {
		const { root } = await places();
		expect(await sorted(root, "title=vu%20lan")).toEqual(["album1", "album2", "cover", "gallery"]);
		expect(await sorted(root, `title=${encodeURIComponent("ĐẢN phật")}`)).toEqual(["event"]);
		expect(await sorted(root, "title=mua%20bao%20hieu")).toEqual(["holding", "other"]);
		expect(await ids(root, "title=khongcogi")).toEqual([]);
	});

	it("goes together with month, year, ★, folder, unused and the search box, and the SAME article has to fit category and name", async () => {
		const { w, root } = await places();
		const cat = `categoryId=${encodeURIComponent(DAI_LE)}`;
		expect(await sorted(root, `${cat}&month=08&year=2024`)).toEqual(["album2"]);
		expect(await sorted(root, `${cat}&q=cover`)).toEqual(["cover"]);
		w.raw.exec("INSERT INTO media_folder (id, name, slug) VALUES ('f1', 'A', 'a')");
		w.raw.exec("UPDATE media SET folder_id = 'f1', starred = 1 WHERE id IN ('cover', 'other')");
		expect(await sorted(root, `${cat}&starred=1&folderId=f1&month=08`)).toEqual(["cover"]);
		expect(await sorted(root, "starred=1")).toEqual(["cover", "other"]);
		expect(await sorted(root, `${cat}&unused=1`)).toEqual(["album1", "album2"]);
		// "other" is in a post of Cộng Tu; adding it to Đại Lễ's name search must not mix two articles
		expect(await ids(root, `${cat}&title=cong%20tu`)).toEqual([]);
	});

	it("without a new filter the answer is the one of before, to the letter", async () => {
		const { w, root } = await places();
		const old = (w.raw.prepare("SELECT id FROM media m WHERE m.deleted_at IS NULL ORDER BY m.created_at DESC, m.id DESC").all() as { id: string }[]).map((row) => row.id);
		expect(await ids(root, "")).toEqual(old);
		expect(await ids(root, "year=&month=&categoryId=&seriesId=&title=&starred=0")).toEqual(old);
	});

	it("stays within D1's 100 bound values however many articles fit", async () => {
		const { w, root } = await places();
		for (let i = 0; i < 300; i++) addPost(w, `many-${i}`, `Đại lễ ${i}`, DAI_LE, "al-dai-le");
		let most = 0;
		const prepare = w.raw.prepare.bind(w.raw);
		w.raw.prepare = ((sql: string) => {
			most = Math.max(most, sql.split("?").length - 1);
			return prepare(sql);
		}) as typeof w.raw.prepare;
		expect(await sorted(root, "title=le")).toEqual(["album1", "album2", "cover", "event", "gallery"]);
		w.raw.prepare = prepare;
		expect(most).toBeLessThanOrEqual(D1_MAX_VALUES);
	});
});

describe("someone who may not see a module", () => {
	const NEN_TANG = "tong-chi::nen-tang";
	const LICH_SU = "about::lich-su";
	/** One picture in one place of every module; nothing of it is published. */
	async function drafts() {
		const w = await contentWorld();
		const picture = { posts: "in-post", teachings: "in-teaching", pages: "in-page", events: "in-event", series: "in-series", holding: "in-holding" };
		addPictures(w, Object.fromEntries(Object.values(picture).map((id) => [id, {}])));
		w.raw.exec("INSERT INTO category (id, kind, section, slug, name, position) VALUES ('event::phap-hoi', 'event', '', 'phap-hoi', 'Pháp hội', 0)");
		addPost(w, "p-draft", "Mật danh bài viết", CONG_TU);
		w.raw.exec("UPDATE post SET status = 'draft' WHERE id = 'p-draft'");
		placeIn(w, picture.posts, "post", "p-draft");
		w.raw.exec(`INSERT INTO teaching_article (id, slug, title, name, group_id, body, status, position) VALUES ('t-draft', 't-draft', 'Mật danh tông chỉ', '', '${NEN_TANG}', '', 'draft', 9)`);
		placeIn(w, picture.teachings, "teaching_article", "t-draft");
		w.raw.exec(`INSERT INTO page (id, slug, title, group_id, content_html, status, position) VALUES ('g-draft', 'g-draft', 'Mật danh giới thiệu', '${LICH_SU}', '', 'draft', 9)`);
		placeIn(w, picture.pages, "page", "g-draft");
		w.raw.exec("INSERT INTO calendar_event (id, slug, title, category_id, start_date, end_date) VALUES ('e-draft', 'e-draft', 'Mật danh lịch', 'event::phap-hoi', '2026-05-12', '2026-05-12')");
		placeIn(w, picture.events, "calendar_event", "e-draft");
		w.raw.exec("INSERT INTO event_series (id, slug, title) VALUES ('s-draft', 's-draft', 'Mật danh dòng')");
		placeIn(w, picture.series, "event_series", "s-draft");
		w.raw.exec("INSERT INTO event_instance (id, series_id, slug, title, start_date, end_date, draft_json, preview_nonce) VALUES ('k-draft', 's-draft', '2026', 'Mật danh kỳ', '2026-09-01', '2026-09-02', '{}', 'n')");
		placeIn(w, picture.holding, "event_instance", "k-draft");
		w.raw.exec("INSERT INTO event_instance_link (instance_id, entity_type, entity_id, role) VALUES ('k-draft', 'post', 'p-draft', 'news')");
		return { w, picture, as: async (id: string, ...rights: string[]) => w.as(customAccount(w.raw, id, ["media.view", ...rights])) };
	}

	it("with the library alone, learns no name: nothing offered, nothing found by name, category or occasion", async () => {
		const { as } = await drafts();
		const client = await as("only-media");
		const options = (await client.call("GET", "media/filters")).data;
		expect([options.series, options.categories]).toEqual([[], []]);
		for (const query of ["title=mat%20danh", "seriesId=s-draft", `categoryId=${encodeURIComponent(CONG_TU)}`, `categoryId=${encodeURIComponent(NEN_TANG)}`, `categoryId=${encodeURIComponent(LICH_SU)}`, "categoryId=event%3A%3Aphap-hoi"]) {
			expect(await ids(client, query), query).toEqual([]);
		}
		expect(await ids(client, "")).not.toEqual([]);
	});

	it("with one module more, finds the pictures of that module and of no other", async () => {
		const { as, picture } = await drafts();
		const kinds = { posts: ["post"], teachings: ["tong-chi"], pages: ["about"], events: ["event"], eventSeries: [] as string[] };
		const found = { posts: [picture.posts], teachings: [picture.teachings], pages: [picture.pages], events: [picture.events], eventSeries: [picture.holding, picture.series] };
		for (const module of Object.keys(kinds) as (keyof typeof kinds)[]) {
			const client = await as(`with-${module.toLowerCase()}`, `${module}.view`);
			expect(await sorted(client, "title=mat%20danh"), module).toEqual(found[module]);
			const options = (await client.call("GET", "media/filters")).data;
			expect([...new Set(options.categories.map((row: { kind: string }) => row.kind))], module).toEqual(kinds[module]);
			expect(options.series, module).toEqual(module === "eventSeries" ? [{ id: "s-draft", title: "Mật danh dòng" }] : []);
			expect(await sorted(client, "seriesId=s-draft"), module).toEqual(module === "eventSeries" ? found.eventSeries : []);
			// the name of the holding a post is tied to belongs to the holding
			expect(await sorted(client, "title=danh%20ky"), module).toEqual(module === "eventSeries" ? [picture.holding] : []);
		}
		expect(await sorted(await as("both", "posts.view", "eventSeries.view"), "title=danh%20ky")).toEqual([picture.holding, picture.posts]);
	});
});

describe("the month and ★ of one picture", () => {
	const png = async () => new Uint8Array(await sharp({ create: { width: 40, height: 30, channels: 3, background: "#a33" } }).png().toBuffer());

	it("an upload gets the month of its day in Vietnam, or the one the form names", async () => {
		const w = await contentWorld();
		const root = await w.as("root@example.test");
		w.deps.now = () => new Date(Date.now()); // the session stays valid; the month is compared with the same clock
		const up = await root.form("POST", "media", { bytes: await png(), name: "a.png" });
		expect(up.data.photoMonth).toBe(new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 7));
		expect(up.data.starred).toBe(false);
		const chosen = await root.form("POST", "media", { bytes: await png(), name: "b.png" }, { allowDuplicate: "1", photoMonth: "2025-06N" });
		expect(chosen.data.photoMonth).toBe("2025-06N");
		const wrong = await root.form("POST", "media", { bytes: await png(), name: "c.png" }, { allowDuplicate: "1", photoMonth: "6/2025" });
		expect([wrong.status, wrong.error.fields.photoMonth]).toEqual([400, expect.stringContaining("2025-06N")]);
	});

	it("both can be changed and are logged; a wrong month is refused; an author changes only their own pictures", async () => {
		const w = await contentWorld();
		addPictures(w, { mine: { owner: "author" }, theirs: { owner: "author2" } });
		const author = await w.as("author@example.test");
		expect((await author.call("PATCH", "media/mine", { photoMonth: "2025-06N", starred: true })).data).toMatchObject({ photoMonth: "2025-06N", starred: true });
		const log = w.raw.prepare("SELECT data_before AS b, data_after AS a FROM audit_log WHERE action = 'media.update'").get() as { a: string; b: string };
		expect([JSON.parse(log.b), JSON.parse(log.a)]).toEqual([{ photoMonth: null, starred: false }, { photoMonth: "2025-06N", starred: true }]);
		expect((await author.call("PATCH", "media/mine", { photoMonth: "2025-14" })).status).toBe(400);
		expect((await author.call("PATCH", "media/mine", { photoMonth: null })).data.photoMonth).toBeNull();
		expect((await author.call("PATCH", "media/theirs", { starred: true })).status).toBe(403);
	});
});

describe("several pictures at once", () => {
	const thirty = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`p${String(i).padStart(2, "0")}`, { owner: "author" }]));
	const state = (w: World) => w.raw.prepare("SELECT id, folder_id, starred, updated_by, r2_key, url, deleted_at FROM media ORDER BY id").all();
	const count = (w: World, table: string) => (w.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;

	it("30 pictures go into a folder made in the same step; addresses stay, one log entry names them all", async () => {
		const w = await contentWorld();
		addPictures(w, thirty);
		const editor = await w.as("editor@example.test");
		const address = () => w.raw.prepare("SELECT id, r2_key, url, version FROM media ORDER BY id").all();
		const before = address();
		const done = await editor.call("POST", "media/batch", { ids: Object.keys(thirty), newFolder: { name: "Vu Lan 2026" } });
		expect(done.status, JSON.stringify(done.json)).toBe(200);
		expect(done.data).toMatchObject({ count: 30, folder: { name: "Vu Lan 2026", slug: "vu-lan-2026" } });
		expect(await sorted(editor, `folderId=${done.data.folder.id}`)).toEqual(Object.keys(thirty));
		expect(address()).toEqual(before);
		const logs = w.raw.prepare("SELECT data_before AS b, data_after AS a FROM audit_log WHERE action = 'media.batch_update'").all() as { b: string; a: string }[];
		expect(logs).toHaveLength(1);
		expect(Object.keys(JSON.parse(logs[0].b).folderIds)).toHaveLength(30);
		expect(JSON.parse(logs[0].a)).toEqual({ folderId: done.data.folder.id, count: 30 });
	});

	it("moves to a folder that is there, out of every folder, and sets or clears ★", async () => {
		const w = await contentWorld();
		addPictures(w, thirty);
		w.raw.exec("INSERT INTO media_folder (id, name, slug) VALUES ('f1', 'A', 'a')");
		const editor = await w.as("editor@example.test");
		const lot = ["p00", "p01"];
		expect((await editor.call("POST", "media/batch", { ids: lot, folderId: "f1" })).data).toEqual({ count: 2, folder: null });
		expect(await sorted(editor, "folderId=f1")).toEqual(lot);
		await editor.call("POST", "media/batch", { ids: lot, starred: true });
		expect(await sorted(editor, "starred=1")).toEqual(lot);
		await editor.call("POST", "media/batch", { ids: ["p00"], starred: false, folderId: null });
		expect([await sorted(editor, "starred=1"), await sorted(editor, "folderId=f1")]).toEqual([["p01"], ["p01"]]);
	});

	it("changes nothing at all when one picture is missing, in the trash or named wrong, or the folder is not there", async () => {
		const w = await contentWorld();
		addPictures(w, thirty);
		const editor = await w.as("editor@example.test");
		const [before, logs] = [state(w), count(w, "audit_log")];
		for (const body of [{ ids: ["p00", "khong-co"], newFolder: { name: "Mới" } }, { ids: ["p00", "media-gone"], starred: true }]) expect((await editor.call("POST", "media/batch", body)).status).toBe(404);
		expect((await editor.call("POST", "media/batch", { ids: ["p00"], folderId: "khong-co" })).status).toBe(400);
		expect([state(w), count(w, "audit_log"), count(w, "media_folder")]).toEqual([before, logs, 0]);
	});

	it("undoes the folder and the log too when a picture goes between the check and the write", async () => {
		const w = await contentWorld();
		addPictures(w, thirty);
		const editor = await w.as("editor@example.test");
		const batch = w.db.batch.bind(w.db);
		w.db.batch = async (statements) => {
			if (statements.length > 2) w.raw.exec("UPDATE media SET deleted_at = '2026' WHERE id = 'p05'");
			return batch(statements);
		};
		const logs = count(w, "audit_log");
		const result = await editor.call("POST", "media/batch", { ids: Object.keys(thirty), newFolder: { name: "Vu Lan 2026" } });
		w.db.batch = batch;
		expect([result.status, result.error.code]).toEqual([409, "conflict"]);
		expect([count(w, "media_folder"), count(w, "audit_log")]).toEqual([0, logs]);
		expect(w.raw.prepare("SELECT COUNT(*) AS n FROM media WHERE folder_id IS NOT NULL").get()).toEqual({ n: 0 });
	});

	it("two people making the same folder at the same moment make one: the second is told, and its pictures and log stay as they were", async () => {
		const w = await contentWorld();
		addPictures(w, thirty);
		w.raw.exec("INSERT INTO media_folder (id, name, slug) VALUES ('year', '2026', '2026')");
		const [editor, root] = [await w.as("editor@example.test"), await w.as("root@example.test")];
		for (const parentId of [null, "year"]) {
			const batch = w.db.batch.bind(w.db);
			let waiting: (() => void)[] = [];
			w.db.batch = async (statements) => {
				// each has looked for the name before either writes
				if (statements.length > 2) await new Promise<void>((go) => (waiting.push(go), waiting.length === 2 && waiting.forEach((one) => one())));
				return batch(statements);
			};
			const logs = count(w, "audit_log");
			const answers = await Promise.all([editor, root].map((who, i) => who.call("POST", "media/batch", { ids: [`p0${i}`], newFolder: { name: "Vu Lan 2026", parentId } })));
			w.db.batch = batch;
			waiting = [];
			expect(answers.map((one) => one.status).sort()).toEqual([200, 409]);
			expect(answers.find((one) => one.status === 409)!.error.code).toBe("name_taken");
			const made = w.raw.prepare("SELECT id FROM media_folder WHERE slug = 'vu-lan-2026' AND parent_id IS ?").all(parentId) as { id: string }[];
			expect(made).toHaveLength(1);
			expect(w.raw.prepare("SELECT COUNT(*) AS n FROM media WHERE folder_id = ?").get(made[0].id)).toEqual({ n: 1 });
			expect(count(w, "audit_log")).toBe(logs + 2);
		}
	});

	it("checks every picture: an author's lot with one of somebody else is refused whole", async () => {
		const w = await contentWorld();
		addPictures(w, { ...thirty, theirs: { owner: "author2" }, nobody: {} });
		w.raw.exec("INSERT INTO media_folder (id, name, slug) VALUES ('f1', 'A', 'a')");
		const author = await w.as("author@example.test");
		const before = state(w);
		for (const other of ["theirs", "nobody"]) {
			expect((await author.call("POST", "media/batch", { ids: ["p00", other], folderId: "f1" })).status).toBe(403);
			expect((await author.call("POST", "media/batch", { ids: ["p00", other], starred: true })).status).toBe(403);
		}
		expect(state(w)).toEqual(before);
		expect((await author.call("POST", "media/batch", { ids: ["p00", "p01"], folderId: "f1" })).status).toBe(200);
		// folders have no owner: "update:own" does not make one, here as in POST media/folders
		expect((await author.call("POST", "media/batch", { ids: ["p00"], newFolder: { name: "Riêng" } })).status).toBe(403);
		expect(count(w, "media_folder")).toBe(1);
	});

	it("takes 1 to 100 pictures and exactly one kind of folder", async () => {
		const w = await contentWorld();
		const lot = Array.from({ length: 101 }, (_, i) => `q${i}`);
		addPictures(w, Object.fromEntries(lot.map((id) => [id, {}])));
		const editor = await w.as("editor@example.test");
		expect((await editor.call("POST", "media/batch", { ids: lot, starred: true })).error.fields.ids).toContain("100");
		expect((await editor.call("POST", "media/batch", { ids: lot.slice(1), starred: true })).data.count).toBe(100);
		expect((await editor.call("POST", "media/batch", { ids: [], starred: true })).status).toBe(400);
		expect((await editor.call("POST", "media/batch", { ids: ["q1"] })).status).toBe(400);
		expect((await editor.call("POST", "media/batch", { ids: ["q1"], folderId: null, newFolder: { name: "A" } })).status).toBe(400);
	});

	it("refuses a folder name that is taken and leaves the pictures", async () => {
		const w = await contentWorld();
		addPictures(w, thirty);
		w.raw.exec("INSERT INTO media_folder (id, name, slug) VALUES ('f1', 'Vu Lan', 'vu-lan')");
		const editor = await w.as("editor@example.test");
		const before = state(w);
		expect((await editor.call("POST", "media/batch", { ids: ["p00"], newFolder: { name: "VU LAN" } })).error.code).toBe("name_taken");
		expect(state(w)).toEqual(before);
	});
});
