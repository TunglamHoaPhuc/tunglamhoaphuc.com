// RV-33 after review: what somebody did by hand to the records of a holding stays, a holding can always be taken off, and a publish that
// stops anywhere (first, again, taking off) can be carried on.
import { gunzipSync } from "node:zlib";
import { beforeEach, describe, expect, it } from "vitest";
import type { AdminDb } from "../../../src/admin/db";
import { exportStream } from "../../../src/admin/ops/backup";
import { freeSlug } from "../../../src/admin/eventSeries/common";
import { partialPublishMayShow } from "../../../src/admin/eventSeries/partial";
import type { InstanceDetail, Target } from "../../../src/admin/eventSeries/types";
import { ApiError } from "../../../src/admin/http/errors";
import { slugify } from "../../../src/admin/slug";
import { slugFor } from "../../../src/admin/special/common";
import { MAX_TALKS, type EventDoc } from "../../../src/libs/eventSeries/document";
import { breakable, breakLock, countQueries, eventSeriesWorld, fullDoc, newHolding, newSeries, save, type Client, type EventSeriesWorld, type Raw } from "../helpers/eventSeriesWorld";
import { customAccount } from "../helpers/sec2";

let w: EventSeriesWorld;
let editor: Client;
let seriesId: string;
async function start() {
	w = await eventSeriesWorld();
	editor = await w.as("editor@example.test");
	seriesId = (await newSeries(editor)).id as string;
}
beforeEach(start);

const publish = (id: string, version: number, client = editor) => client.call("POST", `event-instances/${id}/publish`, { version });
const unpublish = (id: string, version: number) => editor.call("POST", `event-instances/${id}/unpublish`, { version });
const detail = async (id: string, client = editor) => (await client.call("GET", `event-instances/${id}`)).data as InstanceDetail;
const versionOf = async (id: string) => (await detail(id)).version;
async function ok(result: Awaited<ReturnType<typeof publish>>) {
	expect(result.status, JSON.stringify(result.json)).toBe(200);
	return result.data as { instance: InstanceDetail; targets: Target[] };
}
async function first(doc = fullDoc()) {
	const holding = await newHolding(editor, seriesId, doc);
	await ok(await publish(holding.id, holding.version));
	return holding.id;
}
const saveNew = async (id: string, doc: EventDoc) => (await save(editor, id, await versionOf(id), doc)).version;
const again = async (id: string, doc: EventDoc) => ok(await publish(id, await saveNew(id, doc)));
const takeOff = async (id: string) => ok(await unpublish(id, await versionOf(id)));
const actions = (targets: Target[]) => targets.map((item) => `${item.target}:${item.action}${item.editedElsewhere ? ":edited" : ""}`);
const idOf = (role: string) => w.get("SELECT entity_id FROM event_instance_link WHERE role = ?", role).entity_id as string;
const post = (role: string) => w.get("SELECT * FROM post WHERE id = ?", idOf(role));
const event = () => w.get("SELECT * FROM calendar_event WHERE id = ?", idOf("event"));
const patchPost = async (role: string, body: Raw) => expect((await editor.call("PATCH", `posts/${idOf(role)}`, { version: post(role).version, ...body })).status).toBe(200);
const patchEvent = async (body: Raw) => {
	const result = await editor.call("PATCH", `events/${idOf("event")}`, { version: event().version, ...body });
	expect(result.status, JSON.stringify(result.json)).toBe(200);
};

