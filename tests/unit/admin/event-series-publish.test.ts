// RV-33: publishing a holding (spec, section 5 "Xuất bản" and conditions 2, 3, 4, 6 of section 8).
import { beforeEach, describe, expect, it } from "vitest";
import type { Target } from "../../../src/admin/eventSeries/types";
import { emptyTalk, type EventDoc } from "../../../src/libs/eventSeries/document";
import { breakable, eventSeriesWorld, fullDoc, newHolding, newSeries, save, type Client, type EventSeriesWorld, type Raw } from "../helpers/eventSeriesWorld";
import { customAccount } from "../helpers/sec2";

let w: EventSeriesWorld;
let editor: Client;
let seriesId: string;
beforeEach(async () => {
	w = await eventSeriesWorld();
	editor = await w.as("editor@example.test");
	seriesId = (await newSeries(editor)).id as string;
});

const publish = (id: string, version: number, client = editor) => client.call("POST", `event-instances/${id}/publish`, { version });
const unpublish = (id: string, version: number, client = editor) => client.call("POST", `event-instances/${id}/unpublish`, { version });
const versionOf = async (id: string) => (await editor.call("GET", `event-instances/${id}`)).data.version as number;
/** Saves `doc` over the current draft and publishes it; the result must be 200. */
async function republish(id: string, doc: EventDoc) {
	const saved = await save(editor, id, await versionOf(id), doc);
	const result = await publish(id, saved.version);
	expect(result.status, JSON.stringify(result.json)).toBe(200);
	return result.data as { instance: Raw & { version: number }; targets: Target[] };
}
async function published(doc = fullDoc()) {
	const holding = await newHolding(editor, seriesId, doc);
	const result = await publish(holding.id, holding.version);
	expect(result.status, JSON.stringify(result.json)).toBe(200);
	return { id: holding.id, targets: result.data.targets as Target[], instance: result.data.instance as Raw & { version: number } };
}
const link = (role: string) => w.get("SELECT entity_id, managed, talk_key FROM event_instance_link WHERE role = ? ORDER BY position", role);
const post = (role: string) => w.get("SELECT * FROM post WHERE id = ?", link(role).entity_id as string);
const event = () => w.get("SELECT * FROM calendar_event WHERE id = ?", link("event").entity_id as string);
const actions = (targets: Target[]) => targets.map((item) => `${item.target}:${item.action}`);

/** What must be true once everything is out: one of each, live, tied to the holding, nothing left lying about. */
function expectComplete() {
	expect(w.all("SELECT status, notes FROM calendar_event")).toEqual([{ status: "published", notes: "" }]);
	expect(w.all("SELECT section, status, gallery_count FROM post WHERE id != 'post-1060' ORDER BY section")).toEqual([
		{ section: "dong-chay-hoang-phap", status: "published", gallery_count: 2 },
		{ section: "tri-tue-phat-phap", status: "published", gallery_count: 0 },
	]);
	expect(w.all("SELECT role, managed FROM event_instance_link ORDER BY role")).toEqual([{ role: "event", managed: 1 }, { role: "news", managed: 1 }, { role: "talk", managed: 1 }]);
	expect(w.get("SELECT status, publishing_at, published_json = draft_json AS same FROM event_instance")).toEqual({ status: "published", publishing_at: null, same: 1 });
}

