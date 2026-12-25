// The month of a library picture (`media.photo_month`): "2025-08", or "2025-06N" for the leap sixth lunar month. Text sorts in the
// right order ("2025-06" < "2025-06N" < "2025-07"). Pure, with no server code: the screens and the backfill script use it too.
const PHOTO_MONTH = /^(?:19|20)\d{2}-(?:0[1-9]|1[0-2])N?$/;
const MONTH = /^(?:0[1-9]|1[0-2])N?$/;
const YEAR = /^(?:19|20)\d{2}$/;

export const isPhotoMonth = (value: string): boolean => PHOTO_MONTH.test(value);
/** "08" or "06N": a month of any year. */
export const isMonth = (value: string): boolean => MONTH.test(value);
export const isYear = (value: string): boolean => YEAR.test(value);

/** Vietnam has kept UTC+7 all year since 1975, so the month is read off the clock moved by seven hours. */
export const vietnamMonth = (at: Date): string => new Date(at.getTime() + 7 * 3_600_000).toISOString().slice(0, 7);

/** The month in the first `/YEAR/MONTH/` of a path ("wp-content/uploads/2026/10/65.jpg", or a folder that ends with it), else null. */
export function monthInPath(path: string | null | undefined): string | null {
	const found = /(?:^|\/)((?:19|20)\d{2})\/(0[1-9]|1[0-2])(?=\/|$)/.exec(path ?? "");
	return found ? `${found[1]}-${found[2]}` : null;
}

/** "08" -> "Tháng 8", "06N" -> "Tháng 6 nhuận". */
export const monthLabel = (month: string): string => `Tháng ${Number(month.slice(0, 2))}${month.endsWith("N") ? " nhuận" : ""}`;
/** "2025-06N" -> "Tháng 6 nhuận năm 2025". */
export const photoMonthLabel = (value: string): string => `${monthLabel(value.slice(5))} năm ${value.slice(0, 4)}`;

/** The twelve months, then the twelve leap ones: a leap month is a choice of its own. */
export const MONTHS: readonly string[] = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0"));
export const LEAP_MONTHS: readonly string[] = MONTHS.map((month) => `${month}N`);
