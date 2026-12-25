// RV-11.3: the footer links of Quỳnh Nhai Cam Lộ Tự, kept apart from the temple's own details.
import { describe, expect, it } from "vitest";
import { world } from "../helpers/adminWorld";
import { count, SEEDS } from "../helpers/ops";

const PATH = "settings/quynh-nhai";
const FACEBOOK = "https://facebook.example.test/quynh-nhai";
const stored = (w: Awaited<ReturnType<typeof world>>) => (w.raw.prepare("SELECT value FROM setting WHERE key = 'site.quynh-nhai'").get() as { value: string } | undefined)?.value;

describe("Quỳnh Nhai links", () => {
	it("starts empty, saves under its own key with an audit entry and leaves site.info alone", async () => {
		const w = await world(SEEDS);
		const admin = await w.as("admin@example.test");
		w.raw.prepare("INSERT INTO setting (key, value) VALUES ('site.info', '{\"name\":\"Chùa\"}')").run();
		expect((await admin.call("GET", PATH)).data).toEqual({ facebook: "", website: "", version: 0 });
		const saved = await admin.call("PUT", PATH, { facebook: ` ${FACEBOOK} `, website: "", version: 0 });
		expect(saved.status).toBe(200);
		expect(saved.data).toEqual({ facebook: FACEBOOK, website: "", version: 1 });
		expect(JSON.parse(stored(w)!)).toEqual({ facebook: FACEBOOK, website: "", version: 1 });
		expect((w.raw.prepare("SELECT value FROM setting WHERE key = 'site.info'").get() as { value: string }).value).toBe('{"name":"Chùa"}');
		expect(count(w.raw, "audit_log", "action = 'settings.quynh_nhai_update' AND entity_id = 'site.quynh-nhai'")).toBe(1);
		expect((await admin.call("PUT", PATH, { facebook: "", website: "", version: 1 })).data).toEqual({ facebook: "", website: "", version: 2 });
	});

	it("takes https addresses only", async () => {
		const w = await world(SEEDS);
		const admin = await w.as("admin@example.test");
		for (const bad of ["http://x.test", "javascript:alert(1)", "//x.test", "facebook.com/x", "https://", "https://a b.test", "https://user:pass@x.test", `https://x.test/${"a".repeat(500)}`]) {
			const reply = await admin.call("PUT", PATH, { facebook: "", website: bad, version: 0 });
			expect(reply.status, bad).toBe(400);
			expect(reply.error.fields.website, bad).toBeTruthy();
		}
		expect(stored(w)).toBeUndefined();
	});

	it("refuses the save of someone who read an older version, and writes no audit entry for it", async () => {
		const w = await world(SEEDS);
		const admin = await w.as("admin@example.test");
		const root = await w.as("root@example.test");
		expect((await admin.call("PUT", PATH, { facebook: FACEBOOK, website: "", version: 0 })).status).toBe(200);
		const late = await root.call("PUT", PATH, { facebook: "", website: "https://x.test", version: 0 });
		expect(late.status).toBe(409);
		expect(JSON.parse(stored(w)!).facebook).toBe(FACEBOOK);
		expect(count(w.raw, "audit_log", "action = 'settings.quynh_nhai_update'")).toBe(1);
	});

	it("reads and repairs a row it cannot understand", async () => {
		const w = await world(SEEDS);
		const admin = await w.as("admin@example.test");
		for (const value of ["{hỏng", "5", '{"facebook":7,"version":"x"}']) {
			w.raw.prepare("INSERT OR REPLACE INTO setting (key, value) VALUES ('site.quynh-nhai', ?)").run(value);
			expect((await admin.call("GET", PATH)).data, value).toEqual({ facebook: "", website: "", version: 0 });
			expect((await admin.call("PUT", PATH, { facebook: FACEBOOK, website: "", version: 0 })).status, value).toBe(200);
		}
	});

	it("needs the settings right", async () => {
		const w = await world(SEEDS);
		for (const who of ["editor", "author"]) {
			const client = await w.as(`${who}@example.test`);
			expect((await client.call("GET", PATH)).status).toBe(403);
			expect((await client.call("PUT", PATH, { facebook: "", website: "", version: 0 })).status).toBe(403);
		}
	});
});
