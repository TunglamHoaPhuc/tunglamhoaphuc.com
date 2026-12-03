// /anh-goc/audio/<year>/<month>/<file>: a sound of the Pháp Âm posts, read from R2 under "audio/…" (the admin puts it there, see
// src/admin/content/audioFiles.ts). Self-contained so that the V3 site can copy this file as it is. Only keys the admin could have
// made are answered, and the Content-Type comes from the extension the admin chose from the file's bytes; `Range` is supported (a
// browser seeks in a long sound with it and Safari will not play a sound without it).
const KEY = /^audio\/\d{4}\/\d{2}\/[a-z0-9]+(?:-[a-z0-9]+)*-[0-9a-f]{8}\.(mp3|m4a|aac|ogg|wav)$/;
const TYPES: Record<string, string> = { mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", ogg: "audio/ogg", wav: "audio/wav" };

/** The part of an R2 bucket binding this route uses. */
export type AudioReadBucket = {
	get(key: string, options?: { range?: { offset: number; length?: number } | { suffix: number } }): Promise<{ body: ReadableStream; size: number; httpEtag?: string; range?: { offset: number; length: number } } | null>;
	head(key: string): Promise<{ size: number; httpEtag?: string } | null>;
};

/** "bytes=a-b", "bytes=a-" or "bytes=-n" as an R2 range; null for anything else (the whole file is sent then). */
export function parseRange(header: string | null): { offset: number; length?: number } | { suffix: number } | null {
	const match = /^bytes=(\d*)-(\d*)$/.exec((header ?? "").trim());
	if (!match || (!match[1] && !match[2])) return null;
	if (!match[1]) return { suffix: Number(match[2]) };
	const offset = Number(match[1]);
	if (!match[2]) return { offset };
	const end = Number(match[2]);
	return end >= offset ? { offset, length: end - offset + 1 } : null;
}

export async function serveAudio(key: string[], bucket: AudioReadBucket | undefined, rangeHeader: string | null): Promise<Response> {
	const r2Key = `audio/${key.join("/")}`;
	const ext = KEY.exec(r2Key)?.[1];
	if (!ext || !bucket) return new Response("Not found", { status: 404 });
	const range = parseRange(rangeHeader);
	let object;
	try {
		object = await bucket.get(r2Key, range ? { range } : undefined);
	} catch {
		// a range past the end of the file
		return new Response(null, { status: 416 });
	}
	if (!object) return new Response("Not found", { status: 404 });
	const headers: Record<string, string> = {
		"Content-Type": TYPES[ext],
		"Accept-Ranges": "bytes",
		"Cache-Control": "public, max-age=31536000, immutable",
		"X-Content-Type-Options": "nosniff",
	};
	if (object.httpEtag) headers.ETag = object.httpEtag;
	if (range && object.range) {
		const { offset, length } = object.range;
		headers["Content-Range"] = `bytes ${offset}-${offset + length - 1}/${object.size}`;
		headers["Content-Length"] = String(length);
		return new Response(object.body, { status: 206, headers });
	}
	headers["Content-Length"] = String(object.size);
	return new Response(object.body, { status: 200, headers });
}
