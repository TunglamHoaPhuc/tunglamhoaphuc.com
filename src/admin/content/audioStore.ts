// The part of the R2 bucket binding (MEDIA) the sound upload uses. Sounds sit under "audio/" in the same bucket as the pictures.
export type AudioPart = { partNumber: number; etag: string };
export type AudioUpload = {
	key: string;
	uploadId: string;
	uploadPart(partNumber: number, value: ArrayBuffer | Uint8Array): Promise<AudioPart>;
	complete(parts: AudioPart[]): Promise<{ size: number }>;
	abort(): Promise<void>;
};
export type AudioBucket = {
	put(key: string, value: ArrayBuffer | Uint8Array, options?: { httpMetadata?: { contentType?: string; cacheControl?: string } }): Promise<unknown>;
	delete(keys: string | string[]): Promise<void>;
	head?(key: string): Promise<{ size: number } | null>;
	createMultipartUpload(key: string, options?: { httpMetadata?: { contentType?: string; cacheControl?: string } }): Promise<AudioUpload>;
	resumeMultipartUpload(key: string, uploadId: string): AudioUpload;
};
