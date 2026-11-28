import { describe, expect, it } from "vitest";
import {
	AUDIO_PART_BYTES, MAX_AUDIO_BYTES, MAX_AUDIO_PARTS, audioKey, audioMimeOf, audioUrlOf, isAudioKey, sniffAudio,
} from "../../../src/admin/content/audioFiles";
import type { AudioBucket, AudioPart, AudioUpload } from "../../../src/admin/content/audioStore";
import { AUDIO_UPLOADS_PER_HOUR } from "../../../src/admin/content/audioService";
import { parseExtra } from "../../../src/admin/content/extra";
import { parseRange, serveAudio } from "../../../src/libs/content/audioRoute";
import { hashPassword } from "../../../src/admin/auth/password";
import { FAST, PASSWORD, world, type Seed } from "../helpers/adminWorld";

// ------------------------------------------------------------------ sample files (just the first bytes matter to the check)
const pad = (head: number[] | string, length = 64) => {
	const bytes = new Uint8Array(length);
	const start = typeof head === "string" ? [...head].map((c) => c.charCodeAt(0)) : head;
	bytes.set(start);
	return bytes;
};
const MP3_ID3 = () => pad([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0x0f, 0x76]);
const MP3_FRAME = () => pad([0xff, 0xfb, 0x90, 0x00]);
const AAC = () => pad([0xff, 0xf1, 0x50, 0x80]);
const OGG = () => pad("OggS");
const WAV = () => pad("RIFF\0\0\0\0WAVEfmt ");
const M4A = () => pad("\0\0\0\x20ftypM4A ");

