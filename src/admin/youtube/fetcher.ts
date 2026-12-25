// The only requests the sync makes: YouTube's public feeds and the pictures of its videos. Two hosts, https, no redirect followed, a time
// limit and a size limit on each, and an answer in words an editor understands when one fails.
import { MAX_IMAGE_BYTES, sniffImage } from "../media/files";
import { parseFeed, VIDEO_ID, type Feed } from "./feed";

export const FEED_HOST = "www.youtube.com";
export const COVER_HOST = "i.ytimg.com";
const TIMEOUT_MS = 12_000;
const MAX_FEED_BYTES = 3_000_000;
const MAX_COVER_BYTES = Math.min(5_000_000, MAX_IMAGE_BYTES);
const RETRY_WAIT_MS = 600;

/** What went wrong, said for the screen. `retry`: YouTube itself faltered, asking again may do. */
export class YoutubeError extends Error {
	constructor(
		message: string,
		readonly retry = false,
	) {
		super(message);
	}
}

async function readLimited(response: Response, max: number): Promise<Uint8Array> {
	const tooLarge = () => new YoutubeError("YouTube trả về dữ liệu lớn bất thường nên hệ thống không đọc.");
	if (Number(response.headers.get("content-length")) > max) throw tooLarge();
	if (!response.body) return new Uint8Array();
	const reader = response.body.getReader();
	const chunks: Uint8Array[] = [];
	let size = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.length;
		if (size > max) {
			await reader.cancel().catch(() => undefined);
			throw tooLarge();
		}
		chunks.push(value);
	}
	const out = new Uint8Array(size);
	let at = 0;
	for (const chunk of chunks) {
		out.set(chunk, at);
		at += chunk.length;
	}
	return out;
}

async function get(address: string, host: string, max: number): Promise<{ status: number; bytes: Uint8Array }> {
	const url = new URL(address);
	if (url.protocol !== "https:" || url.host !== host) throw new YoutubeError("Địa chỉ không thuộc YouTube nên hệ thống không tải.");
	try {
		// The time limit covers the reading of the body too.
		const response = await fetch(url.href, { redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS), headers: { "Accept-Language": "vi" } });
		if (response.status !== 200) {
			await response.body?.cancel().catch(() => undefined);
			return { status: response.status, bytes: new Uint8Array() };
		}
		return { status: 200, bytes: await readLimited(response, max) };
	} catch (error) {
		if (error instanceof YoutubeError) throw error;
		const name = error instanceof Error ? error.name : "";
		if (name === "TimeoutError" || name === "AbortError") throw new YoutubeError("YouTube trả lời quá chậm. Hãy thử lại sau ít phút.", true);
		throw new YoutubeError("Không kết nối được YouTube. Hãy kiểm tra mạng rồi thử lại.", true);
	}
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export type FeedKind = "channel" | "playlist";

async function feedOnce(kind: FeedKind, id: string): Promise<Feed> {
	const { status, bytes } = await get(`https://${FEED_HOST}/feeds/videos.xml?${kind}_id=${encodeURIComponent(id)}`, FEED_HOST, MAX_FEED_BYTES);
	const what = kind === "channel" ? "kênh" : "playlist";
	// YouTube now and then answers 404 for a channel that exists, so a 404 is asked again too.
	if (status === 404) throw new YoutubeError(`YouTube không tìm thấy ${what} có mã ${id}. Hãy kiểm tra lại mã ${what} trong phần cấu hình.`, true);
	if (status !== 200) throw new YoutubeError(`YouTube đang không trả dữ liệu ${what} (mã lỗi ${status}). Hãy thử lại sau ít phút.`, status >= 500 || status === 429);
	const feed = parseFeed(new TextDecoder().decode(bytes));
	if (!feed) throw new YoutubeError(`Dữ liệu ${what} YouTube gửi về bị hỏng, chưa đọc được. Hãy thử lại sau.`, true);
	return feed;
}

/** The newest 15 videos of a channel, or the first 15 of a playlist. Asked three times at most. */
export async function fetchFeed(kind: FeedKind, id: string): Promise<Feed> {
	for (let attempt = 1; ; attempt++) {
		try {
			return await feedOnce(kind, id);
		} catch (error) {
			if (!(error instanceof YoutubeError) || !error.retry || attempt >= 3) throw error;
			await wait(RETRY_WAIT_MS * attempt);
		}
	}
}

/** From the best: 1280 px wide (WebP is about half the bytes of the JPEG), then what every video has. */
const COVERS = ["vi_webp/ID/maxresdefault.webp", "vi/ID/maxresdefault.jpg", "vi/ID/hqdefault.jpg"];

/** The picture of a video. YouTube answers 404 for the sizes a video does not have. */
export async function fetchCover(videoId: string): Promise<{ bytes: Uint8Array; ext: string }> {
	if (!VIDEO_ID.test(videoId)) throw new YoutubeError("Mã video không hợp lệ.");
	let failure = new YoutubeError("YouTube không có ảnh bìa cho video này.");
	for (const path of COVERS) {
		try {
			const { status, bytes } = await get(`https://${COVER_HOST}/${path.replace("ID", videoId)}`, COVER_HOST, MAX_COVER_BYTES);
			if (status !== 200) continue;
			const kind = sniffImage(bytes);
			// 120 x 90 is the grey stand-in.
			if (kind && kind.width >= 320) return { bytes, ext: kind.ext };
			failure = new YoutubeError("Tệp ảnh bìa YouTube gửi về không đọc được.");
		} catch (error) {
			failure = error instanceof YoutubeError ? error : new YoutubeError("Không tải được ảnh bìa.");
		}
	}
	throw failure;
}