describe("1. a record somebody took off by hand", () => {
	it("stays off when the holding is published again: its fields are written, its status is not touched", async () => {
		const id = await first();
		expect((await editor.call("POST", `posts/${idOf("talk")}/hide`, {})).status).toBe(200);
		expect((await editor.call("POST", `posts/${idOf("news")}/unpublish`, {})).status).toBe(200);
		await patchEvent({ status: "hidden" });
		expect(actions((await detail(id)).targets)).toEqual(["event:kept_hidden", "news:kept_hidden", "talk:kept_hidden"]);
		const { targets } = await again(id, fullDoc({ location: "Sân chùa", newsHtml: "<p>Bài mới.</p>" }));
		expect(actions(targets)).toEqual(["event:kept_hidden", "news:kept_hidden", "talk:kept_hidden"]);
		expect(targets.every((item) => item.publicPath === null)).toBe(true);
		expect([event().status, post("news").status, post("talk").status]).toEqual(["hidden", "draft", "hidden"]);
		expect([event().location, post("news").content_html]).toEqual(["Sân chùa", "<p>Bài mới.</p>"]);
		// and still after a third time, now that the fields were written while it was off
		expect(actions((await again(id, fullDoc({ location: "Chánh điện" }))).targets)).toEqual(["event:kept_hidden", "news:kept_hidden", "talk:kept_hidden"]);
	});

	it("stays off when it was scheduled for later, and through taking the holding off and publishing it again", async () => {
		const id = await first();
		await editor.call("POST", `posts/${idOf("news")}/unpublish`, {});
		expect((await editor.call("POST", `posts/${idOf("news")}/publish`, { publishAt: "2026-12-01T00:00:00.000Z" })).status).toBe(200);
		expect(actions((await again(id, fullDoc())).targets)).toEqual(["event:unchanged", "news:kept_hidden", "talk:unchanged"]);
		expect(post("news").status).toBe("scheduled");
		await editor.call("POST", `posts/${idOf("talk")}/hide`, {});
		// taking off hides what is live; the news keeps the time somebody gave it, and the talk was off already, by hand
		expect(actions((await takeOff(id)).targets)).toEqual(["event:hidden", "news:kept_hidden"]);
		expect(actions((await again(id, fullDoc())).targets)).toEqual(["event:updated", "news:kept_hidden", "talk:kept_hidden"]);
		expect(post("news")).toMatchObject({ status: "scheduled", publish_at: "2026-12-01T00:00:00.000Z" });
	});

	it("is the holding's again once somebody shows it by hand", async () => {
		const id = await first();
		await takeOff(id);
		await editor.call("POST", `posts/${idOf("news")}/publish`, {});
		expect(actions((await again(id, fullDoc())).targets)).toEqual(["event:updated", "news:unchanged", "talk:updated"]);
		await editor.call("POST", `posts/${idOf("news")}/hide`, {});
		expect(actions((await again(id, fullDoc())).targets)).toEqual(["event:unchanged", "news:kept_hidden", "talk:unchanged"]);
	});

	it("only takes the right to edit, not to publish, when it stays off", async () => {
		const id = await first();
		await patchEvent({ status: "hidden" });
		const version = await saveNew(id, fullDoc({ location: "Sân chùa" }));
		const helper = await w.as(customAccount(w.raw, "helper", ["eventSeries.view", "eventSeries.publish", "events.update"]));
		expect(actions((await ok(await publish(id, version, helper))).targets)).toEqual(["event:kept_hidden", "news:unchanged", "talk:unchanged"]);
	});
});

describe("2. a record edited by hand while the holding had it hidden", () => {
	it("is announced before the publish and shown by it, with the flag; one nobody touched has no flag", async () => {
		const id = await first();
		await takeOff(id);
		expect(actions((await detail(id)).targets)).toEqual(["event:hidden", "news:hidden", "talk:hidden"]);
		await patchPost("news", { title: "Sửa lúc ẩn" });
		await patchEvent({ location: "Nơi sửa tay" });
		expect(actions((await detail(id)).targets)).toEqual(["event:hidden:edited", "news:hidden:edited", "talk:hidden"]);
		const result = await again(id, fullDoc());
		expect(actions(result.targets)).toEqual(["event:updated:edited", "news:updated:edited", "talk:updated"]);
		expect([post("news").title, post("news").status, event().location, event().status]).toEqual(["Sửa lúc ẩn", "published", "Nơi sửa tay", "published"]);
		expect(actions(result.instance.targets)).toEqual(["event:unchanged", "news:unchanged", "talk:unchanged"]);
	});

	it("does not take the holding's own writes for somebody else's when a publish stops before showing the record", async () => {
		const id = await first();
		await takeOff(id);
		const version = await saveNew(id, fullDoc({ newsHtml: "<p>Mới.</p>", gallery: fullDoc().gallery.slice(1) }));
		const db = breakable(w);
		for (let at = 1; post("news").status === "hidden" && at < 9; at++) {
			db.arm(at);
			await publish(id, version);
			db.disarm();
			if (post("news").status === "hidden") expect(actions((await detail(id)).targets)).toContain("news:hidden");
		}
	});
});

describe("3. taking off when something the records point at is gone", () => {
	it.each(["the linked post is in the trash", "the picture was deleted although in use", "the type was removed"])("%s", async (what) => {
		const id = await first();
		if (what.startsWith("the linked")) {
			await patchEvent({ linkedPostId: idOf("news") });
			expect((await editor.call("DELETE", `posts/${idOf("news")}`)).status).toBe(204);
		} else if (what.startsWith("the picture")) {
			expect((await (await w.as("root@example.test")).call("DELETE", "media/media-a?force=1")).status).toBe(204);
		} else w.raw.exec("UPDATE category SET deleted_at = '2026' WHERE id = 'event::khoa-le'");
		await takeOff(id);
		expect(event()).toMatchObject({ status: "hidden", title: "Vu Lan 2026", location: "Chánh điện" });
		// only the reference that is lost goes
		expect([event().linked_post_id, event().image_media_id, event().category_id]).toEqual([
			null,
			what.startsWith("the picture") ? null : "media-a",
			what.startsWith("the type") ? null : "event::khoa-le",
		]);
		expect(post("talk").status).toBe("hidden");
	});

	it("puts the picture back on the event when it is in the library again", async () => {
		const id = await first();
		w.raw.exec("UPDATE media SET deleted_at = '2026' WHERE id = 'media-a'");
		await takeOff(id);
		expect(event().image_media_id).toBeNull();
		w.raw.exec("UPDATE media SET deleted_at = NULL WHERE id = 'media-a'");
		await again(id, fullDoc());
		expect(event()).toMatchObject({ image_media_id: "media-a", status: "published" });
	});

	it("a lost link on the event does not stop a publish either", async () => {
		const id = await first();
		w.raw.exec("INSERT INTO post (id, slug, title, section, published_date) VALUES ('p-x', 'p-x', 'X', 'dong-chay-hoang-phap', '2026-01-01')");
		await patchEvent({ linkedPostId: "p-x" });
		await editor.call("DELETE", "posts/p-x");
		await again(id, fullDoc({ location: "Sân chùa" }));
		expect(event()).toMatchObject({ location: "Sân chùa", linked_post_id: null, status: "published" });
	});
});

