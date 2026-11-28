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

/** The rows of a list answer, which the server always sends as `{ <name>: [...] }` (series, items). */
export function rowsOf<T>(data: unknown, name: string): T[] {
	const list = data && typeof data === "object" ? (data as Record<string, unknown>)[name] : null;
	return Array.isArray(list) ? (list as T[]) : [];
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

/** The address the server gives for the preview (`path`): an absolute https address of the public site (not a path of the admin, not http). */
export function previewUrl(answer: { path?: string }): string | null {
	if (!answer.path) return null;
	try {
		const url = new URL(answer.path);
		return url.protocol === "https:" && !url.username && !url.password && url.hostname.includes(".") ? url.href : null;
	} catch {
		return null;
	}
}

/** The four groups of the Trang Trí Tuệ Phật Pháp screen: which blocks each holds (the order the screen shows them). */
export const BLOCK_GROUPS: { id: string; label: string; blocks: string[] }[] = [
	{ id: "dau-trang", label: "Đầu trang & bố cục", blocks: ["header", "layout"] },
	{ id: "noi-bat", label: "Nổi bật & ghim", blocks: ["featured"] },
	{ id: "bon-loai", label: "Bốn loại nội dung", blocks: ["book", "article", "audio", "video"] },
	{ id: "phong-doc", label: "Phòng đọc & lời mời", blocks: ["reading", "invite"] },
];

/** What a group (or one block) shows in its title: how many blocks have a draft, how many warnings, and whether all are published. */
export function groupStatus(
	blocks: { block: string; hasDraft: boolean; live: unknown }[],
	warnings: { block: string; message: string }[] | undefined,
	names: string[],
): { drafts: number; warnings: number; published: number; total: number } {
	const mine = blocks.filter((item) => names.includes(item.block));
	return {
		drafts: mine.filter((item) => item.hasDraft).length,
		warnings: (warnings ?? []).filter((item) => names.includes(item.block)).length,
		published: mine.filter((item) => !!item.live).length,
		total: mine.length,
	};
}
