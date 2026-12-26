// Pure pieces of the Trang Kho Ảnh Tư Liệu screen.
import type { KhoAnhMocSetting } from "@/libs/khoAnhSettings";

/** A row of the mốc form: the year as typed, and a key of its own so adding or removing keeps the others' fields. */
export type MocRow = Omit<KhoAnhMocSetting, "year"> & { uid: string; year: string };

export const toRows = (moc: KhoAnhMocSetting[]): MocRow[] => moc.map((item) => ({ ...item, uid: `y${item.year}`, year: String(item.year) }));

export const newRow = (uid: string): MocRow => ({ uid, year: "", label: "", text: "", imageMediaId: null, enabled: true });

const yearOf = (row: MocRow) => (/^\d{4}$/.test(row.year.trim()) ? Number(row.year.trim()) : 0);

/** Oldest first, rows without a year last: the order the server stores, so its "<row>.<field>" errors point at the right row. */
export const sortRows = (rows: MocRow[]): MocRow[] => [...rows].sort((a, b) => (yearOf(a) || Infinity) - (yearOf(b) || Infinity));

/** What is sent: a year that is not four digits goes as 0, which the server refuses with its own message. */
export const toValue = (rows: MocRow[]): KhoAnhMocSetting[] => rows.map((row) => ({ year: yearOf(row), label: row.label, text: row.text, imageMediaId: row.imageMediaId, enabled: row.enabled }));

/** Vietnamese "chữ": the groups of letters between spaces. */
export const wordCount = (value: string): number => value.split(/\s+/).filter(Boolean).length;