describe("4. the address of a series", () => {
	it("is fixed once one of its holdings was public, taken off and deleted ones included; the rest can still be edited", async () => {
		const put = async (body: Raw) => editor.call("PUT", `event-series/${seriesId}`, { version: (await editor.call("GET", `event-series/${seriesId}`)).data.version, ...body });
		const holding = await newHolding(editor, seriesId);
		expect((await put({ slug: "vu-lan-bao-hieu" })).data).toMatchObject({ slug: "vu-lan-bao-hieu", slugLocked: false });
		await ok(await publish(holding.id, holding.version));
		const locked = async () => {
			const refused = await put({ slug: "ten-moi" });
			expect([refused.status, refused.error?.code, Object.keys(refused.error?.fields ?? {})]).toEqual([409, "slug_locked", ["slug"]]);
		};
		await locked();
		await takeOff(holding.id);
		await locked();
		expect((await editor.call("DELETE", `event-instances/${holding.id}`)).status).toBe(204);
		await locked();
		expect((await put({ slug: "vu-lan-bao-hieu", title: "Tên khác" })).data).toMatchObject({ slug: "vu-lan-bao-hieu", title: "Tên khác", slugLocked: true });
	});
});

describe("5. the sound fields of a talk's post", () => {
	it("are compared and written one by one", async () => {
		const id = await first();
		w.raw.exec("INSERT INTO media (id, r2_key, mime) VALUES ('audio-x', 'audio/x.mp3', 'audio/mpeg')");
		await patchPost("talk", { extra: { audioUrl: "https://example.com/dung.mp3", audioMediaId: "audio-x", duration: "1:02:03" } });
		const talk = (over: Partial<EventDoc["talks"][number]>) => fullDoc({ talks: [{ ...fullDoc().talks[0], ...over }] });
		await again(id, talk({ duration: "1:02:04" }));
		expect(JSON.parse(post("talk").extra as string)).toEqual({ audioUrl: "https://example.com/dung.mp3", audioMediaId: "audio-x", duration: "1:02:04" });
		await again(id, talk({ duration: "" }));
		expect(JSON.parse(post("talk").extra as string)).toEqual({ audioUrl: "https://example.com/dung.mp3", audioMediaId: "audio-x" });
	});

	it("a new sound on the holding wins over the one picked by hand from the library, which the site would play first", async () => {
		const id = await first();
		w.raw.exec("INSERT INTO media (id, r2_key, mime) VALUES ('audio-x', 'audio/x.mp3', 'audio/mpeg')");
		await patchPost("talk", { extra: { audioUrl: "/anh-goc/audio/vu-lan.mp3", audioMediaId: "audio-x", duration: "1:02:03" } });
		const usage = () => w.count("media_usage WHERE media_id = 'audio-x' AND entity_id = ?", idOf("talk"));
		expect(usage()).toBe(1);
		await again(id, fullDoc({ talks: [{ ...fullDoc().talks[0], audioUrl: "/anh-goc/audio/moi.mp3" }] }));
		expect(JSON.parse(post("talk").extra as string)).toEqual({ audioUrl: "/anh-goc/audio/moi.mp3", duration: "1:02:03" });
		expect(usage()).toBe(0);
	});
});

describe("6. nothing is taken over from what a person can type", () => {
	it("a draft event or post that looks like the holding's own is left alone", async () => {
		const holding = await newHolding(editor, seriesId);
		w.raw.prepare("INSERT INTO calendar_event (id, slug, title, start_date, end_date, status, notes, location, description) VALUES ('la', 'la', 'Lạ', '2026-01-01', '2026-01-01', 'draft', ?, 'X', '<b>X</b>')").run(`Tạo từ kỳ khóa tu ${holding.id}`);
		const before = JSON.stringify(w.get("SELECT * FROM calendar_event WHERE id = 'la'"));
		expect(actions((await ok(await publish(holding.id, holding.version))).targets)).toEqual(["event:created", "news:created", "talk:created"]);
		expect(JSON.stringify(w.get("SELECT * FROM calendar_event WHERE id = 'la'"))).toBe(before);
		expect(idOf("event")).not.toBe("la");
	});

	it("a record and its tie to the holding are made in one write", async () => {
		const holding = await newHolding(editor, seriesId);
		const db = breakable(w);
		for (let at = 1; at < 9; at++) {
			db.arm(at);
			await publish(holding.id, holding.version);
			db.disarm();
			expect(w.count("calendar_event e WHERE NOT EXISTS (SELECT 1 FROM event_instance_link l WHERE l.entity_id = e.id)")).toBe(0);
			expect(w.count("post p WHERE p.id != 'post-1060' AND NOT EXISTS (SELECT 1 FROM event_instance_link l WHERE l.entity_id = p.id)")).toBe(0);
		}
	});
});

