// The browser side of the sound upload (no React here, so the tests can call it): the length as "mm:ss", the parts a file is cut into,
// and the three kinds of request (one file, the start of a big one, a part), each with a progress callback.
import { ApiClientError, api } from "../api";

const BASE = "/api/quan-tri/v1";
/** Same numbers as src/admin/content/audioFiles.ts; the server has the last word. */
export const SINGLE_BYTES = 24 * 1024 * 1024;
export const PART_BYTES = 8 * 1024 * 1024;
export const MAX_BYTES = 200 * 1024 * 1024;
export const ACCEPT = ".mp3,.m4a,.aac,.ogg,.wav,audio/mpeg,audio/mp4,audio/aac,audio/ogg,audio/wav";

/** Seconds as the form wants them: mm:ss under an hour, h:mm:ss from an hour; null when the browser could not tell the length. */
export function formatDuration(seconds: number): string | null {
	if (!Number.isFinite(seconds) || seconds < 1) return null;
	const total = Math.round(seconds);
	const h = Math.floor(total / 3600);
	const m = Math.floor((total % 3600) / 60);
	const s = total % 60;
	const two = (n: number) => String(n).padStart(2, "0");
	return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${two(m)}:${two(s)}`;
}

/** The [start, end) byte ranges a file of `size` bytes is cut into (every part but the last is PART_BYTES). */
export function partRanges(size: number): [number, number][] {
	const out: [number, number][] = [];
	for (let at = 0; at < size; at += PART_BYTES) out.push([at, Math.min(size, at + PART_BYTES)]);
	return out;
}

export type AudioPart = { partNumber: number; etag: string };
export type Uploaded = { url: string; size: number; mime: string };

let csrf = "";
async function loadCsrf() {
	csrf = (await api<{ csrfToken: string }>("GET", "auth/me")).csrfToken;
}

type Envelope = { data?: unknown; error?: { code: string; message: string; fields?: Record<string, string> } };

/** One request with upload progress (fetch cannot report it). `onSent` gets the bytes of this request sent so far. */
function xhr(method: string, path: string, body: XMLHttpRequestBodyInit | null, headers: Record<string, string>, onSent: (bytes: number) => void): Promise<{ status: number; json: Envelope | null }> {
	return new Promise((resolve, reject) => {
		const request = new XMLHttpRequest();
		request.open(method, `${BASE}/${path}`);
		request.withCredentials = true;
		request.setRequestHeader("X-TLHP-CSRF", csrf);
		for (const [name, value] of Object.entries(headers)) request.setRequestHeader(name, value);
		request.upload.onprogress = (event) => event.lengthComputable && onSent(event.loaded);
		request.onerror = () => reject(new ApiClientError(0, "network", "Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại."));
		request.onload = () => {
			let json: Envelope | null;
			try {
				json = request.responseText ? (JSON.parse(request.responseText) as Envelope) : null;
			} catch {
				json = null;
			}
			resolve({ status: request.status, json });
		};
		request.send(body);
	});
}

async function send<T>(method: string, path: string, make: () => XMLHttpRequestBodyInit | null, headers: Record<string, string>, onSent: (bytes: number) => void): Promise<T> {
	if (!csrf) await loadCsrf();
	let result = await xhr(method, path, make(), headers, onSent);
	if (result.status === 401 || (result.status === 403 && result.json?.error?.code === "bad_csrf")) {
		await loadCsrf();
		result = await xhr(method, path, make(), headers, onSent);
	}
	if (result.status >= 400 || result.json?.error) {
		const error = result.json?.error;
		throw new ApiClientError(result.status, error?.code ?? "server_error", error?.message ?? "Có lỗi ở máy chủ. Hãy thử lại sau.", error?.fields);
	}
	return result.json?.data as T;
}

/** Uploads `file` (one request up to SINGLE_BYTES, in parts above) and reports 0..1 as it goes. */
export async function uploadAudioFile(file: File, onProgress: (fraction: number) => void): Promise<Uploaded> {
	if (file.size <= SINGLE_BYTES) {
		return send<Uploaded>(
			"POST",
			"audio",
			() => {
				const form = new FormData();
				form.append("file", file, file.name);
				return form;
			},
			{},
			(sent) => onProgress(Math.min(1, sent / file.size)),
		);
	}
	const ranges = partRanges(file.size);
	let done = 0;
	const report = (inPart: number) => onProgress(Math.min(1, (done + inPart) / file.size));
	const first = await send<{ key: string; uploadId: string; part: AudioPart }>(
		"POST",
		"audio/start",
		() => {
			const form = new FormData();
			form.append("size", String(file.size));
			form.append("file", file.slice(ranges[0][0], ranges[0][1]), file.name);
			return form;
		},
		{},
		report,
	);
	done = ranges[0][1];
	const parts: AudioPart[] = [first.part];
	for (let index = 1; index < ranges.length; index++) {
		const [from, to] = ranges[index];
		const query = `key=${encodeURIComponent(first.key)}&uploadId=${encodeURIComponent(first.uploadId)}&part=${index + 1}`;
		parts.push(await send<AudioPart>("PUT", `audio/part?${query}`, () => file.slice(from, to), { "Content-Type": "application/octet-stream" }, report));
		done = to;
	}
	return api<Uploaded>("POST", "audio/complete", { key: first.key, uploadId: first.uploadId, filename: file.name, size: file.size, parts });
}

/** The length of a sound, read by the browser from the file itself; null when it cannot be read. */
export function readDuration(url: string): Promise<number | null> {
	return new Promise((resolve) => {
		const audio = new Audio();
		const finish = (value: number | null) => {
			audio.removeAttribute("src");
			resolve(value);
		};
		audio.preload = "metadata";
		audio.onloadedmetadata = () => finish(Number.isFinite(audio.duration) ? audio.duration : null);
		audio.onerror = () => finish(null);
		audio.src = url;
	});
}
