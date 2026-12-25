// The settings of the course registration (CK-01): one row of its own in `setting`. The public site reads `days` of it (src/lib/dang-ky of the v3
// branch) to say on the form how long the data is kept, so the shape and the default here and there must stay equal.
import { z } from "zod";
import type { AdminDb } from "../db";
import { getSetting } from "../ops/store";
import { DEFAULT_BODY, DEFAULT_SUBJECT, templateProblem } from "./template";

export const CONFIG_KEY = "dang-ky.cau-hinh";
export const DEFAULT_DAYS = 90;
export const MAX_DAYS = 730;

export type RegistrationConfig = {
	/** Days the data is kept after the last day of the course. */
	days: number;
	reminder: { enabled: boolean; subject: string; body: string };
	version: number;
};

const day = z.number({ error: "Nhập số ngày." }).int("Số ngày phải là số nguyên.").min(1, "Ít nhất 1 ngày.").max(MAX_DAYS, `Nhiều nhất ${MAX_DAYS} ngày.`);

export const configInput = z.object({
	days: day,
	reminder: z.object({
		enabled: z.boolean(),
		subject: z.string().trim().min(1, "Nhập tiêu đề thư.").max(150, "Tiêu đề dài nhất 150 ký tự."),
		body: z.string().trim().min(1, "Nhập nội dung thư.").max(4000, "Nội dung dài nhất 4000 ký tự."),
	}),
	version: z.number().int().min(0),
});

/** What is stored, or the defaults for anything missing or not usable. The mail goes out only when the switch is exactly `true`. */
export async function readConfig(db: AdminDb): Promise<RegistrationConfig> {
	const stored = await getSetting<Partial<RegistrationConfig>>(db, CONFIG_KEY);
	const mail = stored?.reminder;
	const usable = (value: unknown): value is string => typeof value === "string" && !!value.trim();
	const body = usable(mail?.body) && !templateProblem(mail.body, true) ? mail.body : DEFAULT_BODY;
	const subject = usable(mail?.subject) && !templateProblem(mail.subject, false) ? mail.subject : DEFAULT_SUBJECT;
	return {
		days: day.safeParse(stored?.days).success ? (stored!.days as number) : DEFAULT_DAYS,
		reminder: { enabled: mail?.enabled === true, subject, body },
		version: Number.isInteger(stored?.version) ? (stored!.version as number) : 0,
	};
}