describe("7. D1's 1,000 queries a request (a batch counts as one)", () => {
	it("the largest holding, pictures in the text and 150 posts of the same name included, stays far below", async () => {
		const add = w.raw.prepare("INSERT INTO media (id, r2_key, mime) VALUES (?, ?, 'image/webp')");
		const ids = (prefix: string, n: number) =>
			Array.from({ length: n }, (_, i) => {
				add.run(`${prefix}-${i}`, `cms/${prefix}-${i}/v1/a.webp`);
				return `${prefix}-${i}`;
			});
		const body = (prefix: string) => ids(prefix, 300).map((id) => `<p><img data-media-id="${id}" src="/anh-goc/cms/${id}/v1/a.webp"></p>`).join("");
		const album = (prefix: string) => ids(prefix, 300).map((mediaId) => ({ mediaId, title: "", caption: "" }));
		const insert = w.raw.prepare("INSERT INTO post (id, slug, title, section, published_date) VALUES (?, ?, 'Khai thị', ?, '2026-01-01')");
		for (let i = 1; i <= 150; i++) insert.run(`kt-${i}`, i === 1 ? "khai-thi" : `khai-thi-${i}`, "tri-tue-phat-phap");
		const linked = Array.from({ length: 30 }, (_, i) => {
			insert.run(`cu-${i}`, `cu-${i}`, "dong-chay-hoang-phap");
			return { type: "post" as const, id: `cu-${i}` };
		});
		const talks = (prefix: string) => Array.from({ length: MAX_TALKS }, (_, i) => ({ ...fullDoc().talks[0], key: `${prefix}${i}`, title: "Khai thị" }));
		const holding = await newHolding(editor, seriesId, fullDoc({ talks: talks("a"), gallery: album("p"), newsHtml: body("b"), linked }));
		const counter = countQueries(w);
		await ok(await publish(holding.id, holding.version));
		const once = counter.state.queries;
		const version = await saveNew(holding.id, fullDoc({ title: "Khác", talks: talks("z"), gallery: album("q"), newsHtml: body("c"), linked }));
		counter.state.queries = 0;
		await ok(await publish(holding.id, version));
		const replaced = counter.state.queries;
		counter.off();
		expect(once).toBeLessThan(600);
		expect(replaced).toBeLessThan(600);
		expect(w.count("post WHERE slug = 'khai-thi-151'")).toBe(1);
	}, 60_000);
});

describe("8. titles that are nothing but a tag", () => {
	it("are refused by field, before anything is written", async () => {
		const wrong: [Partial<EventDoc>, string][] = [
			[{ title: "<Vu Lan 2026>" }, "doc.title"],
			[{ newsTitle: "<Vu Lan 2026>" }, "doc.newsTitle"],
			[{ talks: [{ ...fullDoc().talks[0], title: "<b></b>" }] }, "doc.talks.0.title"],
		];
		let holding = await newHolding(editor, seriesId);
		for (const [over, field] of wrong) {
			holding = await save(editor, holding.id, holding.version, fullDoc(over));
			const refused = await publish(holding.id, holding.version);
			expect([field, refused.status, Object.keys(refused.error?.fields ?? {})]).toEqual([field, 400, [field]]);
			expect(w.count("calendar_event")).toBe(0);
		}
	});
});

