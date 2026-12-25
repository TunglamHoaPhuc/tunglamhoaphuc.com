// What a scheduled job of the admin Worker is. The jobs themselves are listed in ./jobs.ts; the schedules they name are declared to
// Cloudflare in cloudflare.config.ts (`triggers`), and tests/unit/admin/cron.test.ts keeps the two lists equal.
import type { AdminEnv } from "../db";

/** The Worker's bindings as a job gets them: any of them may be missing on a server that is not set up. */
export type CronEnv = Partial<AdminEnv> & Record<string, unknown>;

export type CronJob = {
	/** A short name for the Worker log. */
	name: string;
	/** Cron expression in UTC (Vietnam is UTC+7): one of those declared in cloudflare.config.ts. */
	cron: string;
	/** Does the work of one run. `now` is the time the run was scheduled for. Must be safe to run twice. */
	run(env: CronEnv, now: Date): Promise<void>;
};
