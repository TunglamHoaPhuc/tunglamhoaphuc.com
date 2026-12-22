// RV-33: series and holdings before anything is published: rights, versions, addresses, drafts, picture usage, the trash.
import { beforeEach, describe, expect, it } from "vitest";
import { affectsPublicSite } from "../../../src/admin/http/publicEffect";
import { registeredRoutes } from "../../../src/admin/http/api";
import type { InstanceDetail, SeriesDetail, SeriesItem } from "../../../src/admin/eventSeries/types";
import { eventSeriesWorld, fullDoc, newHolding, newSeries, save, type Client, type EventSeriesWorld, type Raw } from "../helpers/eventSeriesWorld";
import { customAccount } from "../helpers/sec2";

let w: EventSeriesWorld;
let editor: Client;
beforeEach(async () => {
	w = await eventSeriesWorld();
	editor = await w.as("editor@example.test");
});

describe("who may do what", () => {
	it("every route declares the right the spec gives it", () => {
		const table = registeredRoutes()
			.filter((route) => /^event-(series|instances)/.test(route.path))
			.map((route) => `${route.method} ${route.path} ${typeof route.needs === "object" ? `${route.needs.module}.${route.needs.action}` : route.needs}${route.own ? " own" : ""}`);
		expect(table.sort()).toEqual(
			[
				"GET event-series eventSeries.view",
				"POST event-series eventSeries.create",
				"GET event-series/:id eventSeries.view",
				"PUT event-series/:id eventSeries.update",
				"DELETE event-series/:id eventSeries.delete",
				"POST event-series/:id/instances eventSeries.create",
				"GET event-instances/link-options eventSeries.view",
				"GET event-instances/:id eventSeries.view",
				"PUT event-instances/:id eventSeries.update",
				"POST event-instances/:id/publish eventSeries.publish",
				"POST event-instances/:id/unpublish eventSeries.publish",
				"POST event-instances/:id/preview-link eventSeries.update",
				"POST event-instances/:id/suggest-points eventSeries.update",
				"DELETE event-instances/:id eventSeries.delete",
			].sort(),
		);
	});

	it("lets an author look and nothing more; a role without the module sees nothing; nobody signed in gets 401", async () => {
		const series = await newSeries(editor);
		const holding = await newHolding(editor, series.id as string);
		const writes: [string, string][] = [
			["POST", "event-series"], ["PUT", `event-series/${series.id}`], ["DELETE", `event-series/${series.id}`], ["POST", `event-series/${series.id}/instances`], ["PUT", `event-instances/${holding.id}`],
			["POST", `event-instances/${holding.id}/publish`], ["POST", `event-instances/${holding.id}/unpublish`], ["POST", `event-instances/${holding.id}/preview-link`], ["POST", `event-instances/${holding.id}/suggest-points`], ["DELETE", `event-instances/${holding.id}`],
		];
		const reads = ["event-series", `event-series/${series.id}`, `event-instances/${holding.id}`, "event-instances/link-options?type=post"];
		const author = await w.as("author@example.test");
		const viewer = await w.as("viewer@example.test");
		for (const path of reads) expect([path, (await author.call("GET", path)).status, (await viewer.call("GET", path)).status, (await w.client().call("GET", path)).status]).toEqual([path, 200, 403, 401]);
		for (const [method, path] of writes) expect([method, path, (await author.call(method, path, {})).status, (await viewer.call(method, path, {})).status]).toEqual([method, path, 403, 403]);
		expect((await author.call("GET", `event-instances/${holding.id}`)).data.rights).toEqual({ update: false, publish: false, delete: false });
		expect((await editor.call("GET", `event-instances/${holding.id}`)).data.rights).toEqual({ update: true, publish: true, delete: true });
	});

	it("drops the public cache for publishing, taking off and editing a series; not for drafts, links, suggestions or new holdings", () => {
		for (const [method, path] of [["POST", "event-instances/a/publish"], ["POST", "event-instances/a/unpublish"], ["PUT", "event-series/a"], ["DELETE", "event-series/a"]]) expect(affectsPublicSite(method, path), path).toBe(true);
		for (const [method, path] of [["PUT", "event-instances/a"], ["DELETE", "event-instances/a"], ["POST", "event-instances/a/preview-link"], ["POST", "event-instances/a/suggest-points"], ["POST", "event-series/a/instances"], ["POST", "event-series"], ["GET", "event-series"]]) {
			expect(affectsPublicSite(method, path), `${method} ${path}`).toBe(false);
		}
	});
});