describe("9 and more. stopping anywhere", () => {
	const next = () =>
		fullDoc({ title: "Tên khác", newsTitle: "Tin khác", newsHtml: "<p>Khác</p>", gallery: [{ mediaId: "media-b", title: "", caption: "" }], talks: [{ ...fullDoc().talks[0], key: "bai-2", title: "Hai" }, { ...fullDoc().talks[0], points: ["Mới"] }], linked: [] });
	const free = () => expect(w.get("SELECT publishing_at FROM event_instance").publishing_at).toBeNull();

	it.each(["before", "after"] as const)("publishing again, whichever write fails (%s it lands): carried on, nothing twice", async (mode) => {
		let finished = 0;
		for (let at = 1; !finished; at++) {
			expect(at).toBeLessThan(40);
			await start();
			const id = await first();
			const version = await saveNew(id, next());
			const db = breakable(w);
			db.arm(at, mode);
			const result = await publish(id, version);
			const total = db.state.seen;
			db.disarm();
			free();
			if (result.status === 200) {
				// Past the last write; or it was the last one, it landed and only the answer was lost.
				if (mode === "after") expect(total).toBe(at);
				finished = at;
			} else {
				expect([at, result.status, result.error.code]).toEqual([at, 500, "publish_failed"]);
				await ok(await publish(id, version));
			}
			expect([w.count("post WHERE id != 'post-1060' AND status = 'published'"), w.count("post"), w.count("calendar_event"), w.count("event_instance_link")]).toEqual([3, 4, 1, 4]);
			expect(w.get("SELECT content_html, title, gallery_count FROM post WHERE id = ?", idOf("news"))).toEqual({ content_html: "<p>Khác</p>", title: "Tin khác", gallery_count: 1 });
			expect(event().title).toBe("Tên khác");
			expect((await detail(id)).hasChanges).toBe(false);
		}
		expect(finished).toBeGreaterThan(5);
	}, 120_000);

	it.each(["before", "after"] as const)("taking off, whichever write fails (%s it lands): carried on, and shown again by the next publish", async (mode) => {
		let finished = 0;
		for (let at = 1; !finished; at++) {
			expect(at).toBeLessThan(20);
			await start();
			const id = await first();
			const version = await versionOf(id);
			const db = breakable(w);
			db.arm(at, mode);
			const result = await unpublish(id, version);
			db.disarm();
			free();
			if (result.status === 200) finished = at;
			else {
				expect([at, result.status, result.error.code]).toEqual([at, 500, "publish_failed"]);
				await ok(await unpublish(id, version));
			}
			expect([w.count("post WHERE status = 'published'"), w.count("calendar_event WHERE status = 'published'"), w.get("SELECT status FROM event_instance").status]).toEqual([1, 0, "hidden"]);
			// it was the holding that hid them, however it went, so it shows them again, and nobody edited them
			expect(actions((await ok(await publish(id, await versionOf(id)))).targets)).toEqual(["event:updated", "news:updated", "talk:updated"]);
		}
		expect(finished).toBeGreaterThan(3);
	}, 120_000);

	it("a last write that landed without an answer counts as done; one that somebody else made does not", async () => {
		const holding = await newHolding(editor, seriesId);
		const db = breakable(w);
		db.arm(0);
		await ok(await publish(holding.id, holding.version));
		const last = db.state.seen;
		await start();
		const other = await newHolding(editor, seriesId);
		const broken = breakable(w);
		broken.arm(last, "after");
		const result = await ok(await publish(other.id, other.version));
		expect(result.instance).toMatchObject({ status: "published", version: other.version + 1 });
		// the same place, not landed: an error, and the holding is still a draft
		await start();
		const third = await newHolding(editor, seriesId);
		breakable(w).arm(last, "before");
		expect((await publish(third.id, third.version)).status).toBe(500);
		expect(w.get("SELECT status FROM event_instance").status).toBe("draft");
	});

	it.each(["before", "after"] as const)("the lock itself failing (%s it lands): nothing twice, and nobody waits two minutes", async (mode) => {
		for (let at = 1; ; at++) {
			expect(at).toBeLessThan(20);
			await start();
			const holding = await newHolding(editor, seriesId);
			const lock = breakLock(w, at, mode);
			const result = await publish(holding.id, holding.version);
			const hit = lock.state.seen >= at;
			lock.off();
			free();
			if (!hit) {
				expect(result.status).toBe(200);
				break;
			}
			expect([at, result.status, result.error?.code]).toEqual([at, 500, "publish_failed"]);
			await ok(await publish(holding.id, holding.version));
			expect([w.count("calendar_event"), w.count("post"), w.count("event_instance_link")]).toEqual([1, 3, 3]);
		}
	}, 60_000);
});

describe("10. the backup", () => {
	it("reads the holdings and their ties 20 rows at a time (a holding may be 1.8 MB) and saves them all", async () => {
		for (let i = 0; i < 25; i++) await newHolding(editor, seriesId, fullDoc({ title: `Kỳ ${i}` }));
		const real = w.deps.env.DB;
		const sizes: unknown[] = [];
		const spy: AdminDb = {
			prepare: (sql) => {
				const statement = real.prepare(sql);
				return /FROM "event_instance(_link)?" /.test(sql) ? { ...statement, bind: (...values) => (sizes.push(values[1]), statement.bind(...values)) } : statement;
			},
			batch: (statements) => real.batch(statements),
		};
		const packed = Buffer.from(await new Response(exportStream(spy, w.clock.now) as BodyInit).arrayBuffer());
		const saved = JSON.parse(gunzipSync(packed).toString("utf8")) as { tables: Record<string, { rows: unknown[] }> };
		expect(sizes).toEqual([20, 20, 20]);
		expect(saved.tables.event_instance.rows).toHaveLength(25);
	});
});

describe("11. a publish that stopped midway", () => {
	it("may have changed the site: its cache is dropped as well", () => {
		for (const status of [409, 500, 502]) for (const act of ["publish", "unpublish"]) expect(partialPublishMayShow("POST", `event-instances/ky-1/${act}`, status), `${act} ${status}`).toBe(true);
		for (const [method, path, status] of [
			["POST", "event-instances/ky-1/publish", 200], ["POST", "event-instances/ky-1/publish", 400], ["POST", "event-instances/ky-1/publish", 401], ["POST", "event-instances/ky-1/publish", 403], ["POST", "event-instances/ky-1/publish", 404],
			["PUT", "event-instances/ky-1", 409], ["POST", "event-instances/ky-1/preview-link", 500], ["POST", "event-instances//publish", 500], ["POST", "event-instances/ky-1/publish/x", 500], ["POST", "posts/p/publish", 500], ["GET", "event-instances/ky-1/publish", 500],
		] as const) expect(partialPublishMayShow(method, path, status), `${method} ${path} ${status}`).toBe(false);
	});
});