describe("one press of Xuất bản", () => {
	it("makes one event, one Dòng Chảy post with its album and one Pháp Âm post with its sound", async () => {
		const { targets, instance } = await published();
		expectComplete();
		expect(actions(targets)).toEqual(["event:created", "news:created", "talk:created"]);
		expect(targets[1]).toMatchObject({ label: "Dòng Chảy Hoằng Pháp", title: "Đại lễ Vu Lan 2026", publicPath: "/dong-chay-hoang-phap/dai-le-vu-lan-2026" });
		expect(targets[0]).toMatchObject({ label: "Lịch tu học", publicPath: "/lich-tu-hoc/vu-lan-2026" });
		expect(instance).toMatchObject({ status: "published", hasChanges: false, slugLocked: true, publishedAt: "2026-09-01T03:00:00.000Z" });
		expect(event()).toMatchObject({ title: "Vu Lan 2026", start_date: "2026-08-14", end_date: "2026-08-16", location: "Chánh điện", category_id: "event::khoa-le", image_media_id: "media-a", description: "Khóa tu báo hiếu mùa Vu Lan." });
		expect(JSON.parse(event().times as string)).toEqual([{ label: "Tụng kinh (14/08)", time: "08:00 – 10:30" }, { label: "15/08", time: "19:00" }]);
		expect(post("news")).toMatchObject({ title: "Đại lễ Vu Lan 2026", category_id: "post:dong-chay-hoang-phap:cong-tu", published_date: "2026-08-16", content_html: "<p>Hơn một nghìn Phật tử về dự.</p>", summary: "Khóa tu báo hiếu mùa Vu Lan.", thumbnail_media_id: "media-a" });
		expect(w.all("SELECT media_id, title, caption FROM album_item WHERE album_id = ? ORDER BY position", post("news").album_id as string)).toEqual([{ media_id: "media-a", title: "Sen", caption: "" }, { media_id: "media-b", title: "", caption: "Sân chùa" }]);
		expect(post("talk")).toMatchObject({ title: "Ý nghĩa Vu Lan", author: "Thầy trụ trì", category_id: "post:tri-tue-phat-phap:phap-am", published_date: "2026-08-16" });
		expect(JSON.parse(post("talk").extra as string)).toEqual({ audioUrl: "/anh-goc/audio/vu-lan.mp3", duration: "1:02:03" });
	});

	it("writes the points, the quote and the transcript of the talk as text, never as markup", async () => {
		await published();
		const html = post("talk").content_html as string;
		expect(html).toContain("<li>Hiếu là gốc</li>");
		expect(html).toContain("Nhớ ơn &lt;cha&gt; &amp; mẹ");
		expect(html).toContain("Tâm hiếu là tâm Phật");
		expect(html).toContain("<strong>00:10</strong>");
		expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
		expect(html).not.toContain("<script");
	});

	it("writes nothing the second time, and makes nothing twice", async () => {
		const { id, instance } = await published();
		const before = JSON.stringify([w.all("SELECT * FROM post"), w.all("SELECT * FROM calendar_event")]);
		const again = await publish(id, instance.version);
		expect(again.status, JSON.stringify(again.json)).toBe(200);
		expect(actions(again.data.targets)).toEqual(["event:unchanged", "news:unchanged", "talk:unchanged"]);
		expect(JSON.stringify([w.all("SELECT * FROM post"), w.all("SELECT * FROM calendar_event")])).toBe(before);
		expectComplete();
	});

	it("only puts the holding in the calendar when that is all there is, then adds the rest later", async () => {
		const early = fullDoc({ startDate: "2026-10-01", endDate: "2026-10-02", sessions: [], talks: [{ ...emptyTalk("bai-1"), title: "Chưa có tiếng" }], newsHtml: "<p></p>", gallery: [] });
		const { id, targets } = await published(early);
		expect(actions(targets)).toEqual(["event:created"]);
		const later = await republish(id, { ...early, newsHtml: "", gallery: fullDoc().gallery, talks: fullDoc().talks });
		expect(actions(later.targets)).toEqual(["event:unchanged", "news:created", "talk:created"]);
		// no news text: the description is the body; the last day is still to come, so the posts are dated today
		expect(post("news")).toMatchObject({ content_html: "<p>Khóa tu báo hiếu mùa Vu Lan.</p>", published_date: "2026-09-01" });
	});

	it("gives a made event or post the next free address when another one has it", async () => {
		w.raw.exec("INSERT INTO post (id, slug, title, section, published_date) VALUES ('p-x', 'dai-le-vu-lan-2026', 'Khác', 'dong-chay-hoang-phap', '2026-01-01')");
		w.raw.exec("INSERT INTO calendar_event (id, slug, title, start_date, end_date) VALUES ('ev-x', 'vu-lan-2026', 'Khác', '2026-01-01', '2026-01-01')");
		await published();
		expect([event().slug, post("news").slug]).toEqual(["vu-lan-2026-2", "dai-le-vu-lan-2026-2"]);
	});

	it("keeps the pictures of the published copy in use after the draft dropped them", async () => {
		const { id } = await published();
		await save(editor, id, await versionOf(id), fullDoc({ gallery: [], coverMediaId: null }));
		expect(w.all("SELECT media_id, field FROM media_usage WHERE entity_type = 'event_instance' ORDER BY media_id, field")).toEqual([{ media_id: "media-a", field: "published" }, { media_id: "media-b", field: "published" }]);
	});

	it("saving a draft of a live holding changes nothing the public reads", async () => {
		const { id } = await published();
		const site = () => JSON.stringify([w.all("SELECT * FROM post"), w.all("SELECT * FROM calendar_event"), w.all("SELECT * FROM event_instance_link"), w.all("SELECT status, published_json, published_at, slug FROM event_instance")]);
		const before = site();
		await save(editor, id, await versionOf(id), fullDoc({ title: "CHỮ NHÁP", newsHtml: "<p>CHỮ NHÁP</p>", talks: [], linked: [{ type: "post", id: "post-1060" }] }));
		expect(site()).toBe(before);
		expect((await editor.call("GET", `event-instances/${id}`)).data).toMatchObject({ hasChanges: true, status: "published" });
	});

	it("stays within D1's 100 values a statement with 300 pictures", async () => {
		const add = w.raw.prepare("INSERT INTO media (id, r2_key, mime) VALUES (?, ?, 'image/webp')");
		const ids = Array.from({ length: 300 }, (_, i) => `anh-${i}`);
		for (const id of ids) add.run(id, `cms/${id}/v1/a.webp`);
		let most = 0;
		const prepare = w.raw.prepare.bind(w.raw);
		w.raw.prepare = ((sql: string) => {
			most = Math.max(most, sql.split("?").length - 1);
			return prepare(sql);
		}) as typeof w.raw.prepare;
		await published(fullDoc({ gallery: ids.map((mediaId) => ({ mediaId, title: "", caption: "" })) }));
		w.raw.prepare = prepare;
		expect(most).toBeLessThanOrEqual(100);
		expect(post("news").gallery_count).toBe(300);
	});
});

