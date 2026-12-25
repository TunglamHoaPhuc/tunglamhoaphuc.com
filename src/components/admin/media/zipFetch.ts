// Fetches the ★ pictures one after another for a ZIP (RV-22.6). No React and no document here, so it is tested on its own.
import { crc32, type ZipEntry } from "./zip";

/**
 * The limits of one ZIP, which lives in the memory of the browser tab until it is saved.
 * 300 MB: a phone or an old laptop gives a tab about 1 GB before it closes it, and the pictures and the finished file are both held.
 * 200 pictures: the originals of this library are 0.2 to 1.5 MB (uploads are at most 2560 px), so 200 of them stay under 300 MB; one
 * after another they take a minute or two on an ordinary line.
 */
export const MAX_ZIP_PICTURES = 200;
export const MAX_ZIP_BYTES = 300 * 1024 * 1024;

export type ZipItem = { id: string; url: string; name: string };
export type Fetched = {
	done: Map<string, ZipEntry>;
	failed: { item: ZipItem; reason: string }[];
	/** Not fetched because the ZIP reached MAX_ZIP_BYTES. */
	left: ZipItem[];
};

/** `done` holds what an earlier try already fetched: those are not asked for again. Rejects with an AbortError when `signal` stops it. */
export async function fetchPictures(
	items: readonly ZipItem[],
	{ signal, onProgress, done = new Map(), get = (url, init) => fetch(url, init), maxBytes = MAX_ZIP_BYTES }: { signal: AbortSignal; onProgress: (finished: number, bytes: number) => void; done?: Map<string, ZipEntry>; get?: (url: string, init: RequestInit) => Promise<Response>; maxBytes?: number },
): Promise<Fetched> {
	const result: Fetched = { done: new Map(done), failed: [], left: [] };
	let bytes = [...done.values()].reduce((sum, entry) => sum + entry.data.size, 0);
	for (const [index, item] of items.entries()) {
		signal.throwIfAborted();
		if (result.done.has(item.id)) continue;
		if (bytes >= maxBytes) {
			result.left.push(item);
			continue;
		}
		try {
			const response = await get(item.url, { signal, credentials: "same-origin" });
			if (!response.ok) throw new Error(response.status === 404 ? "không còn tệp" : `máy chủ trả lỗi ${response.status}`);
			if (!(response.headers.get("content-type") ?? "").startsWith("image/")) throw new Error("tệp nhận được không phải ảnh");
			const data = new Uint8Array(await response.arrayBuffer());
			if (!data.length) throw new Error("tệp rỗng");
			if (bytes + data.length > maxBytes) {
				bytes = maxBytes; // full: nothing after this one is fetched
				result.left.push(item);
				continue;
			}
			bytes += data.length;
			// A Blob, not the bytes: the browser may keep it on disk.
			result.done.set(item.id, { name: item.name, data: new Blob([data]), crc: crc32(data) });
		} catch (error) {
			signal.throwIfAborted();
			// fetch says "Failed to fetch" for a lost line and for an address on another site alike
			result.failed.push({ item, reason: error instanceof TypeError ? "không tải được (mất mạng hoặc ảnh nằm ở trang khác)" : error instanceof Error ? error.message : "không rõ lỗi" });
		}
		onProgress(index + 1, bytes);
	}
	return result;
}
