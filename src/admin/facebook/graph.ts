// The only requests the Fanpage sync makes: the posts of the Page from Meta's Graph API, and their photos from Facebook's picture servers.
//
// Graph API v27.0 (out since 04/11/2026), read on 26/12/2026:
//   versions     https://developers.facebook.com/docs/graph-api/changelog
//   posts        https://developers.facebook.com/docs/graph-api/reference/page/published_posts/ (at most 100 a request, about 600 a year)
//   fields       https://developers.facebook.com/docs/graph-api/reference/post/ (message, created_time, permalink_url)
//   photos       https://developers.facebook.com/docs/graph-api/reference/story-attachment/ (media_type, media, subattachments)
//   errors       https://developers.facebook.com/docs/graph-api/guides/error-handling/ (190 token; 10 and 200-299 permission)
//   the header   https://developers.facebook.com/documentation/business-messaging/messenger-platform/marketing-messages-on-messenger/grow-marketing-messages-audience
//                ("Authorization: Bearer" with a Page token)
// The token goes in the Authorization header, never in an address: addresses end up in logs. Facebook's own words are not passed on (they may
// hold the token); the screen gets ours, with the code.
import { MAX_IMAGE_BYTES, sniffImage } from "../media/files";
import { parsePosts, type PostsPage } from "./posts";

export const GRAPH_HOST = "graph.facebook.com";
export const GRAPH_VERSION = "v27.0";
const FIELDS = "id,message,created_time,permalink_url,attachments{media_type,type,media,subattachments.limit(50){media_type,type,media}}";
/** Small pages: with the photos of every post in the answer, Facebook refuses large ones. */
const PAGE_SIZE = 25;
const TIMEOUT_MS = 15_000;
const MAX_ANSWER_BYTES = 5_000_000;
const MAX_PICTURE_BYTES = Math.min(10_000_000, MAX_IMAGE_BYTES);
const RETRY_WAIT_MS = 600;

/** token, permission: somebody has to act, the run stops. busy: too many calls, the run stops. retry: Facebook faltered. */
export type FailureKind = "token" | "permission" | "busy" | "retry" | "other";

/** What went wrong, said for the screen. */
export class FacebookError extends Error {
	constructor(
		message: string,
		readonly kind: FailureKind = "other",
	) {
		super(message);
	}
}