describe("publishing again", () => {
	it("writes only the fields that changed on the holding: what an editor changed by hand on the post stays", async () => {
		const { id } = await published();
		const news = post("news");
		const byHand = await editor.call("PATCH", `posts/${news.id}`, { version: news.version, title: "Tên sửa tay", publishedDate: "2026-08-20" });
		expect(byHand.status).toBe(200);
		const result = await republish(id, fullDoc({ newsHtml: "<p>Bài đã viết lại.</p>" }));
		expect(actions(result.targets)).toEqual(["event:unchanged", "news:updated", "talk:unchanged"]);
		expect(post("news")).toMatchObject({ title: "Tên sửa tay", published_date: "2026-08-20", content_html: "<p>Bài đã viết lại.</p>", status: "published" });
	});

	it("hides what is left empty and shows the same record when it is filled in again", async () => {
		const { id } = await published();
		const [newsId, talkId] = [post("news").id, post("talk").id];
		const emptied = await republish(id, fullDoc({ newsHtml: "", gallery: [], talks: [] }));
		expect(actions(emptied.targets)).toEqual(["event:unchanged", "news:hidden", "talk:hidden"]);
		expect(w.all("SELECT id, status, deleted_at FROM post WHERE id != 'post-1060'").every((row) => row.status === "hidden" && row.deleted_at === null)).toBe(true);
		const back = await republish(id, fullDoc());
		expect(actions(back.targets)).toEqual(["event:unchanged", "news:updated", "talk:updated"]);
		expect([post("news").id, post("talk").id]).toEqual([newsId, talkId]);
		expectComplete();
	});

	it("a talk that is deleted and typed in again (a new key) hides the old post and makes a new one", async () => {
		const { id } = await published();
		const oldId = post("talk").id as string;
		const result = await republish(id, fullDoc({ talks: [{ ...fullDoc().talks[0], key: "bai-2" }] }));
		expect(actions(result.targets).sort()).toEqual(["event:unchanged", "news:unchanged", "talk:created", "talk:hidden"]);
		expect(w.get("SELECT status FROM post WHERE id = ?", oldId).status).toBe("hidden");
		expect(w.all("SELECT slug, status FROM post WHERE section = 'tri-tue-phat-phap' ORDER BY slug")).toEqual([{ slug: "y-nghia-vu-lan", status: "hidden" }, { slug: "y-nghia-vu-lan-2", status: "published" }]);
	});

	it("a post in the trash stops it with a clear 409 before anything is written; it is never made again by itself", async () => {
		const { id } = await published();
		const newsId = post("news").id as string;
		await editor.call("DELETE", `posts/${newsId}`);
		const saved = await save(editor, id, await versionOf(id), fullDoc({ title: "Tên mới" }));
		const refused = await publish(id, saved.version);
		expect([refused.status, refused.error.code]).toEqual([409, "managed_trashed"]);
		expect(refused.error.message).toContain("Thùng rác");
		expect(event().title).toBe("Vu Lan 2026");
		expect(w.get("SELECT publishing_at FROM event_instance").publishing_at).toBeNull();
		// two ways on: empty that part, or bring the post back
		expect(actions((await republish(id, fullDoc({ newsHtml: "", gallery: [] }))).targets)).toEqual(["event:unchanged", "talk:unchanged"]);
		await editor.call("POST", `trash/post/${newsId}/restore`, {});
		expect(actions((await republish(id, fullDoc())).targets)).toEqual(["event:unchanged", "news:unchanged", "talk:unchanged"]);
	});

	it("a post removed for good is made anew", async () => {
		const { id } = await published();
		const root = await w.as("root@example.test");
		const talkId = post("talk").id as string;
		await root.call("DELETE", `posts/${talkId}`);
		expect((await root.call("DELETE", `trash/post/${talkId}`)).status).toBe(204);
		expect(actions((await republish(id, fullDoc())).targets)).toEqual(["event:unchanged", "news:unchanged", "talk:created"]);
		expectComplete();
	});

	it("somebody saving the post while it is being published is not overwritten: 409, and pressing again finishes", async () => {
		const { id } = await published();
		const news = post("news");
		const saved = await save(editor, id, await versionOf(id), fullDoc({ title: "Tên kỳ mới", newsHtml: "<p>Bản mới.</p>" }));
		const real = w.deps.env.DB;
		let writing = false;
		let raced = false;
		w.deps.env.DB = {
			prepare: (sql) => {
				if (/^\s*UPDATE post SET/.test(sql)) writing = true;
				return real.prepare(sql);
			},
			batch: async (statements) => {
				// Somebody else's save lands after the news post was read and before it is written.
				if (writing && !raced) {
					raced = true;
					w.raw.prepare("INSERT INTO revision (entity_type, entity_id, version, snapshot, created_at) VALUES ('post', ?, ?, '{}', '2026')").run(news.id as string, (news.version as number) + 1);
					w.raw.prepare("UPDATE post SET summary = 'Của người khác', version = version + 1 WHERE id = ?").run(news.id as string);
				}
				return real.batch(statements);
			},
		};
		const refused = await publish(id, saved.version);
		w.deps.env.DB = real;
		expect([raced, refused.status, refused.error?.code]).toEqual([true, 409, "conflict"]);
		expect(refused.error.targets.map((item: Target) => item.target)).toEqual(["event"]);
		expect(post("news")).toMatchObject({ summary: "Của người khác", content_html: "<p>Hơn một nghìn Phật tử về dự.</p>" });
		expect(w.get("SELECT publishing_at FROM event_instance").publishing_at).toBeNull();
		expect((await publish(id, await versionOf(id))).status).toBe(200);
		expect(post("news")).toMatchObject({ summary: "Của người khác", content_html: "<p>Bản mới.</p>" });
	});
});

