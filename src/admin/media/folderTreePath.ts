// Where a picture sent from an article or from a holding (khóa tu) is filed: Năm / Tháng / Sự kiện, such as "2026 / Tháng 08 / Vu Lan 2026".
// No server code is imported: the admin screens use this file too.
import { slugify } from "../slug";

/** "2026-08"; an "N" at the end is a leap month of the lunar calendar ("2026-06N"). The same words the library keeps in `photo_month`. */
export const MONTH_KEY = /^((?:19|20)\d{2})-(0[1-9]|1[0-2])(N?)$/;
/** The longest name a folder may have (the same as the "Tạo thư mục" form). */
export const FOLDER_NAME_MAX = 60;

const DAY = /^((?:19|20)\d{2}-(?:0[1-9]|1[0-2]))-(?:0[1-9]|[12]\d|3[01])$/;

/** The month of the first of `days` (YYYY-MM-DD) that is a day; "" when none is. */
export function monthOf(...days: (string | null | undefined)[]): string {
	for (const day of days) {
		const found = DAY.exec(day?.trim() ?? "");
		if (found) return found[1];
	}
	return "";
}

/** One line of at most `max` characters, cut between two words. */
function shortName(name: string, max: number): string {
	const line = name.replace(/\s+/g, " ").trim();
	if (line.length <= max) return line;
	const cut = line.slice(0, max + 1);
	const space = cut.lastIndexOf(" ");
	return (space > max / 2 ? cut.slice(0, space) : line.slice(0, max)).replace(/[\s,.;:–-]+$/, "");
}

/** The names from the top folder down. An occasion with no letter or digit in its name has no folder of its own: its pictures stay in the month. */
export function folderNames({ month, name }: { month: string; name: string }): string[] {
	const found = MONTH_KEY.exec(month);
	if (!found) return [];
	const occasion = shortName(name, FOLDER_NAME_MAX);
	return [found[1], `Tháng ${found[2]}${found[3]}`, ...(slugify(occasion, FOLDER_NAME_MAX) ? [occasion] : [])];
}

/** What `media/folders/tree` answers. */
export type FolderTree = {
	/** The month the picture is of, as `photo_month` keeps it. */
	month: string;
	/** The names, from the top folder down. */
	path: string[];
	/** The folder at the end of the path; null while it does not exist. */
	folderId: string | null;
	/** This person may make the folders that are missing. */
	canCreate: boolean;
};