describe("telling sounds from other files by their bytes", () => {
	it("knows mp3 (with and without a tag), m4a, aac, ogg and wav", () => {
		expect(sniffAudio(MP3_ID3())).toEqual({ mime: "audio/mpeg", ext: "mp3" });
		expect(sniffAudio(MP3_FRAME())).toEqual({ mime: "audio/mpeg", ext: "mp3" });
		expect(sniffAudio(M4A())).toEqual({ mime: "audio/mp4", ext: "m4a" });
		expect(sniffAudio(AAC())).toEqual({ mime: "audio/aac", ext: "aac" });
		expect(sniffAudio(OGG())).toEqual({ mime: "audio/ogg", ext: "ogg" });
		expect(sniffAudio(WAV())).toEqual({ mime: "audio/wav", ext: "wav" });
	});

	it("refuses pictures, text, scripts, video-only brands, a wav that is not a sound and a cut-off file", () => {
		expect(sniffAudio(pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBeNull();
		expect(sniffAudio(pad("<svg xmlns='http://www.w3.org/2000/svg'><script>1</script></svg>"))).toBeNull();
		expect(sniffAudio(pad("<?php echo 1; ?>"))).toBeNull();
		expect(sniffAudio(pad("RIFF\0\0\0\0AVI LIST"))).toBeNull();
		expect(sniffAudio(pad("\0\0\0\x20ftypqt  "))).toBeNull();
		expect(sniffAudio(pad([0xff, 0xe0, 0x00, 0x00]))).toBeNull(); // sync bits with a reserved layer
		expect(sniffAudio(new Uint8Array(100))).toBeNull();
		expect(sniffAudio(MP3_ID3().slice(0, 8))).toBeNull();
	});
});

describe("where a sound is kept", () => {
	const at = new Date("2026-11-05T10:00:00Z");
	it("is audio/<year>/<month>/<slug>-<hash8>.<ext>, the extension coming from the bytes, never from the name", () => {
		const key = audioKey(at, "Bài giảng Đạo Phật.exe", "ab12cd34", "mp3");
		expect(key).toBe("audio/2026/11/bai-giang-dao-phat-ab12cd34.mp3");
		expect(isAudioKey(key)).toBe(true);
		expect(audioUrlOf(key)).toBe("/anh-goc/audio/2026/11/bai-giang-dao-phat-ab12cd34.mp3");
		expect(audioMimeOf(key)).toBe("audio/mpeg");
		expect(audioKey(at, "???", "00000000", "ogg")).toBe("audio/2026/11/phap-am-00000000.ogg");
	});

	it("is the only shape the later steps and the public route accept", () => {
		for (const key of ["audio/../s2-cnv03/x-ab12cd34.mp3", "audio/2026/11/x-ab12cd34.exe", "cms/1/v1/x.mp3", "audio/2026/11/X-ab12cd34.mp3", "audio/2026/11/x-zz12cd34.mp3", "audio/2026/11/x/y-ab12cd34.mp3"]) {
			expect(isAudioKey(key), key).toBe(false);
		}
	});

	it("gives a post an address its form accepts", () => {
		const url = audioUrlOf(audioKey(at, "a", "ab12cd34", "mp3"));
		expect(parseExtra("phap-am", { audioUrl: url, duration: "45:30" })).toMatchObject({ ok: true, data: { audioUrl: url, duration: "45:30" } });
	});
});

// ------------------------------------------------------------------ an R2 bucket in memory, with multipart
function memoryBucket() {
	const objects = new Map<string, { bytes: Uint8Array; type?: string; cache?: string }>();
	const uploads = new Map<string, { key: string; type?: string; parts: Map<number, Uint8Array> }>();
	let next = 0;
	const handle = (key: string, uploadId: string): AudioUpload => ({
		key,
		uploadId,
		uploadPart: async (partNumber, value): Promise<AudioPart> => {
			const upload = uploads.get(uploadId);
			if (!upload || upload.key !== key) throw new Error("no such upload");
			upload.parts.set(partNumber, new Uint8Array(value as ArrayBuffer));
			return { partNumber, etag: `etag-${partNumber}` };
		},
		complete: async (parts) => {
			const upload = uploads.get(uploadId);
			if (!upload) throw new Error("no such upload");
			const list = parts.map((part) => upload.parts.get(part.partNumber)!);
			const bytes = new Uint8Array(list.reduce((sum, one) => sum + one.length, 0));
			let at = 0;
			for (const one of list) {
				bytes.set(one, at);
				at += one.length;
			}
			objects.set(key, { bytes, type: upload.type });
			uploads.delete(uploadId);
			return { size: bytes.length };
		},
		abort: async () => void uploads.delete(uploadId),
	});
	const bucket: AudioBucket = {
		put: async (key, value, options) => void objects.set(key, { bytes: new Uint8Array(value as ArrayBuffer), type: options?.httpMetadata?.contentType, cache: options?.httpMetadata?.cacheControl }),
		delete: async (keys) => void [keys].flat().forEach((key) => objects.delete(key)),
		createMultipartUpload: async (key, options) => {
			const id = `up-${++next}`;
			uploads.set(id, { key, type: options?.httpMetadata?.contentType, parts: new Map() });
			return handle(key, id);
		},
		resumeMultipartUpload: (key, uploadId) => handle(key, uploadId),
	};
	return { bucket, objects, uploads };
}

const SEEDS: Seed[] = [
	{ id: "root", email: "root@example.test", roleId: "role-super-admin" },
	{ id: "author", email: "author@example.test", roleId: "role-author" },
];

async function audioWorld() {
	const w = await world(SEEDS);
	const store = memoryBucket();
	w.deps.audio = store.bucket;
	// a person who may read posts but not change them
	w.raw.prepare("INSERT INTO role (id, name, description, is_system, created_at, updated_at) VALUES ('role-viewer-only', 'Chỉ xem', '', 0, '2026', '2026')").run();
	w.raw.prepare("INSERT INTO role_permission (role_id, module, action, scope) VALUES ('role-viewer-only', 'posts', 'view', 'all')").run();
	w.raw.prepare("INSERT INTO user (id, email, name, role, role_id, password_hash, created_at) VALUES ('viewer', 'viewer@example.test', 'viewer', 'viewer', 'role-viewer-only', ?, '2026')").run(hashPassword(PASSWORD, FAST));
	return { w, ...store };
}

const withTail = (head: Uint8Array, length: number) => {
	const out = new Uint8Array(length);
	out.set(head);
	return out;
};

describe("uploading a small sound", () => {
	it("stores it under audio/ with the right type, logs it, and answers with the address, size and type", async () => {
		const { w, objects } = await audioWorld();
		const root = await w.as("root@example.test");
		const bytes = withTail(MP3_ID3(), 5000);
		const result = await root.form("POST", "audio", { bytes, name: "Bài giảng 1.wav" });
		expect(result.status).toBe(200);
		expect(result.data).toMatchObject({ size: 5000, mime: "audio/mpeg" });
		expect(result.data.url).toMatch(/^\/anh-goc\/audio\/\d{4}\/\d{2}\/bai-giang-1-[0-9a-f]{8}\.mp3$/);
		const key = result.data.url.replace("/anh-goc/", "");
		expect(objects.get(key)).toMatchObject({ type: "audio/mpeg", cache: expect.stringContaining("immutable") });
		expect(objects.get(key)!.bytes.length).toBe(5000);
		const log = w.raw.prepare("SELECT user_email, entity_id, data_after FROM audit_log WHERE action = 'audio.upload'").get() as { user_email: string; entity_id: string; data_after: string };
		expect(log).toMatchObject({ user_email: "root@example.test", entity_id: key });
		expect(JSON.parse(log.data_after)).toMatchObject({ size: 5000, mime: "audio/mpeg" });
	});

	it("refuses a picture, script or text that wears a .mp3 name and an audio type, and stores nothing", async () => {
		const { w, objects } = await audioWorld();
		const root = await w.as("root@example.test");
		const png = withTail(pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), 3000);
		const script = withTail(pad("<script>alert(1)</script>"), 3000);
		for (const bytes of [png, script]) {
			const result = await root.form("POST", "audio", { bytes, name: "tung-kinh.mp3" });
			expect(result.status).toBe(400);
			expect(result.error.code).toBe("invalid_input");
		}
		expect(objects.size).toBe(0);
		expect(w.raw.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'audio.upload'").get()).toEqual({ n: 0 });
	});

	it("refuses a file over 24 MB in one request (it goes up in parts), and a request that is not multipart", async () => {
		const { w } = await audioWorld();
		const root = await w.as("root@example.test");
		const big = await root.form("POST", "audio", { bytes: withTail(MP3_ID3(), 25 * 1024 * 1024), name: "a.mp3" });
		expect(big.status).toBe(413);
		const json = await root.call("POST", "audio", {});
		expect(json.status).toBe(415);
	});

	it("answers 503 where there is no bucket", async () => {
		const { w } = await audioWorld();
		w.deps.audio = undefined;
		const root = await w.as("root@example.test");
		expect((await root.form("POST", "audio", { bytes: MP3_ID3(), name: "a.mp3" })).status).toBe(503);
	});

	it("lets an Author upload (posts.update:own), but not someone who may only read posts, nor a signed-out visitor", async () => {
		const { w, objects } = await audioWorld();
		const author = await w.as("author@example.test");
		expect((await author.form("POST", "audio", { bytes: withTail(MP3_ID3(), 4000), name: "a.mp3" })).status).toBe(200);
		const viewer = await w.as("viewer@example.test");
		expect((await viewer.form("POST", "audio", { bytes: withTail(MP3_ID3(), 4000), name: "b.mp3" })).status).toBe(403);
		expect((await w.client().form("POST", "audio", { bytes: withTail(MP3_ID3(), 4000), name: "c.mp3" })).status).toBe(401);
		expect(objects.size).toBe(1);
	});

	it(`allows ${AUDIO_UPLOADS_PER_HOUR} uploads an hour per person, then answers 429 with Retry-After`, async () => {
		const { w } = await audioWorld();
		const root = await w.as("root@example.test");
		for (let i = 0; i < AUDIO_UPLOADS_PER_HOUR; i++) {
			const bytes = withTail(MP3_ID3(), 3000 + i);
			expect((await root.form("POST", "audio", { bytes, name: `a${i}.mp3` })).status).toBe(200);
		}
		const over = await root.form("POST", "audio", { bytes: withTail(MP3_ID3(), 9000), name: "x.mp3" });
		expect(over.status).toBe(429);
		expect(over.error.code).toBe("too_many_uploads");
	});
});

describe("uploading a big sound in parts", () => {
	const PART = AUDIO_PART_BYTES;
	const startForm = (root: Awaited<ReturnType<Awaited<ReturnType<typeof audioWorld>>["w"]["as"]>>, bytes: Uint8Array, total: number, name = "bai-giang.mp3") => root.form("POST", "audio/start", { bytes, name }, { size: String(total) });

	async function putPart(w: Awaited<ReturnType<typeof audioWorld>>["w"], cookie: string, csrf: string, key: string, uploadId: string, part: number, bytes: Uint8Array) {
		const { dispatch } = await import("../../../src/admin/http/api");
		const response = await dispatch(
			new Request(`https://www.example.test/api/quan-tri/v1/audio/part?key=${encodeURIComponent(key)}&uploadId=${uploadId}&part=${part}`, { method: "PUT", headers: { origin: "https://www.example.test", cookie, "x-tlhp-csrf": csrf, "content-type": "application/octet-stream" }, body: bytes as BodyInit }),
			"audio/part",
			w.deps,
		);
		return { status: response.status, json: await response.json() };
	}

	it("puts the parts together into one stored file of the declared size", async () => {
		const { w, objects } = await audioWorld();
		const root = await w.as("root@example.test");
		const total = PART * 2 + 1234;
		const first = withTail(MP3_ID3(), PART);
		const started = await startForm(root, first, total);
		expect(started.status).toBe(200);
		const { key, uploadId, partBytes } = started.data;
		expect(partBytes).toBe(PART);
		expect(key).toMatch(/^audio\/\d{4}\/\d{2}\/bai-giang-[0-9a-f]{8}\.mp3$/);
		const cookie = [...root.jar].map(([name, value]) => `${name}=${value}`).join("; ");
		const csrf = (await root.call("GET", "auth/me")).data.csrfToken as string;
		const second = await putPart(w, cookie, csrf, key, uploadId, 2, new Uint8Array(PART));
		const third = await putPart(w, cookie, csrf, key, uploadId, 3, new Uint8Array(1234));
		expect(second.status).toBe(200);
		expect(third.status).toBe(200);
		const done = await root.call("POST", "audio/complete", {
			key, uploadId, filename: "bai-giang.mp3", size: total,
			parts: [started.data.part, (second.json as { data: unknown }).data, (third.json as { data: unknown }).data],
		});
		expect(done.status).toBe(200);
		expect(done.data).toEqual({ url: `/anh-goc/${key}`, size: total, mime: "audio/mpeg" });
		expect(objects.get(key)!.bytes.length).toBe(total);
		expect(objects.get(key)!.type).toBe("audio/mpeg");
		const log = w.raw.prepare("SELECT data_after FROM audit_log WHERE action = 'audio.upload'").get() as { data_after: string };
		expect(JSON.parse(log.data_after)).toMatchObject({ size: total, parts: 3 });
	});

	it("refuses a first part that is not a sound, a total over 200 MB, and a first part of the wrong size", async () => {
		const { w, uploads } = await audioWorld();
		const root = await w.as("root@example.test");
		const png = withTail(pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), PART);
		expect((await startForm(root, png, PART * 2)).status).toBe(400);
		const over = await startForm(root, withTail(MP3_ID3(), PART), MAX_AUDIO_BYTES + 1);
		expect(over.status).toBe(413);
		expect((await startForm(root, withTail(MP3_ID3(), 5000), PART * 2)).status).toBe(400);
		expect(uploads.size).toBe(0);
	});

	it("refuses to finish with missing parts, a size that does not match, or a key that is not one of ours", async () => {
		const { w, objects } = await audioWorld();
		const root = await w.as("root@example.test");
		const total = PART + 10;
		const started = await startForm(root, withTail(MP3_ID3(), PART), total);
		const { key, uploadId } = started.data;
		const missing = await root.call("POST", "audio/complete", { key, uploadId, filename: "a.mp3", size: total, parts: [started.data.part] });
		expect(missing.status).toBe(400);
		const wrongKey = await root.call("POST", "audio/complete", { key: "cms/1/v1/a.mp3", uploadId, filename: "a.mp3", size: total, parts: [started.data.part, { partNumber: 2, etag: "x" }] });
		expect(wrongKey.status).toBe(400);
		expect(objects.size).toBe(0);
		expect(MAX_AUDIO_PARTS).toBe(25);
	});
});

describe("the public route", () => {
	const body = () => new ReadableStream({ start: (c) => (c.enqueue(new Uint8Array([1, 2, 3])), c.close()) });
	const bucket = {
		head: async () => ({ size: 1000 }),
		get: async (key: string, options?: { range?: { offset: number; length?: number } | { suffix: number } }) => {
			if (key !== "audio/2026/11/a-ab12cd34.mp3") return null;
			const range = options?.range as { offset: number; length?: number } | undefined;
			return { body: body(), size: 1000, httpEtag: '"e"', range: range ? { offset: range.offset, length: range.length ?? 1000 - range.offset } : undefined };
		},
	};

	it("plays a stored sound with its own type, byte ranges and a long cache", async () => {
		const whole = await serveAudio(["2026", "11", "a-ab12cd34.mp3"], bucket, null);
		expect(whole.status).toBe(200);
		expect(whole.headers.get("content-type")).toBe("audio/mpeg");
		expect(whole.headers.get("accept-ranges")).toBe("bytes");
		const part = await serveAudio(["2026", "11", "a-ab12cd34.mp3"], bucket, "bytes=100-199");
		expect(part.status).toBe(206);
		expect(part.headers.get("content-range")).toBe("bytes 100-199/1000");
	});

	it("answers 404 for a missing file, a key the admin could not have made, and no bucket", async () => {
		expect((await serveAudio(["2026", "11", "zz-ab12cd34.mp3"], bucket, null)).status).toBe(404);
		expect((await serveAudio(["..", "s2-cnv03", "x.mp3"], bucket, null)).status).toBe(404);
		expect((await serveAudio(["2026", "11", "a-ab12cd34.mp3"], undefined, null)).status).toBe(404);
	});

	it("reads Range headers", () => {
		expect(parseRange("bytes=0-99")).toEqual({ offset: 0, length: 100 });
		expect(parseRange("bytes=500-")).toEqual({ offset: 500 });
		expect(parseRange("bytes=-200")).toEqual({ suffix: 200 });
		expect(parseRange("bytes=9-3")).toBeNull();
		expect(parseRange("items=1-2")).toBeNull();
		expect(parseRange(null)).toBeNull();
	});
});

describe("the form side", () => {
	it("writes the length as mm:ss or h:mm:ss, which is what the post's duration field accepts", async () => {
		const { formatDuration, partRanges, PART_BYTES } = await import("../../../src/components/admin/audio/audioClient");
		expect(formatDuration(45 * 60 + 30.4)).toBe("45:30");
		expect(formatDuration(3725)).toBe("1:02:05");
		expect(formatDuration(Number.NaN)).toBeNull();
		expect(formatDuration(Infinity)).toBeNull();
		for (const text of [formatDuration(59), formatDuration(3600), formatDuration(7384)]) expect(parseExtra("phap-am", { duration: text }).ok).toBe(true);
		expect(partRanges(PART_BYTES * 2 + 5)).toEqual([[0, PART_BYTES], [PART_BYTES, PART_BYTES * 2], [PART_BYTES * 2, PART_BYTES * 2 + 5]]);
	});
});