describe("things attached that were there already", () => {
	const attach = () => {
		w.raw.exec("INSERT INTO calendar_event (id, slug, title, start_date, end_date, location) VALUES ('ev-cu', 'vu-lan-cu', 'Vu Lan cũ', '2026-08-14', '2026-08-14', 'Nơi cũ')");
		return [{ type: "event" as const, id: "ev-cu" }, { type: "post" as const, id: "post-1060" }];
	};
	const untouched = () => JSON.stringify([w.get("SELECT * FROM post WHERE id = 'post-1060'"), w.get("SELECT * FROM calendar_event WHERE id = 'ev-cu'")]);

	it("do not change by a byte on publishing, publishing again and taking off", async () => {
		const linked = attach();
		const before = untouched();
		const { id, targets, instance } = await published(fullDoc({ linked }));
		expect(actions(targets)).toEqual(["news:created", "talk:created", "linked:linked", "linked:linked"]);
		expect(w.count("calendar_event")).toBe(1);
		expect(instance.linkedItems).toEqual([
			{ type: "event", id: "ev-cu", title: "Vu Lan cũ", date: "2026-08-14", adminPath: "/quan-tri/lich-tu-hoc/ev-cu" },
			{ type: "post", id: "post-1060", title: "Lễ Vu Lan báo hiếu", date: "2025-08-20", adminPath: "/quan-tri/bai-viet/post-1060" },
		]);
		await republish(id, fullDoc({ linked, title: "Tên khác" }));
		expect((await unpublish(id, await versionOf(id))).status).toBe(200);
		expect(untouched()).toBe(before);
		expect(w.count("revision WHERE entity_id IN ('ev-cu', 'post-1060')")).toBe(0);
	});

	it("an attached event takes the place of the made one, which is hidden, and shown again when the attachment goes", async () => {
		const { id } = await published();
		const madeId = event().id as string;
		const linked = attach().slice(0, 1);
		expect(actions((await republish(id, fullDoc({ linked }))).targets)).toEqual(["event:hidden", "news:unchanged", "talk:unchanged", "linked:linked"]);
		expect(w.get("SELECT status FROM calendar_event WHERE id = ?", madeId).status).toBe("hidden");
		expect(actions((await republish(id, fullDoc())).targets)).toEqual(["event:updated", "news:unchanged", "talk:unchanged"]);
		expect(w.get("SELECT status FROM calendar_event WHERE id = ?", madeId).status).toBe("published");
		expect(w.count("event_instance_link WHERE entity_id = 'ev-cu'")).toBe(0);
	});

	it("are refused, before anything is written, when they are gone, belong to another holding, or were made by this one", async () => {
		const linked = attach();
		await published(fullDoc({ title: "Kỳ khác", linked: linked.slice(1) }));
		const holding = await newHolding(editor, seriesId, fullDoc({ linked: linked.slice(1) }));
		const events = w.count("calendar_event");
		const taken = await publish(holding.id, holding.version);
		expect([taken.status, taken.error.code, Object.keys(taken.error.fields)]).toEqual([409, "link_taken", ["doc.linked.0"]]);
		const gone = await save(editor, holding.id, holding.version, fullDoc({ linked: [{ type: "post", id: "khong-co" }] }));
		expect(Object.keys((await publish(holding.id, gone.version)).error.fields)).toEqual(["doc.linked.0"]);
		const own = await save(editor, holding.id, gone.version, fullDoc({ linked: [{ type: "post", id: post("news").id as string }] }));
		expect((await publish(holding.id, own.version)).status).toBe(409);
		expect(w.count("calendar_event")).toBe(events);
	});
});

