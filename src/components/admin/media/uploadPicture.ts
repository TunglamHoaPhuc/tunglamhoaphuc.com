// What the upload queue does with one picture, the same in the library, in the gallery of a post and in the album of a holding.
import { api, ApiClientError } from "../api";
import { appendVariants, postForm, prepareImage, type MediaItem } from "./imageTools";
import { smallPictureNote } from "./smallPicture";
import type { Prepared } from "./uploadQueue";

/** Where the pictures of one upload are filed, and the month they are of ("2026-08", as the library keeps it). */
export type UploadTarget = { folderId: string | null; photoMonth: string };

/** Shrinks the picture, makes its smaller copies and puts both in the request, with the fields that file it. */
export async function preparePicture(file: File, target: UploadTarget): Promise<Prepared> {
	const picture = await prepareImage(file);
	const form = new FormData();
	form.append("file", picture.blob, picture.name);
	await appendVariants(form, file, { width: picture.width, height: picture.height, bytes: picture.blob.size });
	if (target.folderId) form.append("folderId", target.folderId);
	if (target.photoMonth) form.append("photoMonth", target.photoMonth);
	let bytes = 0;
	for (const value of form.values()) if (value instanceof Blob) bytes += value.size;
	return { form, bytes, size: picture.blob.size, note: smallPictureNote({ name: file.name, width: picture.width, height: picture.height }) };
}

export const sendPicture = (form: FormData): Promise<MediaItem> => postForm<MediaItem>("POST", "media", form);

/** The id of the library's own copy, when the picture was refused because it is there already. */
export const duplicateOf = (error: unknown): string => (error instanceof ApiClientError && error.code === "duplicate" ? (error.fields?.id ?? "") : "");

/** Sends the picture; when the library has it already, that copy is the answer. */
export async function sendOrFind(form: FormData): Promise<{ media: MediaItem; found: boolean }> {
	try {
		return { media: await sendPicture(form), found: false };
	} catch (error) {
		const id = duplicateOf(error);
		if (!id) throw error;
		try {
			return { media: await api<MediaItem>("GET", `media/${encodeURIComponent(id)}`), found: true };
		} catch {
			throw error; // the first answer says more than "not found"
		}
	}
}
