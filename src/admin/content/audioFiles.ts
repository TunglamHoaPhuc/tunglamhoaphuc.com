// Sound files for the Pháp Âm posts: what a file really is (read from its first bytes, never from its name or the type the
// browser claims), where it is kept in R2 and the address the site plays it from. Only mp3, m4a, aac, ogg and wav are accepted.
import { slugify } from "../slug";

export type SniffedAudio = { mime: "audio/mpeg" | "audio/mp4" | "audio/aac" | "audio/ogg" | "audio/wav"; ext: "mp3" | "m4a" | "aac" | "ogg" | "wav" };

/** The most one file may weigh. It goes up in parts (see audioService.ts), so the Worker's request-body limit does not apply to it. */
export const MAX_AUDIO_BYTES = 200 * 1024 * 1024;
/** A file up to this size goes up in one multipart request (read into memory: the Worker has 128 MB, so this stays small). */
export const SINGLE_AUDIO_BYTES = 24 * 1024 * 1024;
/** The size of each part of a bigger file: every part but the last must be exactly this size (R2 needs equal parts of 5 MiB or more). */
export const AUDIO_PART_BYTES = 8 * 1024 * 1024;
export const MAX_AUDIO_PARTS = Math.ceil(MAX_AUDIO_BYTES / AUDIO_PART_BYTES);

/** The R2 prefix that holds the sounds (the site's picture library lives under "s2-cnv03/"; the two never meet). */
export const AUDIO_PREFIX = "audio/";
/** The public address of a stored sound is /anh-goc/<r2 key>; "audio" plays the part of the bucket name. */
export const AUDIO_URL_PREFIX = "/anh-goc/";

const ascii = (b: Uint8Array, at: number, length: number) => String.fromCharCode(...b.slice(at, at + length));

const MP4_BRANDS = new Set(["M4A ", "M4B ", "mp42", "isom", "iso2", "mp41", "dash"]);

/** The kind of a sound from its first bytes, or null when it is none of the five (or too short to tell). */
export function sniffAudio(bytes: Uint8Array): SniffedAudio | null {
	if (bytes.length < 16) return null;
	if (ascii(bytes, 0, 4) === "OggS") return { mime: "audio/ogg", ext: "ogg" };
	if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WAVE" && ascii(bytes, 12, 4) === "fmt ") return { mime: "audio/wav", ext: "wav" };
	if (ascii(bytes, 4, 4) === "ftyp" && MP4_BRANDS.has(ascii(bytes, 8, 4))) return { mime: "audio/mp4", ext: "m4a" };
	// mp3 with an ID3 tag in front: the tag's version byte is 2..4 and its size bytes are 7-bit
	if (ascii(bytes, 0, 3) === "ID3" && bytes[3] >= 2 && bytes[3] <= 4 && bytes[4] !== 0xff && bytes.slice(6, 10).every((byte) => byte < 0x80)) return { mime: "audio/mpeg", ext: "mp3" };
	if (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) {
		const layer = (bytes[1] >> 1) & 3;
		// 00 in the layer bits is the signature of AAC in an ADTS frame, 01 is mp3; the other layers (and version 01) are not valid mp3 audio
		if (layer === 0 && (bytes[1] & 0xf0) === 0xf0 && ((bytes[2] >> 2) & 0xf) < 13) return { mime: "audio/aac", ext: "aac" };
		const version = (bytes[1] >> 3) & 3;
		if (layer === 1 && version !== 1 && (bytes[2] >> 4) !== 0xf && ((bytes[2] >> 2) & 3) !== 3) return { mime: "audio/mpeg", ext: "mp3" };
	}
	return null;
}

const KEY = /^audio\/(\d{4})\/(\d{2})\/[a-z0-9]+(?:-[a-z0-9]+)*-[0-9a-f]{8}\.(mp3|m4a|aac|ogg|wav)$/;

/** audio/<year>/<month>/<slug>-<hash8>.<ext>; `name` is the file's own name (its extension is ignored: the kind comes from the bytes). */
export function audioKey(now: Date, name: string, hash8: string, ext: SniffedAudio["ext"]): string {
	const base = slugify(name.replace(/\.[A-Za-z0-9]{1,5}$/, ""), 60) || "phap-am";
	return `${AUDIO_PREFIX}${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}/${base}-${hash8}.${ext}`;
}

/** Whether `key` is a key this module could have made (the only keys the part and finish steps accept). */
export const isAudioKey = (key: string) => KEY.test(key);
export const audioUrlOf = (key: string) => `${AUDIO_URL_PREFIX}${key}`;
export const audioMimeOf = (key: string): SniffedAudio["mime"] | null => {
	const ext = KEY.exec(key)?.[3];
	return ext === "mp3" ? "audio/mpeg" : ext === "m4a" ? "audio/mp4" : ext === "aac" ? "audio/aac" : ext === "ogg" ? "audio/ogg" : ext === "wav" ? "audio/wav" : null;
};