describe("13. preview links", () => {
	it("are logged without their code, and die when the holding is taken off or deleted, restored or not", async () => {
		w.deps.env.PREVIEW_SECRET = "p".repeat(40);
		const nonce = () => w.get("SELECT preview_nonce FROM event_instance").preview_nonce as string;
		const id = await first();
		const made = await editor.call("POST", `event-instances/${id}/preview-link`, {});
		expect(made.status).toBe(200);
		expect(w.count("audit_log WHERE action = 'event_instance.preview_link' AND entity_id = ?", id)).toBe(1);
		const log = JSON.stringify(w.all("SELECT * FROM audit_log"));
		expect(log).not.toContain(nonce());
		expect(log).not.toContain("xem-thu?ma=");
		expect(log).not.toContain(new URL(made.data.url).searchParams.get("ma")!.split(".")[1]);
		const one = nonce();
		await takeOff(id);
		const two = nonce();
		expect(two).not.toBe(one);
		await editor.call("DELETE", `event-instances/${id}`);
		const three = nonce();
		expect(three).not.toBe(two);
		await editor.call("POST", `trash/event_instance/${id}/restore`, {});
		expect([one, two]).not.toContain(nonce());
		expect(three).toHaveLength(one.length);
	});
});

describe("14. attached things that are not on the site", () => {
	it("are refused by field; their title is told only to somebody who may see that module", async () => {
		w.raw.exec("INSERT INTO post (id, slug, title, section, published_date, status) VALUES ('p-nhap', 'p-nhap', 'BÀI CHƯA CÔNG BỐ', 'dong-chay-hoang-phap', '2026-01-01', 'draft')");
		const holding = await newHolding(editor, seriesId, fullDoc({ linked: [{ type: "post", id: "p-nhap" }, { type: "post", id: "post-1060" }] }));
		const refused = await publish(holding.id, holding.version);
		expect([refused.status, Object.keys(refused.error.fields)]).toEqual([400, ["doc.linked.0"]]);
		expect(w.count("calendar_event")).toBe(0);
		expect((await detail(holding.id)).linkedItems[0]).toMatchObject({ title: "BÀI CHƯA CÔNG BỐ", date: "2026-01-01" });
		const outsider = await w.as(customAccount(w.raw, "outsider", ["eventSeries.view"]));
		const seen = await detail(holding.id, outsider);
		expect(JSON.stringify(seen)).not.toContain("BÀI CHƯA CÔNG BỐ");
		expect(seen.linkedItems[0]).toMatchObject({ id: "p-nhap", title: "(Mục chưa hiện trên trang)", date: "" });
		expect(seen.linkedItems[1].title).toBe("Lễ Vu Lan báo hiếu");
	});

	it("also when they went off after the holding was published", async () => {
		const id = await first(fullDoc({ linked: [{ type: "post", id: "post-1060" }] }));
		w.raw.exec("UPDATE post SET status = 'hidden', title = 'TÊN ĐÃ GIẤU' WHERE id = 'post-1060'");
		const outsider = await w.as(customAccount(w.raw, "outsider", ["eventSeries.view"]));
		expect(JSON.stringify(await detail(id, outsider))).not.toContain("TÊN ĐÃ GIẤU");
	});
});

// ------------------------------------------------------------------ the second review

describe("N1. long names that are taken already", () => {
	/** A name whose address has a dash at `dash` (0-based) and would be `length` characters long, uncut. */
	const named = (length: number, dash: number) => `${"x".repeat(dash)} ${"y".repeat(length - dash - 1)}`;

	it("every shortened address is one the services store as it is", async () => {
		for (const length of [60, 61, 62, 78, 79, 80, 81]) {
			for (let dash = length - 6; dash < length - 1; dash++) {
				const base = slugify(named(length, dash));
				const seen = new Set<string>();
				for (let n = 0; n < 205; n++) {
					const slug = await freeSlug(base, async (candidate) => seen.has(candidate));
					expect([slugFor(slug, ""), slugify(slug, Number.MAX_SAFE_INTEGER), slug.length <= 80]).toEqual([slug, slug, true]);
					seen.add(slug);
				}
			}
		}
		// the last resort cuts at 60
		const base = slugify(named(80, 59));
		expect(await freeSlug(base, async (slug) => slug === base || /-\d{1,3}$/.test(slug))).toMatch(/^x{59}-[a-z0-9]+$/);
	});

	it.each([[78, 76], [79, 77], [80, 77], [81, 77], [81, 76]])("an address of %i characters with a dash at %i, three times: event, news, talk and holding", async (length, dash) => {
		const title = named(length, dash);
		for (let n = 1; n <= 3; n++) {
			const holding = await newHolding(editor, seriesId, fullDoc({ title, newsTitle: title, talks: [{ ...fullDoc().talks[0], title }] }));
			expect(actions((await ok(await publish(holding.id, holding.version))).targets)).toEqual(["event:created", "news:created", "talk:created"]);
		}
		const base = slugify(title);
		const second = `${base.slice(0, 78).replace(/-+$/, "")}-2`;
		const third = `${base.slice(0, 78).replace(/-+$/, "")}-3`;
		for (const from of ["calendar_event", "event_instance", "post WHERE section = 'tri-tue-phat-phap'", "post WHERE section = 'dong-chay-hoang-phap' AND id != 'post-1060'"]) {
			expect(new Set(w.all(`SELECT slug FROM ${from}`).map((row) => row.slug)), from).toEqual(new Set([base, second, third]));
		}
		expect(w.count("event_instance_link")).toBe(9);
	});
});

