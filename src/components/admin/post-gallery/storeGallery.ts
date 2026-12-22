// Writing the gallery of a post that was just made on the "Thêm bài" screen. The post exists by then, so the one thing that matters is
// to know for sure whether the pictures were stored: an answer that got lost must not turn into a second write, nor into a false conflict.
import { ApiClientError } from "../api";
import { toEntries, type GalleryEntry, type GalleryItem, type GalleryState } from "./logic";

type Call = (method: "GET" | "PUT", path: string, body?: unknown) => Promise<GalleryState>;

export type StoreResult =
	/** The pictures are in the post; `version` is the version the post has after that write. */
	| { state: "saved"; version: number }
	/** Certainly not stored; the post is as it was. */
	| { state: "failed"; error: unknown }
	/** Somebody else saved the post in between. */
	| { state: "conflict"; error: unknown }
	/** No answer, and the check got none either. */
	| { state: "unknown"; error: unknown };

/** True when the server may have done the work although no proper answer came back. */
export const answerLost = (error: unknown): boolean => !(error instanceof ApiClientError) || error.status === 0 || error.status >= 500;

/** The stored list is the one that was sent (the server trims titles and captions). */
export function sameEntries(stored: readonly GalleryEntry[], sent: readonly GalleryEntry[]): boolean {
	return stored.length === sent.length && stored.every((item, i) => item.mediaId === sent[i].mediaId && item.title === sent[i].title.trim() && item.caption === sent[i].caption.trim());
}

export async function storeGallery(call: Call, postId: string, version: number, items: readonly GalleryItem[]): Promise<StoreResult> {
	const path = `posts/${encodeURIComponent(postId)}/gallery`;
	const entries = toEntries(items);
	try {
		return { state: "saved", version: (await call("PUT", path, { version, items: entries })).version };
	} catch (error) {
		const conflict = error instanceof ApiClientError && error.status === 409;
		if (!conflict && !answerLost(error)) return { state: "failed", error };
		try {
			const now = await call("GET", path);
			// One write moves the version by one. A higher number means another save came after ours: keeping ours lets the next save of the text say so.
			if (sameEntries(now.items, entries)) return { state: "saved", version: Math.min(now.version, version + 1) };
			return { state: now.version === version ? "failed" : "conflict", error };
		} catch {
			return { state: "unknown", error };
		}
	}
}
