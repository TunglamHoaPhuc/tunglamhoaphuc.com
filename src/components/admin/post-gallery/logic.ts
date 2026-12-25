// Pure helpers of the post gallery panel. No server code is imported: the types mirror the frozen API contract.
export type GalleryEntry = { mediaId: string; title: string; caption: string };
export type GalleryItem = GalleryEntry & { url: string; thumbUrl: string; width: number | null; height: number | null; sizeBytes: number | null };
export type GalleryState = { postId: string; albumId: string | null; version: number; items: GalleryItem[]; canUpdate: boolean };

export const GALLERY_MAX = 300;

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

/** Adds pictures picked from the library after the ones there: a repeated picture is left out, then what goes past `max`; both are counted. */
export function addPicked(items: readonly GalleryItem[], picked: readonly GalleryItem[], max = GALLERY_MAX): { items: GalleryItem[]; added: number; duplicates: number; dropped: number } {
	const merged = mergeUploaded(items, picked);
	const fresh = merged.length - items.length;
	const kept = capAt(merged, Math.max(max, items.length));
	const added = kept.length - items.length;
	return { items: kept, added, duplicates: picked.length - fresh, dropped: fresh - added };
}

/** What the person is told after picking: how many went in, and how many did not and why. */
export function pickedMessage({ added, duplicates, dropped }: { added: number; duplicates: number; dropped: number }, max = GALLERY_MAX): string {
	return [
		added ? `Đã thêm ${added} ảnh vào danh sách.` : "Không thêm ảnh nào.",
		duplicates ? `${duplicates} ảnh đã có trong bài nên được bỏ qua.` : "",
		dropped ? `${dropped} ảnh bị bỏ vì thư viện chứa tối đa ${max} ảnh.` : "",
	]
		.filter(Boolean)
		.join(" ");
}

/** What leaving the page of a post would lose, said before it is left. The library keeps every picture that arrived. */
export function leaveText({ words, gallery, uploading }: { words: boolean; gallery: boolean; uploading: boolean }): string {
	const lost = [words ? "những gì bạn vừa nhập" : "", gallery ? "phần vừa đổi trong thư viện ảnh của bài" : ""].filter(Boolean).join(" và ");
	return [
		lost ? `Nếu tiếp tục, ${lost} sẽ mất.` : "",
		uploading ? `${lost ? "Ảnh" : "Nếu tiếp tục, ảnh"} chưa tải xong sẽ không được tải.` : "",
		gallery ? "Ảnh đã tải lên vẫn nằm trong kho Media." : "",
	]
		.filter(Boolean)
		.join(" ");
}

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
