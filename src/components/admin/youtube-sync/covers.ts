// The server has no picture tools, so the smaller copies of a cover are made here, by the same helpers as an upload, and put back with the
// file through the library's own "thay ảnh". A cover that failed stays on the list and is offered again.
import type { MediaItem } from "../media/imageTools";
import { appendVariants, blobSize, postForm, prepareImage } from "../media/imageTools";

export type Cover = { mediaId: string; url: string };

async function resize(cover: Cover): Promise<void> {
	const response = await fetch(cover.url, { credentials: "same-origin" });
	if (!response.ok) throw new Error(`cover ${response.status}`);
	const blob = await response.blob();
	const file = new File([blob], cover.url.split("/").pop() || "anh-bia.jpg", { type: blob.type });
	const prepared = await prepareImage(file);
	const size = prepared.width ? { width: prepared.width, height: prepared.height, bytes: prepared.blob.size } : await blobSize(file);
	const form = new FormData();
	form.append("file", prepared.blob, prepared.name);
	await appendVariants(form, file, size);
	await postForm<MediaItem>("PUT", `media/${encodeURIComponent(cover.mediaId)}/file`, form);
}

/** One after the other (each holds a decoded picture); answers how many could not be done. */
export async function resizeCovers(covers: Cover[], onDone: (done: number) => void): Promise<number> {
	let failed = 0;
	for (const [index, cover] of covers.entries()) {
		try {
			await resize(cover);
		} catch {
			failed++;
		}
		onDone(index + 1);
	}
	return failed;
}
