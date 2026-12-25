// A YouTube of the tests' own: feeds and covers answered from memory, every address asked for written down.
import { vi } from "vitest";

export type FakeVideo = { id: string; title: string; description?: string; published?: string; short?: boolean };

const escape = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const entry = (video: FakeVideo) => ` <entry>
  <id>yt:video:${video.id}</id>
  <yt:videoId>${video.id}</yt:videoId>
  <yt:channelId>UCaaaaaaaaaaaaaaaaaaaaaa</yt:channelId>
  <title>${escape(video.title)}</title>
  <link rel="alternate" href="https://www.youtube.com/${video.short ? `shorts/${video.id}` : `watch?v=${video.id}`}"/>
  <author><name>Kênh</name></author>
  <published>${video.published ?? "2026-12-20T18:30:00+00:00"}</published>
  <media:group>
   <media:title>${escape(video.title)}</media:title>
   <media:thumbnail url="https://i2.ytimg.com/vi/${video.id}/hqdefault.jpg" width="480" height="360"/>
   <media:description>${escape(video.description ?? "")}</media:description>
  </media:group>
 </entry>`;

export const feed = (title: string, videos: FakeVideo[]) => `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom">
 <link rel="self" href="http://www.youtube.com/feeds/videos.xml"/>
 <title>${escape(title)}</title>
${videos.map(entry).join("\n")}
</feed>`;

/** The head of a PNG of that size, made different by `mark` so two covers are two files. */
export function png(width: number, height: number, mark = 0): Uint8Array {
	const bytes = new Uint8Array(64);
	bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
	const view = new DataView(bytes.buffer);
	view.setUint32(16, width);
	view.setUint32(20, height);
	view.setUint32(40, mark);
	return bytes;
}

const hash = (text: string) => [...text].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7);

export function fakeYoutube(start: { videos?: FakeVideo[]; playlists?: Record<string, { title: string; videos: FakeVideo[] }> } = {}) {
	const asked: string[] = [];
	const state = {
		videos: start.videos ?? [],
		playlists: start.playlists ?? {},
		/** Runs before every answer: throw here for a dead network, return a Response to answer instead. */
		before: null as null | ((url: URL) => Response | void | Promise<Response | void>),
		asked,
	};
	vi.stubGlobal("fetch", async (input: string | URL | Request) => {
		const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
		asked.push(url.href);
		const early = await state.before?.(url);
		if (early) return early;
		if (url.host === "www.youtube.com" && url.pathname === "/feeds/videos.xml") {
			const playlist = url.searchParams.get("playlist_id");
			if (!playlist) return new Response(feed("Kênh thử", state.videos));
			const found = state.playlists[playlist];
			return found ? new Response(feed(found.title, found.videos)) : new Response("", { status: 404 });
		}
		if (url.host === "i.ytimg.com") return url.pathname.endsWith("/hqdefault.jpg") ? new Response(png(480, 360, hash(url.pathname)) as BodyInit) : new Response("", { status: 404 });
		throw new Error(`the test met an address it does not know: ${url.href}`);
	});
	return state;
}
