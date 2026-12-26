// Every scheduled job of the admin Worker. To add one: write it as a `CronJob` (./types.ts), import it here, add it to the list, and add its
// cron expression to `triggers` in cloudflare.config.ts when no other job uses that time yet.
import { facebookJob } from "../facebook/job";
import { registrationPurgeJob, registrationReminderJob } from "../registrations/jobs";
import { youtubeJob } from "../youtube/job";
import type { CronJob } from "./types";

export type { CronEnv, CronJob } from "./types";

export const JOBS: readonly CronJob[] = [
	registrationReminderJob,
	registrationPurgeJob,
	youtubeJob,
	facebookJob,
];
