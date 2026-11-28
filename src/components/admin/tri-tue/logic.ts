// Pure helpers of the Trang Trí Tuệ Phật Pháp and Bộ bài screens (no React, so tests/unit can run them).
import { SECTION_IDS, type Pin, type SectionId } from "@/libs/triTueSettings";

/** What the screens call each block of the page's layout. */
export const SECTION_LABELS: Record<SectionId, string> = {
	featured: "Nổi bật",
	book: "Sách & Ấn phẩm",
	article: "Bài viết",
	audio: "Pháp âm",
	video: "Video",
	reading: "Phòng đọc",
	invite: "Cuối trang",
};

export const KIND_LABELS: Record<string, string> = { book: "Sách", article: "Bài viết", audio: "Pháp âm", video: "Video" };

/** The rows of a list answer: the contract gives a row shape, not the envelope, so a bare array and `{ <name>: [...] }` both work. */
export function rowsOf<T>(data: unknown, name?: string): T[] {
	if (Array.isArray(data)) return data as T[];
	if (data && typeof data === "object") {
		const record = data as Record<string, unknown>;
		if (name && Array.isArray(record[name])) return record[name] as T[];
		const first = Object.values(record).find((value) => Array.isArray(value));
		if (first) return first as T[];
	}
	return [];
}

/** The series of a detail answer, flat or wrapped as `{ series, posts }`. */
export function flatSeries<T extends object>(data: unknown): (T & { posts?: unknown }) | null {
	if (!data || typeof data !== "object") return null;
	const record = data as Record<string, unknown>;
	if (record.series && typeof record.series === "object") return { ...(record.series as T), posts: record.posts ?? (record.series as Record<string, unknown>).posts };
	return record as T & { posts?: unknown };
}

/** A pin list with `pin` added: no duplicate, at most `max`. Returns the same list when nothing changes. */
export function addPin(pins: Pin[], pin: Pin, max: number): Pin[] {
	if (pins.length >= max || pins.some((item) => item.type === pin.type && item.id === pin.id)) return pins;
	return [...pins, pin];
}

export const pinKey = (pin: Pin) => `${pin.type}:${pin.id}`;

/** How a pin is named: the title the editor chose or the server told, else a short, honest placeholder. */
export function pinName(pin: Pin, titles: Record<string, string>): string {
	return titles[pinKey(pin)] ?? titles[pin.id] ?? `${pin.type === "series" ? "Bộ" : "Bài"} chưa rõ tên (mã ${pin.id.slice(0, 8)})`;
}

/** The layout list shown for editing: every block exactly once, saved order first. */
export function layoutRows(raw: unknown): { id: SectionId; enabled: boolean }[] {
	const saved = Array.isArray(raw) ? raw.filter((row): row is { id: SectionId; enabled?: boolean } => !!row && typeof row === "object" && (SECTION_IDS as readonly unknown[]).includes((row as { id?: unknown }).id)) : [];
	const seen = new Set<string>();
	const rows = saved.filter((row) => (seen.has(row.id) ? false : (seen.add(row.id), true))).map((row) => ({ id: row.id, enabled: row.enabled !== false }));
	return [...rows, ...SECTION_IDS.filter((id) => !seen.has(id)).map((id) => ({ id, enabled: true }))];
}

/** The server's warnings for one block. */
export const warningsFor = (warnings: { block: string; message: string }[] | undefined, block: string) => (warnings ?? []).filter((item) => item.block === block).map((item) => item.message);

/** The address `<site>/tri-tue-phat-phap?xem-thu=<token>` from either answer shape of the preview call. */
export function previewUrl(answer: { url?: string; token?: string }): string | null {
	if (answer.url && /^(\/|https:\/\/)/.test(answer.url) && !answer.url.startsWith("//")) return answer.url;
	if (answer.token && /^[\w.-]+$/.test(answer.token)) return `/tri-tue-phat-phap?xem-thu=${answer.token}`;
	return null;
}
