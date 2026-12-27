// A Facebook of the tests' own: the Page's posts and their photos answered from memory, every request written down.
import { vi } from "vitest";
import { png } from "./youtubeFeed";

export type FakePost = { id: string; message?: string; created?: string; photos?: number };
export const TOKEN = "EAAFakePageTokenForTests1234567890";
export const PAGE = "100000000000001";

const photo = (id: string, n: number) => `https://scontent-han2-1.xx.fbcdn.net/v/t39/${id}_${n}.jpg?oh=signed`;
const image = (src: string) => ({ media_type: "photo", type: "photo", media: { image: { src, width: 1200, height: 800 } } });

export function graphPost(post: FakePost) {
	const photos = Array.from({ length: post.photos ?? 0 }, (_, n) => image(photo(post.id, n)));
	return {
		id: `${PAGE}_${post.id}`,
		...(post.message === undefined ? {} : { message: post.message }),
		created_time: post.created ?? "2026-12-20T18:30:00+0000",
		permalink_url: `https://www.facebook.com/${PAGE}/posts/${post.id}`,
		...(photos.length === 1 ? { attachments: { data: photos } } : photos.length ? { attachments: { data: [{ media_type: "album", type: "album", media: photos[0].media, subattachments: { data: photos } }] } } : {}),
	};
}

const hash = (text: string) => [...text].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7);
export const graphError = (code: number, subcode?: number, status = 400) => Response.json({ error: { message: `Error for access_token=${TOKEN}`, type: "OAuthException", code, error_subcode: subcode, fbtrace_id: "x" } }, { status });

export function fakeFacebook(posts: FakePost[] = [], pageSize = 25) {
	const state = {
		posts,
		pageSize,
		asked: [] as { url: string; authorization: string | null }[],
		/** Runs before every answer: throw here for a dead network, return a Response to answer instead. */
		before: null as null | ((url: URL) => Response | void | Promise<Response | void>),
	};
	vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
		const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
		state.asked.push({ url: url.href, authorization: new Headers(init?.headers).get("authorization") });
		const early = await state.before?.(url);
		if (early) return early;
		if (url.host === "graph.facebook.com" && url.pathname.endsWith("/published_posts")) {
			const start = Number(url.searchParams.get("after") ?? 0);
			const end = start + state.pageSize;
			const more = end < state.posts.length;
			return Response.json({
				data: state.posts.slice(start, end).map(graphPost),
				// As the real one: the address of the next page carries the token.
				paging: { cursors: { before: String(start), after: String(end) }, ...(more ? { next: `https://graph.facebook.com/next?access_token=${TOKEN}` } : {}) },
			});
		}
		if (url.host.endsWith(".fbcdn.net")) return new Response(png(1200, 800, hash(url.pathname)) as BodyInit);
		throw new Error(`the test met an address it does not know: ${url.href}`);
	});
	return state;
}