describe("N2. titles of records that are not on the site", () => {
	const SECRET = "TÊN ĐANG GIẤU";
	const may = (name: string, ...more: string[]) => w.as(customAccount(w.raw, name, ["eventSeries.view", "eventSeries.publish", "events.update", "events.publish", ...more]));

	it("an attached one is not named by taking off, to somebody who may not see its module", async () => {
		const id = await first(fullDoc({ newsHtml: "", gallery: [], talks: [], linked: [{ type: "post", id: "post-1060" }] }));
		w.raw.prepare("UPDATE post SET status = 'draft', title = ? WHERE id = 'post-1060'").run(SECRET);
		const outsider = await may("outsider");
		const result = await outsider.call("POST", `event-instances/${id}/unpublish`, { version: await versionOf(id) });
		expect(result.status).toBe(200);
		expect(JSON.stringify(result.json)).not.toContain(SECRET);
		expect(result.data.targets[1]).toMatchObject({ target: "linked", title: "(Mục chưa hiện trên trang)" });
	});

	it("one the holding made goes by the name the holding gave it: when looked at, when published, in the trash and in an error", async () => {
		const id = await first();
		await editor.call("POST", `posts/${idOf("news")}/hide`, {});
		await patchPost("news", { title: SECRET });
		const outsider = await may("outsider");
		expect(JSON.stringify(await detail(id, outsider))).not.toContain(SECRET);
		expect((await detail(id, outsider)).targets[1]).toMatchObject({ title: "Đại lễ Vu Lan 2026", action: "kept_hidden" });
		expect((await detail(id)).targets[1].title).toBe(SECRET);

		const shown = await publish(id, await versionOf(id), outsider);
		expect([shown.status, JSON.stringify(shown.json).includes(SECRET)]).toEqual([200, false]);

		// stopped midway: the last batch fails, and the error lists what is done
		const version = await versionOf(id);
		const db = breakable(w);
		db.arm(1);
		const stopped = await publish(id, version, outsider);
		db.disarm();
		expect([stopped.status, JSON.stringify(stopped.json).includes(SECRET), stopped.error.message.includes("Đại lễ Vu Lan 2026")]).toEqual([500, false, true]);

		await editor.call("DELETE", `posts/${idOf("news")}`);
		const trashed = await publish(id, await versionOf(id), outsider);
		expect([trashed.status, trashed.error.code, JSON.stringify(trashed.json).includes(SECRET)]).toEqual([409, "managed_trashed", false]);
		expect((await publish(id, await versionOf(id))).error.message).toContain(SECRET);
	});

	it("the holding that has an attached one is named only to somebody who may see the holdings", async () => {
		const linked = [{ type: "post" as const, id: "post-1060" }];
		await first(fullDoc({ title: "KỲ KHÁC", linked }));
		const holding = await newHolding(editor, seriesId, fullDoc({ linked }));
		const message = async (client: Client) => (await publish(holding.id, holding.version, client)).error.fields["doc.linked.0"] as string;
		expect(await message(editor)).toBe('Mục này đã thuộc kỳ "KỲ KHÁC".');
		expect(await message(await w.as(customAccount(w.raw, "blind", ["eventSeries.publish"])))).toBe("Mục này đã thuộc kỳ khác.");
	});
});