describe("checked before the first write", () => {
	const nothingWritten = () => expect([w.count("calendar_event"), w.count("post"), w.count("event_instance_link"), w.get("SELECT publishing_at FROM event_instance").publishing_at]).toEqual([0, 1, 0, null]);

	it("names the picture, the type or the category that is no longer there", async () => {
		const wrong: [Partial<EventDoc>, string][] = [
			[{ coverMediaId: "media-gone" }, "doc.coverMediaId"],
			[{ gallery: [{ mediaId: "media-a", title: "", caption: "" }, { mediaId: "media-gone", title: "", caption: "" }] }, "doc.gallery.1"],
			[{ eventCategoryId: "post:dong-chay-hoang-phap:cong-tu" }, "doc.eventCategoryId"],
			[{ newsCategoryId: "post:tri-tue-phat-phap:phap-am" }, "doc.newsCategoryId"],
		];
		let holding = await newHolding(editor, seriesId);
		for (const [over, field] of wrong) {
			holding = await save(editor, holding.id, holding.version, fullDoc(over));
			const refused = await publish(holding.id, holding.version);
			expect([field, refused.status, Object.keys(refused.error?.fields ?? {})]).toEqual([field, 400, [field]]);
			nothingWritten();
		}
		// a sound outside /anh-goc/ does not even get into the draft
		const draft = await editor.call("PUT", `event-instances/${holding.id}`, { version: holding.version, doc: fullDoc({ talks: [{ ...fullDoc().talks[0], audioUrl: "/anh-goc/../a.mp3" }] }) });
		expect([draft.status, Object.keys(draft.error.fields)]).toEqual([400, ["doc.talks.0.audioUrl"]]);
	});

	it("wants each right the work takes, and only those", async () => {
		const base = ["eventSeries.view", "eventSeries.update", "eventSeries.publish"];
		const eventRights = ["events.create", "events.update", "events.publish"];
		const postRights = ["posts.create", "posts.update", "posts.publish"];
		let holding = await newHolding(editor, seriesId);
		const cases: [string, string[], number][] = [
			["none", [], 403],
			["noevent", [...postRights, "postGallery.update"], 403],
			["nopost", eventRights, 403],
			["nogallery", [...eventRights, ...postRights], 403],
			["nopublish", [...eventRights, "posts.create", "posts.update", "postGallery.update"], 403],
			["ownonly", ["events.create", "events.update:own", "events.publish", "posts.create", "posts.update:own", "posts.publish", "postGallery.update"], 200],
		];
		for (const [name, rights, status] of cases) {
			const client = await w.as(customAccount(w.raw, name, [...base, ...rights]));
			const result = await publish(holding.id, holding.version, client);
			expect([name, result.status]).toEqual([name, status]);
			if (status === 403) nothingWritten();
		}
		// nothing but the calendar to do: the posts rights are not asked for
		holding = await newHolding(editor, seriesId, fullDoc({ talks: [], newsHtml: "", gallery: [] }));
		expect((await publish(holding.id, holding.version, await w.as(customAccount(w.raw, "calendar", [...base, ...eventRights])))).status).toBe(200);
	});

	it("refuses a stored draft it cannot read, instead of publishing an empty holding over the live one", async () => {
		const { id } = await published();
		w.raw.prepare("UPDATE event_instance SET draft_json = '{\"title\":7}' WHERE id = ?").run(id);
		const refused = await publish(id, await versionOf(id));
		expect([refused.status, refused.error?.code]).toEqual([400, "invalid_input"]);
		expect([w.count("post WHERE status = 'published'"), w.count("calendar_event WHERE status = 'published'")]).toEqual([3, 1]);
	});

	it("refuses a stale version, a holding that is gone and a series that is not shown", async () => {
		const holding = await newHolding(editor, seriesId);
		expect((await publish(holding.id, holding.version - 1)).error.code).toBe("conflict");
		expect((await publish("khong-co", 1)).status).toBe(404);
		await editor.call("PUT", `event-series/${seriesId}`, { version: 1, status: "draft" });
		expect((await publish(holding.id, holding.version)).error.code).toBe("series_draft");
		nothingWritten();
	});
});

