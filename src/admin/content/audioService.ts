// Sound upload for the Pháp Âm posts. No table: the file goes straight to R2 under audio/<year>/<month>/ and the post keeps its address in
// extra.audioUrl. A file up to SINGLE_AUDIO_BYTES goes in one multipart request; a bigger one goes up in parts of AUDIO_PART_BYTES through
// R2's multipart upload (start -> part ... -> complete), so no request is bigger than one part and the Worker never holds more than one
// part in memory (the Worker's own limits: 128 MB of memory, 100 MB of request body on the Free and Pro zone plans).
import { auditStatement } from "../audit/log";
import type { AuthContext, Authed } from "../auth/service";
import { reserve } from "../auth/throttle";
import { ApiError } from "../http/errors";
import {
	AUDIO_PART_BYTES, MAX_AUDIO_BYTES, MAX_AUDIO_PARTS, SINGLE_AUDIO_BYTES, audioKey, audioMimeOf, audioUrlOf, isAudioKey, sniffAudio,
} from "./audioFiles";
import type { AudioBucket, AudioPart } from "./audioStore";

export type AudioResult = { url: string; size: number; mime: string };

/** Uploads started per person per hour (a single file, or the first part of a big one). */
export const AUDIO_UPLOADS_PER_HOUR = 30;
const CACHE = "public, max-age=31536000, immutable";

const hex = (buffer: ArrayBuffer) => [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, "0")).join("");

async function allow(ctx: AuthContext, by: Authed) {
	const turn = await reserve(ctx.db, `audio:${by.user.id}`, ctx.now(), AUDIO_UPLOADS_PER_HOUR, 3_600_000);
	if (!turn.ok) throw new ApiError(429, "too_many_uploads", "Bạn tải âm thanh quá nhiều lần. Hãy thử lại sau.", undefined, turn.retryAfter);
}

const tooBig = () => new ApiError(413, "too_large", "Tệp âm thanh lớn hơn 200 MB. Hãy nén lại rồi tải lên.");
const notAudio = () => new ApiError(400, "invalid_input", "Tệp này không phải âm thanh mp3, m4a, aac, ogg hoặc wav.", { file: "Chỉ nhận tệp mp3, m4a, aac, ogg hoặc wav." });

function audit(ctx: AuthContext, by: Authed, key: string, after: Record<string, unknown>) {
	return auditStatement(ctx.db, { action: "audio.upload", entityType: "audio", entityId: key, after, userId: by.user.id, userEmail: by.user.email, ip: ctx.ip, userAgent: ctx.userAgent }, ctx.now());
}

/** One request, one file (up to SINGLE_AUDIO_BYTES). */
export async function uploadAudio(ctx: AuthContext, by: Authed, bucket: AudioBucket, input: { bytes: Uint8Array; filename: string }): Promise<AudioResult> {
	if (input.bytes.length > MAX_AUDIO_BYTES) throw tooBig();
	if (input.bytes.length > SINGLE_AUDIO_BYTES) throw new ApiError(413, "too_large", "Tệp lớn hơn 24 MB phải tải theo từng phần.");
	const kind = sniffAudio(input.bytes);
	if (!kind) throw notAudio();
	await allow(ctx, by);
	const hash8 = hex(await crypto.subtle.digest("SHA-256", input.bytes as BufferSource)).slice(0, 8);
	const key = audioKey(ctx.now(), input.filename, hash8, kind.ext);
	await bucket.put(key, input.bytes, { httpMetadata: { contentType: kind.mime, cacheControl: CACHE } });
	try {
		await ctx.db.batch([audit(ctx, by, key, { filename: input.filename.slice(0, 120), size: input.bytes.length, mime: kind.mime, parts: 1 })]);
	} catch (error) {
		await bucket.delete(key).catch(() => undefined);
		throw error;
	}
	return { url: audioUrlOf(key), size: input.bytes.length, mime: kind.mime };
}

