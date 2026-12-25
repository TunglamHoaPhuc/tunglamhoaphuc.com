// The scheduled jobs: the schedules declared to Cloudflare are the ones the jobs ask for, and one broken job never stops the others.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { JOBS } from "../../../src/admin/cron/jobs";
import { runJobs } from "../../../src/admin/cron/run";
import type { CronJob } from "../../../src/admin/cron/types";

afterEach(() => vi.restoreAllMocks());

describe("scheduled jobs", () => {
	it("declares exactly the schedules the jobs need", () => {
		const config = readFileSync("cloudflare.config.ts", "utf8");
		const declared = [...config.matchAll(/schedule: "([^"]+)"/g)].map((match) => match[1]).sort();
		expect(declared).toEqual([...new Set(JOBS.map((job) => job.cron))].sort());
		expect(new Set(JOBS.map((job) => job.name)).size).toBe(JOBS.length);
	});

	it("keeps vinext's handler and every export of it in the Worker's entry", () => {
		const entry = readFileSync("src/worker.ts", "utf8");
		expect(entry).toContain('export * from "vinext/server/fetch-handler"');
		expect(entry).toMatch(/export default \{\s*\.\.\.handler,/);
		expect(readFileSync("cloudflare.config.ts", "utf8")).toContain('entrypoint: "./src/worker.ts"');
	});

	it("runs the jobs of the schedule that fired, at the time it was due, and carries on past a broken one", async () => {
		const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
		const ran: string[] = [];
		const job = (name: string, cron: string, fail = false): CronJob => ({
			name,
			cron,
			run: async (_env, now) => {
				if (fail) throw new Error("so 0900000000 cua ong A");
				ran.push(`${name} ${now.toISOString()}`);
			},
		});
		const now = new Date("2027-01-08T01:00:00Z");
		const result = await runJobs([job("một", "0 1 * * *"), job("hỏng", "0 1 * * *", true), job("hai", "0 1 * * *"), job("giờ khác", "0 19 * * *")], "0 1 * * *", {}, now);
		expect(ran).toEqual([`một ${now.toISOString()}`, `hai ${now.toISOString()}`]);
		expect(result).toEqual([{ name: "một", ok: true }, { name: "hỏng", ok: false }, { name: "hai", ok: true }]);
		expect(JSON.stringify(log.mock.calls)).toContain("hỏng");
		expect(JSON.stringify(log.mock.calls)).not.toContain("0900000000");
	});

	it("does nothing, quietly, on a server that is not set up", async () => {
		for (const job of JOBS) await expect(job.run({}, new Date())).resolves.toBeUndefined();
	});
});