describe("series", () => {
	it("is made with an address from its title, a revision, the cover's usage and an audit entry", async () => {
		const made = await editor.call("POST", "event-series", { title: "Vía A Di Đà", description: "Hằng năm", coverMediaId: "media-a" });
		expect(made.status, JSON.stringify(made.json)).toBe(200);
		const item = made.data as SeriesDetail;
		expect(item).toMatchObject({ slug: "via-a-di-da", status: "published", position: 1, instanceCount: 0, liveCount: 0, version: 1, publicPath: "/khoa-tu/via-a-di-da", coverMediaId: "media-a", instances: [] });
		expect(item.coverUrl).toContain("media-a");
		expect(w.get("SELECT version, created_by FROM revision WHERE entity_type = 'event_series' AND entity_id = ?", item.id)).toEqual({ version: 1, created_by: "editor" });
		expect(w.get("SELECT media_id FROM media_usage WHERE entity_type = 'event_series'")).toEqual({ media_id: "media-a" });
		expect(w.count("audit_log WHERE action = 'event_series.create'")).toBe(1);
		const list = (await editor.call("GET", "event-series")).data.series as SeriesItem[];
		expect(list.map((row) => row.title)).toEqual(["Vía A Di Đà"]);
	});

	it("refuses a missing title, a gone cover, a taken or reserved address, and a stale version", async () => {
		const series = await newSeries(editor);
		expect((await editor.call("POST", "event-series", { title: " " })).status).toBe(400);
		expect((await editor.call("POST", "event-series", { title: "A", coverMediaId: "media-gone" })).error.fields.coverMediaId).toBeTruthy();
		expect((await editor.call("POST", "event-series", { title: "A", slug: "vu-lan" })).error.code).toBe("slug_taken");
		expect((await editor.call("POST", "event-series", { title: "A", slug: "xem-thu" })).error.fields.slug).toBeTruthy();
		// from the title, the next free one is taken instead
		expect((await newSeries(editor, "Vu Lan")).slug).toBe("vu-lan-2");
		expect((await newSeries(editor, "Xem thử")).slug).toBe("xem-thu-2");
		expect((await editor.call("PUT", `event-series/${series.id}`, { version: 1, title: "Đại lễ Vu Lan" })).data).toMatchObject({ title: "Đại lễ Vu Lan", slug: "vu-lan", version: 2 });
		expect((await editor.call("PUT", `event-series/${series.id}`, { version: 1, title: "Muộn" })).error.code).toBe("conflict");
	});

	it("goes to the trash only when it has no holding, and comes back as it was", async () => {
		const series = await newSeries(editor);
		const holding = await newHolding(editor, series.id as string);
		const refused = await editor.call("DELETE", `event-series/${series.id}`);
		expect([refused.status, refused.error.code]).toEqual([409, "not_empty"]);
		expect((await editor.call("DELETE", `event-instances/${holding.id}`)).status).toBe(204);
		expect((await editor.call("DELETE", `event-series/${series.id}`)).status).toBe(204);
		// a holding cannot come back into a series that is in the trash itself
		const early = await editor.call("POST", `trash/event_instance/${holding.id}/restore`, {});
		expect([early.status, early.error.code]).toEqual([409, "series_deleted"]);
		expect((await editor.call("POST", `trash/event_series/${series.id}/restore`, {})).status).toBe(200);
		expect((await editor.call("POST", `trash/event_instance/${holding.id}/restore`, {})).status).toBe(200);
		expect((await editor.call("GET", `event-series/${series.id}`)).data.instances).toHaveLength(1);
	});

	it("is removed for good only after its holdings", async () => {
		const root = await w.as("root@example.test");
		const series = await newSeries(root);
		const holding = await newHolding(root, series.id as string);
		await root.call("DELETE", `event-instances/${holding.id}`);
		await root.call("DELETE", `event-series/${series.id}`);
		expect((await root.call("DELETE", `trash/event_series/${series.id}`)).error.code).toBe("in_use");
		expect((await root.call("DELETE", `trash/event_instance/${holding.id}`)).status).toBe(204);
		expect((await root.call("DELETE", `trash/event_series/${series.id}`)).status).toBe(204);
		for (const table of ["event_series", "event_instance", "event_instance_link"]) expect(w.count(table)).toBe(0);
		expect(w.count("revision WHERE entity_type LIKE 'event_%'")).toBe(0);
		expect(w.count("media_usage WHERE entity_type LIKE 'event_%'")).toBe(0);
	});
});