/** The text without the token, whatever wrote it: as it is, as an address carries it, or any other that looks like one. */
export function maskToken(text: string, token = ""): string {
	let out = text;
	for (const form of token ? [token, encodeURIComponent(token)] : []) out = out.split(form).join("[đã che]");
	return out.replace(/(access_token["']?\s*[=:]\s*["']?)[^&\s"']+/gi, "$1[đã che]").replace(/\bEAA[A-Za-z0-9]{16,}/g, "[đã che]");
}

async function readLimited(response: Response, max: number): Promise<Uint8Array> {
	const tooLarge = () => new FacebookError("Facebook gửi về dữ liệu quá lớn nên hệ thống không đọc.");
	if (Number(response.headers.get("content-length")) > max) {
		await response.body?.cancel().catch(() => undefined);
		throw tooLarge();
	}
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

/** No redirect is followed: neither the token nor the fetch may be led to another server. */
async function get(url: URL, max: number, headers: Record<string, string> = {}): Promise<{ status: number; bytes: Uint8Array }> {
	try {
		// The time limit covers the reading of the body too.
		const response = await fetch(url.href, { redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS), headers });
		return { status: response.status, bytes: await readLimited(response, max) };
	} catch (error) {
		if (error instanceof FacebookError) throw error;
		const name = error instanceof Error ? error.name : "";
		if (name === "TimeoutError" || name === "AbortError") throw new FacebookError("Facebook trả lời quá chậm. Hãy thử lại sau ít phút.", "retry");
		throw new FacebookError("Không kết nối được Facebook. Hãy kiểm tra mạng rồi thử lại.", "retry");
	}
}

/** What an error answer means. Only its numbers are read. */
export function failureOf(status: number, answer: unknown): FacebookError {
	const error = (answer as { error?: { code?: unknown; error_subcode?: unknown } } | null)?.error;
	const code = Number(error?.code) || 0;
	const subcode = Number(error?.error_subcode) || 0;
	const said = `mã lỗi ${code || status}${subcode ? `/${subcode}` : ""}`;
	if (code === 190 || code === 102 || (!code && status === 401)) return new FacebookError(`Mã truy cập Trang đã hết hạn hoặc bị thu hồi (${said}). Hãy lấy mã mới rồi dán vào phần Cấu hình.`, "token");
	if (code === 10 || (code >= 200 && code <= 299)) return new FacebookError(`Mã truy cập không còn quyền đọc bài của Trang (${said}). Hãy cấp lại quyền cho ứng dụng rồi lấy mã mới.`, "permission");
	if (code === 100 && subcode === 33) return new FacebookError(`Facebook không tìm thấy Trang, hoặc mã truy cập không có quyền với Trang này (${said}). Hãy kiểm tra mã Trang và mã truy cập.`, "permission");
	if ([4, 17, 32, 341, 368, 613, 80001].includes(code) || status === 429) return new FacebookError(`Facebook đang tạm giới hạn số lần đọc (${said}). Hãy đợi khoảng một giờ rồi thử lại.`, "busy");
	if (code === 1 || code === 2 || status >= 500) return new FacebookError(`Facebook đang gặp trục trặc (${said}). Hãy thử lại sau ít phút.`, "retry");
	return new FacebookError(`Facebook không nhận yêu cầu đọc bài (${said}). Hãy báo người vận hành kèm mã lỗi này.`);
}

async function postsOnce(pageId: string, token: string, after: string | null): Promise<PostsPage> {
	const url = new URL(`https://${GRAPH_HOST}/${GRAPH_VERSION}/${encodeURIComponent(pageId)}/published_posts`);
	url.searchParams.set("fields", FIELDS);
	url.searchParams.set("limit", String(PAGE_SIZE));
	if (after) url.searchParams.set("after", after);
	const { status, bytes } = await get(url, MAX_ANSWER_BYTES, { Authorization: `Bearer ${token}` });
	let answer: unknown = null;
	try {
		answer = JSON.parse(new TextDecoder().decode(bytes));
	} catch {
		// said below
	}
	if (status !== 200 || (answer as { error?: unknown } | null)?.error) throw failureOf(status, answer);
	const page = parsePosts(answer);
	if (!page) throw new FacebookError("Dữ liệu Facebook gửi về bị hỏng, chưa đọc được. Hãy thử lại sau.", "retry");
	return page;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Asked three times at most, and only when Facebook itself faltered. */
async function patiently<T>(ask: () => Promise<T>): Promise<T> {
	for (let attempt = 1; ; attempt++) {
		try {
			return await ask();
		} catch (error) {
			if (!(error instanceof FacebookError) || error.kind !== "retry" || attempt >= 3) throw error;
			await wait(RETRY_WAIT_MS * attempt);
		}
	}
}

/** One page of the Page's published posts, the newest first. */
export const fetchPosts = (pageId: string, token: string, after: string | null): Promise<PostsPage> => patiently(() => postsOnce(pageId, token, after));

/** Facebook's picture servers only (scontent-….fbcdn.net), over https, no port and no name in front. */
export function pictureUrl(address: string): URL | null {
	try {
		const url = new URL(address);
		return url.protocol === "https:" && url.hostname.endsWith(".fbcdn.net") && !url.port && !url.username && !url.password ? url : null;
	} catch {
		return null;
	}
}

/** The bytes of a photo, checked by what they are and not by what they are called. The token is not sent. */
export async function fetchPicture(address: string): Promise<{ bytes: Uint8Array; ext: string }> {
	const url = pictureUrl(address);
	if (!url) throw new FacebookError("Địa chỉ ảnh không thuộc máy chủ ảnh của Facebook nên hệ thống không tải.");
	const { status, bytes } = await patiently(() => get(url, MAX_PICTURE_BYTES));
	if (status !== 200) throw new FacebookError(`Facebook không trả ảnh (mã lỗi ${status}).`);
	const kind = sniffImage(bytes);
	if (!kind) throw new FacebookError("Tệp ảnh Facebook gửi về không đọc được.");
	return { bytes, ext: kind.ext };
}
