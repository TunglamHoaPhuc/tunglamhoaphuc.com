// /audio: sound files for the Pháp Âm posts (see audioService.ts). The gate is posts.update, so an Author (posts.update:own) may upload.
import { z } from "zod";
import { registerRoutes, type Call } from "../http/api";
import { ApiError } from "../http/errors";
import { AUDIO_PART_BYTES, SINGLE_AUDIO_BYTES } from "./audioFiles";
import { completeAudioUpload, putAudioPart, startAudioUpload, uploadAudio } from "./audioService";

const NEEDS = { module: "posts", action: "update" } as const;

function bucket(call: Call) {
	if (!call.deps.audio) throw new ApiError(503, "no_storage", "Kho âm thanh chưa được cấu hình trên máy chủ này.");
	return call.deps.audio;
}

/** The one file of a multipart request (read only when its declared size fits `max`), and its text fields. */
async function readFile(call: Call, max: number, message: string): Promise<{ bytes: Uint8Array; filename: string; form: FormData }> {
	if (!/^multipart\/form-data\b/i.test(call.request.headers.get("content-type") ?? "")) throw new ApiError(415, "multipart_required", "Cần gửi tệp dạng multipart/form-data.");
	const length = Number(call.request.headers.get("content-length"));
	if (Number.isFinite(length) && length > max + 64_000) throw new ApiError(413, "too_large", message);
	let form: FormData;
	try {
		form = await call.request.formData();
	} catch {
		throw new ApiError(400, "bad_upload", "Không đọc được tệp tải lên.");
	}
	const file = form.get("file");
	if (!(file instanceof File)) throw new ApiError(400, "invalid_input", "Chưa chọn tệp âm thanh.", { file: "Chưa chọn tệp âm thanh." });
	if (file.size > max) throw new ApiError(413, "too_large", message);
	return { bytes: new Uint8Array(await file.arrayBuffer()), filename: file.name, form };
}

const field = (form: FormData, name: string) => {
	const value = form.get(name);
	return typeof value === "string" ? value : "";
};

registerRoutes(
	{
		method: "POST",
		path: "audio",
		needs: NEEDS,
		own: true,
		handler: async (call) => {
			const { bytes, filename } = await readFile(call, SINGLE_AUDIO_BYTES, "Tệp lớn hơn 24 MB phải tải theo từng phần.");
			return uploadAudio(call.ctx, call.authed!, bucket(call), { bytes, filename });
		},
	},
	{
		// A big file: its first part comes here as multipart (with the file's name and total size); the rest go to audio/part.
		method: "POST",
		path: "audio/start",
		needs: NEEDS,
		own: true,
		handler: async (call) => {
			const { bytes, filename, form } = await readFile(call, AUDIO_PART_BYTES, "Phần tải lên lớn hơn 8 MB.");
			return startAudioUpload(call.ctx, call.authed!, bucket(call), { bytes, filename, totalSize: Number(field(form, "size")) });
		},
	},
	{
		method: "PUT",
		path: "audio/part",
		needs: NEEDS,
		own: true,
		handler: async (call) => {
			const length = Number(call.request.headers.get("content-length"));
			if (Number.isFinite(length) && length > AUDIO_PART_BYTES) throw new ApiError(413, "too_large", "Phần tải lên lớn hơn 8 MB.");
			const bytes = new Uint8Array(await call.request.arrayBuffer());
			return putAudioPart(bucket(call), { key: call.query.get("key") ?? "", uploadId: call.query.get("uploadId") ?? "", partNumber: Number(call.query.get("part")), bytes });
		},
	},
	{
		method: "POST",
		path: "audio/complete",
		needs: NEEDS,
		own: true,
		handler: async (call) => {
			const input = await call.body(
				z.object({
					key: z.string().max(300),
					uploadId: z.string().max(500),
					filename: z.string().max(300).default(""),
					size: z.number().int().positive(),
					parts: z.array(z.object({ partNumber: z.number().int(), etag: z.string().max(200) })).max(40),
				}),
			);
			return completeAudioUpload(call.ctx, call.authed!, bucket(call), { key: input.key, uploadId: input.uploadId, parts: input.parts, filename: input.filename, totalSize: input.size });
		},
	},
);