describe("two people, and a publish that died", () => {
	it("two presses at once make everything once", async () => {
		const holding = await newHolding(editor, seriesId);
		const other = await w.as("root@example.test");
		const results = await Promise.all([publish(holding.id, holding.version), publish(holding.id, holding.version, other)]);
		expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
		expectComplete();
	});

	it("while it runs nobody publishes, saves, takes off or deletes; two minutes later it is free again", async () => {
		const holding = await newHolding(editor, seriesId);
		w.raw.prepare("UPDATE event_instance SET publishing_at = ?").run(new Date(w.clock.now.getTime() - 60_000).toISOString());
		for (const result of [
			await publish(holding.id, holding.version),
			await editor.call("PUT", `event-instances/${holding.id}`, { version: holding.version, doc: fullDoc() }),
			await editor.call("DELETE", `event-instances/${holding.id}`),
		]) expect([result.status, result.error?.code]).toEqual([409, "publishing"]);
		w.clock.now = new Date(w.clock.now.getTime() + 61_000);
		expect((await publish(holding.id, holding.version)).status).toBe(200);
		expectComplete();
	});
});

describe("stopping midway, then pressing again", () => {
	/** How many write batches a clean publish takes. */
	async function batches(): Promise<number> {
		const holding = await newHolding(editor, seriesId);
		const db = breakable(w);
		db.arm(0);
		expect((await publish(holding.id, holding.version)).status).toBe(200);
		return db.state.seen;
	}

	it.each(["before", "after"] as const)("whichever write fails (%s it lands): nothing twice, nothing missing", async (mode) => {
		const total = await batches();
		expect(total).toBeGreaterThan(6);
		for (let failAt = 1; failAt <= total; failAt++) {
			w = await eventSeriesWorld();
			editor = await w.as("editor@example.test");
			seriesId = (await newSeries(editor)).id as string;
			const holding = await newHolding(editor, seriesId);
			const db = breakable(w);
			db.arm(failAt, mode);
			const broken = await publish(holding.id, holding.version);
			// the last write landed and only its answer was lost: that is a publish that went through
			if (mode === "after" && failAt === total) expect([failAt, broken.status]).toEqual([failAt, 200]);
			else expect([failAt, broken.status, broken.error?.code]).toEqual([failAt, 500, "publish_failed"]);
			db.disarm();
			expect(w.get("SELECT publishing_at FROM event_instance").publishing_at).toBeNull();
			const again = await publish(holding.id, await versionOf(holding.id));
			expect([failAt, again.status], JSON.stringify(again.json)).toEqual([failAt, 200]);
			expectComplete();
		}
	}, 120_000);

	it("says what was finished", async () => {
		const holding = await newHolding(editor, seriesId);
		const total = 40;
		const db = breakable(w);
		let told: Target[] = [];
		for (let failAt = 1; failAt < total && !told.length; failAt++) {
			db.arm(failAt);
			const broken = await publish(holding.id, await versionOf(holding.id));
			told = broken.error?.targets ?? [];
			if (told.length) expect(broken.error.message).toMatch(/Đã xong: Lịch tu học.*Bấm lại/);
		}
		expect(told.map((item) => item.target)).toContain("event");
	});

	it("what a stopped first publish put out can be taken off, and the holding cannot be deleted before that", async () => {
		const holding = await newHolding(editor, seriesId);
		const db = breakable(w);
		for (let failAt = 1; w.count("calendar_event WHERE status = 'published'") === 0; failAt++) {
			db.arm(failAt);
			await publish(holding.id, holding.version);
		}
		db.arm(1);
		await publish(holding.id, holding.version);
		db.disarm();
		expect(w.get("SELECT status FROM event_instance").status).toBe("draft");
		expect((await editor.call("DELETE", `event-instances/${holding.id}`)).error.code).toBe("still_live");
		const off = await unpublish(holding.id, holding.version);
		expect(off.status, JSON.stringify(off.json)).toBe(200);
		expect(off.data.instance.status).toBe("draft");
		expect(w.count("calendar_event WHERE status = 'published'")).toBe(0);
		expect((await editor.call("DELETE", `event-instances/${holding.id}`)).status).toBe(204);
	});
});

