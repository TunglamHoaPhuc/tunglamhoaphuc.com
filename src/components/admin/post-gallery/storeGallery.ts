// Writing the gallery of a post that was just made on the "Thêm bài" screen. The post exists by then, so the one thing that matters is
// to know for sure whether the pictures were stored: an answer that got lost must not turn into a second write, nor into a false conflict.
import { ApiClientError } from "../api";
import { toEntries, type GalleryEntry, type GalleryItem, type GalleryState } from "./logic";

type Call = (method: "GET" | "PUT", path: string, body?: unknown) => Promise<GalleryState>;

/** What this screen knows of the post on the server: its version, the pictures it holds, and the lists that were sent without learning whether they arrived. */
export type KnownGallery = { version: number; items: readonly GalleryItem[]; unsure: readonly (readonly GalleryItem[])[] };

export type StoreResult =
	/** The pictures are in the post; `version` is the version the post has after that write. */
	| { state: "saved"; version: number }
	/** `failed`: certainly not stored. `conflict`: somebody else saved the post in between. `unknown`: no answer, and the check got none either. The rest is what is known now. */
	| { state: "failed" | "conflict" | "unknown"; error: unknown; version: number; stored: readonly GalleryItem[]; unsure: readonly (readonly GalleryItem[])[] };

/** True when the server may have done the work although no proper answer came back. */
export const answerLost = (error: unknown): boolean => !(error instanceof ApiClientError) || error.status === 0 || error.status >= 500;

/** The stored list is the one that was sent (the server trims titles and captions). */
export function sameEntries(stored: readonly GalleryEntry[], sent: readonly GalleryEntry[]): boolean {
	return stored.length === sent.length && stored.every((item, i) => item.mediaId === sent[i].mediaId && item.title === sent[i].title.trim() && item.caption === sent[i].caption.trim());
}

export async function storeGallery(call: Call, postId: string, known: KnownGallery, items: readonly GalleryItem[]): Promise<StoreResult> {
	const path = `posts/${encodeURIComponent(postId)}/gallery`;
	const { version, items: stored, unsure } = known;
	const not = (state: "failed" | "conflict" | "unknown", error: unknown, left = unsure): StoreResult => ({ state, error, version, stored, unsure: left });
	try {
		return { state: "saved", version: (await call("PUT", path, { version, items: toEntries(items) })).version };
	} catch (error) {
		const conflict = error instanceof ApiClientError && error.status === 409;
		if (!conflict && !answerLost(error)) return not("failed", error);
		let now: GalleryState;
		try {
			now = await call("GET", path);
		} catch {
			return not("unknown", error, conflict ? unsure : [...unsure, items]);
		}
		if (now.version === version) return not("failed", error, []);
		// The version moved. A list of ours that is there now is our own write; one that was there before proves nothing.
		const ours = (list: readonly GalleryItem[]) => sameEntries(now.items, toEntries(list)) && !sameEntries(now.items, toEntries(stored));
		// One write moves the version by one. A higher number means another save came after ours: keeping ours lets the next save of the text say so.
		if (ours(items)) return { state: "saved", version: version + 1 };
		// An earlier try did arrive, and the list was changed after it: go on from there. Only when nobody else saved since.
		const arrived = now.version === version + 1 ? unsure.find(ours) : undefined;
		return arrived ? storeGallery(call, postId, { version: now.version, items: arrived, unsure: [] }, items) : not("conflict", error);
	}
}
