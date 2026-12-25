// The limits of the real database (helpers/strictD1.ts), which node:sqlite does not have: what goes over them is a 500 on the site only.
import { describe, expect, it } from "vitest";
import { likeWord } from "../../../src/admin/http/paging";
import { world } from "../helpers/adminWorld";
import { contentWorld } from "../helpers/contentWorld";
import { addEvent, addRegistration, registrationWorld } from "../helpers/registrationWorld";
import { SEEDS } from "../helpers/specialWorld";
import { strictD1 } from "../helpers/strictD1";

describe("within D1's limits", () => {
	it("sets a new password from the mailed link, and forgets the failed sign-ins of that account only", async () => {
		const w = await world(SEEDS);
		strictD1(w.raw);
		const visitor = w.client();
		for (const email of ["admin@example.test", "editor@example.test"]) for (let i = 0; i < 2; i++) expect((await visitor.signIn(email, "sai-mat-khau")).status).toBe(401);
		const counters = () => (w.raw.prepare("SELECT key FROM auth_throttle WHERE substr(key, 1, 6) = 'login:'").all() as { key: string }[]).length;
		expect(counters()).toBe(2);

		await visitor.call("POST", "auth/forgot-password", { email: "admin@example.test" });
		await Promise.all(w.deferred);
		const token = /token=([\w-]+)/.exec(w.mails[0].text)![1];
		expect((await visitor.call("POST", "auth/reset-password", { token, password: "Mat-khau-moi-456" })).status).toBe(200);
		expect(counters()).toBe(1);
		expect((await visitor.signIn("admin@example.test", "Mat-khau-moi-456")).status).toBe(200);
	});

	it("cuts a long search word to 50 bytes, never inside a character or an escape", () => {
		expect(likeWord("50%_\\")).toBe("%50\\%\\_\\\\%");
		for (const word of ["a".repeat(48), "a".repeat(49), "Nguyễn Thị Hồng Ngọc Diệu Phương Thảo Trần Lê", "南無阿弥陀仏".repeat(5), `${"a".repeat(47)}%b`, "%".repeat(60), "😀".repeat(20)]) {
			const pattern = likeWord(word);
			expect([word, Buffer.byteLength(pattern) <= 50, Buffer.byteLength(pattern) > 44, pattern.includes("\ufffd")]).toEqual([word, true, true, false]);
			expect([word, word.startsWith(pattern.slice(1, -1).replace(/\\(.)/g, "$1"))]).toEqual([word, true]);
			expect([word, /(^|[^\\])(\\\\)*%$/.test(pattern)]).toEqual([word, true]); // the last % is not an escaped one
		}
	});

	it("finds a registration by a long name, and answers a long number", async () => {
		const w = await registrationWorld();
		addEvent(w.raw, "a");
		const name = "Nguyễn Thị Hồng Ngọc Diệu Phương Thảo Trần Lê";
		addRegistration(w.raw, "a", { full_name: name });
		addRegistration(w.raw, "a");
		strictD1(w.raw);
		const admin = await w.as("admin@example.test");
		expect((await admin.call("POST", "registrations/search", { q: name })).data?.rows.map((row: { fullName: string }) => row.fullName)).toEqual([name]);
		expect((await admin.call("POST", "registrations/export", { q: name })).data?.count).toBe(1);
		expect((await admin.call("POST", "registrations/search", { q: "9".repeat(100) })).data?.rows).toEqual([]);
	});

	it("finds terms, translated posts, accounts and log lines by a long text", async () => {
		const w = await contentWorld();
		const title = "Đại lễ cầu siêu báo hiếu mùa Vu Lan tại Tùng Lâm Hòa Phúc năm 2026";
		w.raw.prepare("UPDATE post SET title = ?, search_text = ? WHERE id = 'post-1060'").run(title, "dai le cau sieu bao hieu mua vu lan tai tung lam hoa phuc nam 2026");
		w.raw.prepare("INSERT INTO translation_term (id, vi, ja, version) VALUES ('t1', 'Nam mô A Di Đà Phật', ?, 1)").run("南無阿弥陀仏".repeat(5));
		strictD1(w.raw);
		const root = await w.as("root@example.test");
		const q = encodeURIComponent(title);
		expect((await root.call("GET", `translation-terms?q=${encodeURIComponent("南無阿弥陀仏".repeat(5))}`)).data?.terms.map((term: { id: string }) => term.id)).toEqual(["t1"]);
		expect((await root.call("GET", `translations/items/post?q=${q}`)).data?.map((item: { refId: string }) => item.refId)).toEqual(["post-1060"]);
		expect((await root.call("GET", `translations/items/post?q=${"a".repeat(60)}`)).data).toEqual([]);
		for (const path of ["posts?", "posts/related-candidates?", "users?", "audit?", "events?", "media?", "link-targets?type=post&"]) expect([path, (await root.call("GET", `${path}q=${q}`)).status]).toEqual([path, 200]);
	});

	it("answers one unbroken word longer than a pattern may be, such as a pasted address", async () => {
		const w = await contentWorld();
		strictD1(w.raw);
		const root = await w.as("root@example.test");
		const q = "a".repeat(60);
		for (const path of ["posts?", "posts/related-candidates?", "series?", "series/options?", "tri-tue/pin-options?type=post&", "tri-tue/pin-options?type=series&"]) expect([path, (await root.call("GET", `${path}q=${q}`)).status]).toEqual([path, 200]);
	});

	it("lists a hundred posts to translate on one page", async () => {
		const w = await contentWorld();
		const add = w.raw.prepare("INSERT INTO post (id, slug, section, title, status, published_date) VALUES (?, ?, 'dong-chay-hoang-phap', ?, 'published', '2026-01-01')");
		for (let i = 0; i < 105; i++) add.run(`dai-${i}`, `dai-${i}`, `Bài ${i}`);
		strictD1(w.raw);
		const page = await (await w.as("root@example.test")).call("GET", "translations/items/post?pageSize=100");
		expect([page.status, page.data?.length]).toEqual([200, 100]);
	});
});
