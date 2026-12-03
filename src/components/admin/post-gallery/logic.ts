// Pure helpers of the post gallery panel. No server code is imported: the types mirror the frozen API contract.
export type GalleryEntry = { mediaId: string; title: string; caption: string };
export type GalleryItem = GalleryEntry & { url: string; thumbUrl: string; width: number | null; height: number | null; sizeBytes: number | null };
export type GalleryState = { postId: string; albumId: string | null; version: number; items: GalleryItem[]; canUpdate: boolean };

export const GALLERY_MAX = 300;
/** Pictures chosen at once, and how many go up in parallel. */
export const BATCH_MAX = 25;
export const PARALLEL = 3;

/** A copy with the item at `from` moved to `to` (clamped to the list); an index outside the list changes nothing. */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
	const copy = [...items];
	if (from < 0 || from >= copy.length) return copy;
	const target = Math.max(0, Math.min(copy.length - 1, to));
	const [moved] = copy.splice(from, 1);
	copy.splice(target, 0, moved);
	return copy;
}

export function removeItem<T>(items: readonly T[], index: number): T[] {
	return items.filter((_, i) => i !== index);
}

/** Appends uploaded items, skipping any whose mediaId is already in the list (or repeated in `uploaded`). */
export function mergeUploaded(items: readonly GalleryItem[], uploaded: readonly GalleryItem[]): GalleryItem[] {
	const seen = new Set(items.map((item) => item.mediaId));
	const out = [...items];
	for (const item of uploaded) {
		if (seen.has(item.mediaId)) continue;
		seen.add(item.mediaId);
		out.push(item);
	}
	return out;
}

export const capAt = <T>(items: readonly T[], max: number): T[] => items.slice(0, Math.max(0, max));

/** Percent saved by the optimisation, rounded; never negative. */
export function sizeSaving(before: number, after: number): number {
	if (!(before > 0) || after >= before) return 0;
	return Math.round(((before - after) / before) * 100);
}

export const toEntries = (items: readonly GalleryItem[]): GalleryEntry[] => items.map(({ mediaId, title, caption }) => ({ mediaId, title, caption }));

/** True when the list differs from the saved one in order, titles or captions. */
export function galleryDirty(current: readonly GalleryItem[], saved: readonly GalleryItem[]): boolean {
	if (current.length !== saved.length) return true;
	return current.some((item, i) => item.mediaId !== saved[i].mediaId || item.title !== saved[i].title || item.caption !== saved[i].caption);
}
