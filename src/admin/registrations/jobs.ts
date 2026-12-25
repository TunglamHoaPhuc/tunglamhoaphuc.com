// The two scheduled jobs of the course registration (src/admin/cron/jobs.ts).
import type { CronEnv, CronJob } from "../cron/types";
import { openWorkerMailer } from "./mailSession";
import { purgeExpired } from "./purge";
import { sendReminders } from "./reminder";

/** 08:00 in Vietnam, once a day. Does nothing until the switch is on and the mail server is set up. */
export const registrationReminderJob: CronJob = {
	name: "dang-ky: thư nhắc",
	cron: "0 1 * * *",
	async run(env: CronEnv, now: Date) {
		if (!env.DB || !env.ADMIN_ENC_KEY) return;
		await sendReminders(env.DB, env.ADMIN_ENC_KEY, openWorkerMailer, now);
	},
};

/** 02:00 in Vietnam, once a day. */
export const registrationPurgeJob: CronJob = {
	name: "dang-ky: xóa dữ liệu quá hạn",
	cron: "0 19 * * *",
	async run(env: CronEnv, now: Date) {
		if (env.DB) await purgeExpired(env.DB, now);
	},
};