describe("holdings", () => {
	it("starts as an empty draft with an address of its own in the series; the newest year comes first", async () => {
		const series = await newSeries(editor);
		const other = await newSeries(editor, "Phật Đản");
		const make = (id: unknown, body: Raw) => editor.call("POST", `event-series/${id}/instances`, body);
		const first = (await make(series.id, { title: "Vu Lan 2025", startDate: "2025-08-20" })).data as InstanceDetail;
		expect(first).toMatchObject({ slug: "vu-lan-2025", status: "draft", hasChanges: true, startDate: "2025-08-20", endDate: "2025-08-20", version: 1, slugLocked: false, publishedAt: null, targets: [], linkedItems: [], aiAvailable: false });
		expect(first.publicPath).toBe("/khoa-tu/vu-lan/vu-lan-2025");
		expect(first.publicUrl).toBe("https://www.tunglamhoaphuc.com/khoa-tu/vu-lan/vu-lan-2025");
		expect(first.series).toEqual({ id: series.id, slug: "vu-lan", title: "Vu Lan" });
		expect((await make(series.id, { title: "Vu Lan 2026", startDate: "2026-08-14", endDate: "2026-08-16" })).status).toBe(200);
		expect((await make(series.id, { title: "Vu Lan 2025", startDate: "2025-08-20" })).data.slug).toBe("vu-lan-2025-2");
		expect((await make(series.id, { title: "X", slug: "vu-lan-2025", startDate: "2025-08-20" })).error.code).toBe("slug_taken");
		expect((await make(other.id, { title: "X", slug: "vu-lan-2025", startDate: "2025-08-20" })).status).toBe(200);
		expect((await make(series.id, { title: "X", startDate: "2025-08-20", endDate: "2025-08-01" })).error.fields.endDate).toBeTruthy();
		expect((await make("khong-co", { title: "X", startDate: "2025-08-20" })).status).toBe(404);
		expect((await editor.call("GET", `event-series/${series.id}`)).data.instances.map((row: Raw) => row.title)).toEqual(["Vu Lan 2026", "Vu Lan 2025", "Vu Lan 2025"]);
	});

	it("copies place, times, type, intro and tags of an earlier holding, moved to the new days, and nothing of what happened there", async () => {
		const series = await newSeries(editor);
		const old = await newHolding(editor, series.id as string);
		const made = await editor.call("POST", `event-series/${series.id}/instances`, { title: "Vu Lan 2027", startDate: "2027-08-03", endDate: "2027-08-05", copyFrom: old.id });
		expect(made.status, JSON.stringify(made.json)).toBe(200);
		const doc = made.data.doc;
		expect(doc).toMatchObject({ location: "Chánh điện", eventCategoryId: "event::khoa-le", introHtml: "<p>Kính mời quý Phật tử.</p>", tags: ["Vu Lan 2026"] });
		expect(doc.sessions.map((s: Raw) => s.date)).toEqual(["2027-08-03", "2027-08-04"]);
		expect([doc.talks, doc.gallery, doc.newsHtml, doc.newsTitle, doc.linked, doc.coverMediaId]).toEqual([[], [], "", "", [], null]);
		// a shorter holding drops the times that fall outside it
		const short = await editor.call("POST", `event-series/${series.id}/instances`, { title: "Vu Lan 2028", startDate: "2028-08-01", endDate: "2028-08-01", copyFrom: old.id });
		expect(short.data.doc.sessions).toHaveLength(1);
		expect((await editor.call("POST", `event-series/${series.id}/instances`, { title: "X", startDate: "2028-08-01", copyFrom: "khong-co" })).error.fields.copyFrom).toBeTruthy();
	});

	it("saves the draft as one version: cleaned HTML, list columns, revision, audit, picture usage", async () => {
		const series = await newSeries(editor);
		const holding = await newHolding(editor, series.id as string);
		const doc = fullDoc({ title: "Vu Lan PL 2570", introHtml: '<p onclick="x()">Mời<script>alert(1)</script></p><img src="https://evil.example/a.png"><img data-media-id="media-b" src="/anh-goc/cu.webp">' });
		const saved = await editor.call("PUT", `event-instances/${holding.id}`, { version: holding.version, doc });
		expect(saved.status, JSON.stringify(saved.json)).toBe(200);
		expect(saved.data.doc.introHtml).toMatch(/^<p>Mời<\/p><img src="\/anh-goc\/[^"]*media-b\/v1\/chua\.webp"/);
		expect(saved.data).toMatchObject({ title: "Vu Lan PL 2570", version: holding.version + 1, status: "draft" });
		expect(Object.keys(saved.data.media).sort()).toEqual(["media-a", "media-b"]);
		expect(saved.data.media["media-a"].url).toContain("media-a");
		expect(w.get("SELECT title, start_date, updated_by FROM event_instance WHERE id = ?", holding.id)).toEqual({ title: "Vu Lan PL 2570", start_date: "2026-08-14", updated_by: "editor" });
		expect(w.count("revision WHERE entity_type = 'event_instance' AND entity_id = ?", holding.id)).toBe(3);
		expect(w.all("SELECT media_id, field FROM media_usage WHERE entity_type = 'event_instance' ORDER BY media_id")).toEqual([{ media_id: "media-a", field: "draft" }, { media_id: "media-b", field: "draft" }]);
		// nothing reached the site
		expect([w.count("calendar_event"), w.count("post"), w.count("event_instance_link")]).toEqual([0, 1, 0]);
		expect(w.get("SELECT published_json FROM event_instance").published_json).toBeNull();
	});

	it("refuses a wrong document by field, a stale version, a taken or reserved address and a document that is too large", async () => {
		const series = await newSeries(editor);
		const a = await newHolding(editor, series.id as string);
		const b = await newHolding(editor, series.id as string, fullDoc({ title: "Khác" }));
		const put = (body: Raw, id = a.id) => editor.call("PUT", `event-instances/${id}`, body);
		expect((await put({ version: a.version, doc: { ...fullDoc(), sessions: [{ label: "", date: "2026-12-01", start: "08:00", end: "" }] } })).error.fields).toHaveProperty(["doc.sessions.0.date"]);
		const stale = await put({ version: a.version - 1, doc: fullDoc() });
		expect([stale.status, stale.error.code]).toEqual([409, "conflict"]);
		expect((await put({ version: a.version, doc: fullDoc(), slug: "khac" })).error.code).toBe("slug_taken");
		expect((await put({ version: a.version, doc: fullDoc(), slug: "xem-thu" })).error.fields.slug).toBeTruthy();
		const heavy = Array.from({ length: 6 }, (_, i) => ({ ...fullDoc().talks[0], key: `t${i}`, transcript: "ệ".repeat(60_000) }));
		const large = await put({ version: a.version, doc: fullDoc({ talks: heavy }) });
		expect([large.status, large.error.code]).toEqual([413, "too_large"]);
		expect((await put({ version: a.version, doc: fullDoc(), slug: "ram-thang-bay" })).data.slug).toBe("ram-thang-bay");
		expect((await put({ version: b.version, doc: fullDoc() }, "khong-co")).status).toBe(404);
	});

	it("two people saving at once: one of them gets a 409 and nothing of that save is kept", async () => {
		const series = await newSeries(editor);
		const holding = await newHolding(editor, series.id as string);
		const [one, two] = await Promise.all([
			editor.call("PUT", `event-instances/${holding.id}`, { version: holding.version, doc: fullDoc({ title: "Một" }) }),
			editor.call("PUT", `event-instances/${holding.id}`, { version: holding.version, doc: fullDoc({ title: "Hai" }) }),
		]);
		expect([one.status, two.status].sort()).toEqual([200, 409]);
		expect(w.count("audit_log WHERE action = 'event_instance.update'")).toBe(2); // the first save and the winner
	});

	it("does not let a picture of the draft be deleted from the library", async () => {
		const series = await newSeries(editor);
		await newHolding(editor, series.id as string);
		expect((await editor.call("DELETE", "media/media-b")).error.code).toBe("in_use");
	});

	it("offers events and posts to attach that belong to no holding yet", async () => {
		w.raw.exec("INSERT INTO calendar_event (id, slug, title, start_date, end_date) VALUES ('ev-1', 'vu-lan-cu', 'Vu Lan năm cũ', '2024-08-18', '2024-08-18'), ('ev-2', 'phat-dan', 'Phật Đản', '2024-05-22', '2024-05-22')");
		const events = await editor.call("GET", "event-instances/link-options?type=event&q=");
		expect(events.data.items.map((item: Raw) => item.id)).toEqual(["ev-1", "ev-2"]);
		expect(events.data.items[0]).toEqual({ type: "event", id: "ev-1", title: "Vu Lan năm cũ", date: "2024-08-18", adminPath: "/quan-tri/lich-tu-hoc/ev-1" });
		expect((await editor.call("GET", `event-instances/link-options?type=event&q=${encodeURIComponent("Đản")}`)).data.items.map((item: Raw) => item.id)).toEqual(["ev-2"]);
		expect((await editor.call("GET", "event-instances/link-options?type=post&q=vu%20lan")).data.items.map((item: Raw) => item.id)).toEqual(["post-1060"]);
		expect((await editor.call("GET", "event-instances/link-options?type=user")).status).toBe(400);
		w.raw.exec("INSERT INTO event_series (id, slug, title) VALUES ('s', 's', 'S')");
		w.raw.exec("INSERT INTO event_instance (id, series_id, slug, title, start_date, end_date, draft_json, preview_nonce) VALUES ('k', 's', 'k', 'K', '2026-01-01', '2026-01-01', '{}', 'n')");
		w.raw.exec("INSERT INTO event_instance_link (instance_id, entity_type, entity_id, role) VALUES ('k', 'calendar_event', 'ev-1', 'linked')");
		expect((await editor.call("GET", "event-instances/link-options?type=event")).data.items.map((item: Raw) => item.id)).toEqual(["ev-2"]);
		expect((await editor.call("GET", "event-instances/link-options?type=event&instance=k")).data.items.map((item: Raw) => item.id)).toEqual(["ev-1", "ev-2"]);
	});
});

describe("custom roles", () => {
	it("someone with update but not publish edits drafts, not a series that has a live holding", async () => {
		const series = await newSeries(editor);
		const holding = await newHolding(editor, series.id as string);
		const helper = await w.as(customAccount(w.raw, "helper", ["eventSeries.view", "eventSeries.update"]));
		expect((await helper.call("PUT", `event-series/${series.id}`, { version: 1, description: "Mới" })).status).toBe(200);
		expect((await editor.call("POST", `event-instances/${holding.id}/publish`, { version: holding.version })).status).toBe(200);
		const refused = await helper.call("PUT", `event-series/${series.id}`, { version: 2, title: "Đổi tên" });
		expect([refused.status, refused.error.code]).toEqual([403, "needs_publisher"]);
		const current = (await helper.call("GET", `event-instances/${holding.id}`)).data.version;
		expect(await save(helper, holding.id, current, fullDoc({ title: "Nháp mới" }))).toBeTruthy();
	});
});
