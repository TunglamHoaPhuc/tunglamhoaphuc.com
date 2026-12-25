// The limits of the real database (helpers/strictD1.ts), which node:sqlite does not have: what goes over them is a 500 on the site only.
import { describe, expect, it } from "vitest";
import { world } from "../helpers/adminWorld";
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
});
