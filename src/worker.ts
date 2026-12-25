// The Worker's entry (cloudflare.config.ts). It is vinext's own handler with every export kept as it is (the Workers Cache needs its named
// entrypoints), plus `scheduled` for the jobs in src/admin/cron/jobs.ts. The jobs are loaded only when a schedule fires.
import handler from "vinext/server/fetch-handler";
import type { CronEnv } from "./admin/cron/types";

export * from "vinext/server/fetch-handler";

type Controller = { cron: string; scheduledTime: number };
type Context = { waitUntil(work: Promise<unknown>): void };

export default {
	...handler,
	async scheduled(controller: Controller, env: CronEnv, ctx: Context): Promise<void> {
		const work = Promise.all([import("./admin/cron/jobs"), import("./admin/cron/run")]).then(([{ JOBS }, { runJobs }]) => runJobs(JOBS, controller.cron, env, new Date(controller.scheduledTime)));
		ctx.waitUntil(work);
		await work;
	},
};
