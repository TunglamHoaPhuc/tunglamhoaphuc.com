// The nightly purge is for good and a backup does not hold registrations, so a wrong date on a course must not empty its list.
import { describe, expect, it } from "vitest";
import { purgeExpired } from "../../../src/admin/registrations/purge";
import { addEvent, addRegistration, registrationWorld } from "../helpers/registrationWorld";
import { count } from "../helpers/specialWorld";

describe("registrations: the purge and a wrong course date", () => {
	it("keeps who signed up a few days ago when the course is given a date of last year by mistake", async () => {
		const w = await registrationWorld();
		addEvent(w.raw, "a");
		addRegistration(w.raw, "a", { created_at: "2026-12-20T03:00:00.000Z", retention_days: 90 });
		addRegistration(w.raw, "a", { created_at: "2026-12-26T18:30:00.000Z", retention_days: null });
		w.raw.exec("UPDATE calendar_event SET start_date = '2026-01-10', end_date = '2026-01-12' WHERE id = 'a'");
		expect(await purgeExpired(w.db, new Date("2026-12-27T02:00:00+07:00"))).toEqual({ removed: 0 });
		// The date is put right the next day: nobody is missing.
		w.raw.exec("UPDATE calendar_event SET start_date = '2027-01-10', end_date = '2027-01-12' WHERE id = 'a'");
		expect(await purgeExpired(w.db, new Date("2026-12-28T02:00:00+07:00"))).toEqual({ removed: 0 });
		expect(count(w.raw, "registration")).toBe(2);
	});

	it("is never later than promised: somebody who signed up on the last day of the course", async () => {
		const w = await registrationWorld();
		addEvent(w.raw, "a", { start_date: "2026-09-01", end_date: "2026-09-03" });
		addRegistration(w.raw, "a", { created_at: "2026-09-03T16:59:00.000Z", retention_days: 90 });
		expect(await purgeExpired(w.db, new Date("2026-12-02T02:00:00+07:00"))).toEqual({ removed: 0 });
		expect(await purgeExpired(w.db, new Date("2026-12-03T02:00:00+07:00"))).toEqual({ removed: 1 });
	});
});