describe("taking off", () => {
	it("hides the holding and what it made; publishing again shows the same records", async () => {
		const { id, instance } = await published();
		const off = await unpublish(id, instance.version);
		expect(off.status, JSON.stringify(off.json)).toBe(200);
		expect(actions(off.data.targets)).toEqual(["event:hidden", "news:hidden", "talk:hidden"]);
		expect(off.data.instance).toMatchObject({ status: "hidden", slugLocked: true });
		expect(off.data.targets.every((item: Target) => item.publicPath === null)).toBe(true);
		expect(w.count("post WHERE status = 'published'")).toBe(1);
		expect((await unpublish(id, await versionOf(id))).error.code).toBe("not_live");
		expect((await publish(id, await versionOf(id))).status).toBe(200);
		expectComplete();
		expect(w.get("SELECT first_published_at, published_at FROM event_instance")).toEqual({ first_published_at: "2026-09-01T03:00:00.000Z", published_at: "2026-09-01T03:00:00.000Z" });
	});

	it("wants the rights over what it hides, before the first write", async () => {
		const { id, instance } = await published();
		const helper = await w.as(customAccount(w.raw, "helper", ["eventSeries.view", "eventSeries.publish", "events.update", "events.publish"]));
		expect((await unpublish(id, instance.version, helper)).status).toBe(403);
		expectComplete();
	});

	it("carries on after a failure", async () => {
		for (let failAt = 1; failAt <= 4; failAt++) {
			const { id, instance } = await published(fullDoc({ title: `Kỳ ${failAt}` }));
			const db = breakable(w);
			db.arm(failAt);
			expect((await unpublish(id, instance.version)).status).toBe(500);
			db.disarm();
			expect((await unpublish(id, await versionOf(id))).status).toBe(200);
			expect(w.count("calendar_event WHERE status = 'published'")).toBe(0);
		}
	});
});

