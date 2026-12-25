// Runs the jobs whose schedule has come. Each job stands alone: one that throws is written to the log by name and the others still run.
import type { CronEnv, CronJob } from "./types";

export async function runJobs(jobs: readonly CronJob[], cron: string, env: CronEnv, now: Date): Promise<{ name: string; ok: boolean }[]> {
	return Promise.all(
		jobs
			.filter((job) => job.cron === cron)
			.map(async (job) => {
				try {
					await job.run(env, now);
					return { name: job.name, ok: true };
				} catch (error) {
					// The name of the error only: its message may hold a row's value or an address.
					console.error(`cron: ${job.name} failed (${error instanceof Error ? error.name : "unknown"})`);
					return { name: job.name, ok: false };
				}
			}),
	);
}