describe("N3. a time somebody gave a post by hand", () => {
	const LATER = "2026-10-01T03:00:00.000Z";
	const schedule = async (role: string) => {
		await editor.call("POST", `posts/${idOf(role)}/unpublish`, {});
		expect((await editor.call("POST", `posts/${idOf(role)}/publish`, { publishAt: LATER })).status).toBe(200);
	};

	it("stays through taking the holding off and publishing it again, as often as wanted", async () => {
		const id = await first();
		await schedule("news");
		const before = JSON.stringify(post("news"));
		for (let round = 0; round < 2; round++) {
			expect(actions((await takeOff(id)).targets)).toEqual(["event:hidden", "news:kept_hidden", "talk:hidden"]);
			expect(JSON.stringify(post("news"))).toBe(before);
			expect((await unpublish(id, await versionOf(id))).error.code).toBe("not_live");
			expect(actions((await again(id, fullDoc())).targets)).toEqual(["event:updated", "news:kept_hidden", "talk:updated"]);
			expect(JSON.stringify(post("news"))).toBe(before);
		}
	});

	it("once it has come, the post is on the site again and is taken off like the rest, also when the holding is off already", async () => {
		const id = await first();
		await schedule("news");
		await takeOff(id);
		w.clock.now = new Date("2026-10-02T03:00:00.000Z");
		editor = await w.as("editor@example.test"); // the old session has run out by then
		expect(actions((await detail(id)).targets)).toEqual(["event:hidden", "news:unchanged", "talk:hidden"]);
		expect(actions((await takeOff(id)).targets)).toEqual(["news:hidden"]);
		expect(post("news").status).toBe("hidden");
	});

	it("keeps the holding out of the trash, and the refusal says what to do about it", async () => {
		const id = await first();
		await schedule("news");
		await takeOff(id);
		const refused = await editor.call("DELETE", `event-instances/${id}`);
		expect([refused.status, refused.error.code]).toEqual([409, "still_live"]);
		expect(refused.error.message).toContain('"Đại lễ Vu Lan 2026"');
		expect(refused.error.message).toContain("hẹn giờ");
		await editor.call("POST", `posts/${idOf("news")}/hide`, {});
		expect((await editor.call("DELETE", `event-instances/${id}`)).status).toBe(204);
	});

	it("also stays when its part is taken out of the holding", async () => {
		const id = await first();
		await schedule("talk");
		expect(actions((await again(id, fullDoc({ talks: [] }))).targets)).toEqual(["event:unchanged", "news:unchanged", "talk:kept_hidden"]);
		expect(post("talk")).toMatchObject({ status: "scheduled", publish_at: LATER });
	});
});

describe("N4. stopped midway by something other than a conflict", () => {
	it.each([
		["the event is done", fullDoc()],
		["only the first write of the news is done", fullDoc({ linked: [{ type: "event", id: "ev-a" }] })],
	])("answers 409 with the code and the words of what went wrong, so the site is refreshed: %s", async (_what, doc) => {
		w.raw.exec("INSERT INTO calendar_event (id, slug, title, start_date, end_date, status) VALUES ('ev-a', 'ev-a', 'Có sẵn', '2026-08-14', '2026-08-14', 'published')");
		const holding = await newHolding(editor, seriesId, doc);
		const real = w.deps.env.DB;
		w.deps.env.DB = {
			prepare: (sql) => real.prepare(sql),
			batch: async (statements) => {
				const result = await real.batch(statements);
				w.raw.exec("UPDATE media SET deleted_at = '2026' WHERE id = 'media-b'");
				return result;
			},
		};
		const result = await publish(holding.id, holding.version);
		w.deps.env.DB = real;
		expect([result.status, result.error.code]).toEqual([409, "invalid"]);
		expect(result.error.message).toContain("Có ảnh không còn trong thư viện.");
		expect(partialPublishMayShow("POST", `event-instances/${holding.id}/publish`, result.status)).toBe(true);
		// pressed again: refused before any write, so it is an ordinary 400
		expect((await publish(holding.id, holding.version)).status).toBe(400);
	});

	it.each([400, 403, 404])("the same for taking off (%i)", async (status) => {
		const id = await first();
		const version = await versionOf(id);
		const real = w.deps.env.DB;
		let seen = 0;
		w.deps.env.DB = {
			prepare: (sql) => real.prepare(sql),
			batch: async (statements) => {
				if (++seen === 2) throw new ApiError(status, "code_x", "Câu gốc.");
				return real.batch(statements);
			},
		};
		const result = await unpublish(id, version);
		w.deps.env.DB = real;
		expect([result.status, result.error.code, result.error.message.startsWith("Câu gốc.")]).toEqual([409, "code_x", true]);
	});
});

describe("N7. posts the page of a holding cannot show", () => {
	beforeEach(() => {
		const insert = w.raw.prepare("INSERT INTO post (id, slug, title, section, published_date, status) VALUES (?, ?, ?, ?, '2026-01-01', 'published')");
		for (const section of ["dong-chay-hoang-phap", "tri-tue-phat-phap", "vu-tru-phat-giao"]) insert.run(`p-${section}`, `p-${section}`, `Bài ${section}`, section);
	});

	it("are not offered", async () => {
		const offered = (await editor.call("GET", `event-instances/link-options?type=post&q=${encodeURIComponent("Bài")}`)).data.items.map((item: Raw) => item.id);
		expect(offered.sort()).toEqual(["p-dong-chay-hoang-phap", "p-tri-tue-phat-phap"]);
	});

	it("are refused by field before anything is written; the two sections that have a page are taken", async () => {
		const linked = ["p-dong-chay-hoang-phap", "p-vu-tru-phat-giao", "p-tri-tue-phat-phap"].map((id) => ({ type: "post" as const, id }));
		const holding = await newHolding(editor, seriesId, fullDoc({ linked }));
		const refused = await publish(holding.id, holding.version);
		expect([refused.status, Object.keys(refused.error.fields)]).toEqual([400, ["doc.linked.1"]]);
		expect(refused.error.fields["doc.linked.1"]).toContain("Dòng Chảy Hoằng Pháp và Trí Tuệ Phật Pháp");
		expect(w.count("calendar_event")).toBe(0);
		await again(holding.id, fullDoc({ linked: [linked[0], linked[2]] }));
	});
});