describe("the address and the trash of a published holding", () => {
	it("keeps its address for good once it was public", async () => {
		const { id, instance } = await published();
		const refused = await editor.call("PUT", `event-instances/${id}`, { version: instance.version, doc: fullDoc(), slug: "dia-chi-moi" });
		expect([refused.status, refused.error.code]).toEqual([409, "slug_locked"]);
		expect((await editor.call("PUT", `event-instances/${id}`, { version: instance.version, doc: fullDoc(), slug: instance.slug })).status).toBe(200);
	});

	it("is not deleted while live; deleted and restored it shows nothing, and publishing picks its records up again", async () => {
		w.raw.exec("INSERT INTO calendar_event (id, slug, title, start_date, end_date) VALUES ('ev-cu', 'vu-lan-cu', 'Vu Lan cũ', '2026-08-14', '2026-08-14')");
		const linked = [{ type: "post" as const, id: "post-1060" }];
		const { id, instance } = await published(fullDoc({ linked }));
		expect((await editor.call("DELETE", `event-instances/${id}`)).error.code).toBe("still_live");
		await unpublish(id, instance.version);
		expect((await editor.call("DELETE", `event-instances/${id}`)).status).toBe(204);
		// what was attached is free for another holding; what it made still belongs to it
		expect(w.all("SELECT role FROM event_instance_link ORDER BY role")).toEqual([{ role: "event" }, { role: "news" }, { role: "talk" }]);
		expect((await editor.call("POST", `trash/event_instance/${id}/restore`, {})).status).toBe(200);
		expect(w.get("SELECT status FROM event_instance").status).toBe("hidden");
		expect([w.count("post WHERE status = 'published'"), w.count("calendar_event WHERE status = 'published'")]).toEqual([1, 1]);
		const again = await publish(id, await versionOf(id));
		expect(actions(again.data.targets)).toEqual(["event:updated", "news:updated", "talk:updated", "linked:linked"]);
	});

	it("counts live holdings on the series", async () => {
		await published();
		await newHolding(editor, seriesId, fullDoc({ title: "Nháp" }));
		expect((await editor.call("GET", "event-series")).data.series[0]).toMatchObject({ instanceCount: 2, liveCount: 1 });
	});
});