/** The first part of a big file: reads the kind from it, opens the R2 upload and puts part 1. */
export async function startAudioUpload(
	ctx: AuthContext,
	by: Authed,
	bucket: AudioBucket,
	input: { bytes: Uint8Array; filename: string; totalSize: number },
): Promise<{ key: string; uploadId: string; partBytes: number; part: AudioPart }> {
	if (!Number.isInteger(input.totalSize) || input.totalSize < 1) throw new ApiError(400, "invalid_input", "Thiếu dung lượng tệp.", { size: "Thiếu dung lượng tệp." });
	if (input.totalSize > MAX_AUDIO_BYTES) throw tooBig();
	if (input.bytes.length !== Math.min(input.totalSize, AUDIO_PART_BYTES)) throw new ApiError(400, "invalid_input", "Phần đầu của tệp có kích thước không đúng.");
	const kind = sniffAudio(input.bytes);
	if (!kind) throw notAudio();
	await allow(ctx, by);
	const random = [...crypto.getRandomValues(new Uint8Array(4))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
	const key = audioKey(ctx.now(), input.filename, random, kind.ext);
	const upload = await bucket.createMultipartUpload(key, { httpMetadata: { contentType: kind.mime, cacheControl: CACHE } });
	try {
		return { key, uploadId: upload.uploadId, partBytes: AUDIO_PART_BYTES, part: await upload.uploadPart(1, input.bytes) };
	} catch (error) {
		await upload.abort().catch(() => undefined);
		throw error;
	}
}

/** Part `partNumber` (2 and up) of an upload that was started. */
export async function putAudioPart(bucket: AudioBucket, input: { key: string; uploadId: string; partNumber: number; bytes: Uint8Array }): Promise<AudioPart> {
	if (!isAudioKey(input.key) || !input.uploadId) throw new ApiError(400, "invalid_input", "Mã tải lên không hợp lệ.");
	if (!Number.isInteger(input.partNumber) || input.partNumber < 2 || input.partNumber > MAX_AUDIO_PARTS) throw new ApiError(400, "invalid_input", "Số thứ tự phần không hợp lệ.");
	if (input.bytes.length < 1 || input.bytes.length > AUDIO_PART_BYTES) throw new ApiError(400, "invalid_input", "Phần tải lên rỗng hoặc lớn hơn 8 MB.");
	try {
		return await bucket.resumeMultipartUpload(input.key, input.uploadId).uploadPart(input.partNumber, input.bytes);
	} catch {
		throw new ApiError(400, "upload_gone", "Lượt tải lên này không còn nữa. Hãy chọn tệp và tải lại từ đầu.");
	}
}

/** Joins the parts into the file, checks its size, and records it. */
export async function completeAudioUpload(
	ctx: AuthContext,
	by: Authed,
	bucket: AudioBucket,
	input: { key: string; uploadId: string; parts: AudioPart[]; filename: string; totalSize: number },
): Promise<AudioResult> {
	const mime = audioMimeOf(input.key);
	if (!isAudioKey(input.key) || !mime || !input.uploadId) throw new ApiError(400, "invalid_input", "Mã tải lên không hợp lệ.");
	const need = Math.ceil(input.totalSize / AUDIO_PART_BYTES);
	const numbers = input.parts.map((part) => part.partNumber);
	if (need < 1 || need > MAX_AUDIO_PARTS || numbers.length !== need || numbers.some((n, i) => n !== i + 1)) throw new ApiError(400, "invalid_input", "Danh sách các phần không đủ hoặc sai thứ tự.");
	const upload = bucket.resumeMultipartUpload(input.key, input.uploadId);
	let stored: { size: number };
	try {
		stored = await upload.complete(input.parts);
	} catch {
		await upload.abort().catch(() => undefined);
		throw new ApiError(400, "upload_gone", "Không ghép được các phần của tệp. Hãy tải lại từ đầu.");
	}
	if (stored.size !== input.totalSize || stored.size > MAX_AUDIO_BYTES) {
		await bucket.delete(input.key).catch(() => undefined);
		throw new ApiError(400, "invalid_input", "Dung lượng tệp sau khi ghép không khớp. Hãy tải lại.");
	}
	try {
		await ctx.db.batch([audit(ctx, by, input.key, { filename: input.filename.slice(0, 120), size: stored.size, mime, parts: need })]);
	} catch (error) {
		await bucket.delete(input.key).catch(() => undefined);
		throw error;
	}
	return { url: audioUrlOf(input.key), size: stored.size, mime };
}
