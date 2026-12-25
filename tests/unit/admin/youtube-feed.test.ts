import { afterEach, describe, expect, it, vi } from "vitest";
import { draftBody, draftSummary, draftTitle, hashtagsOf, parseFeed, partOf } from "../../../src/admin/youtube/feed";
import { fetchCover, fetchFeed } from "../../../src/admin/youtube/fetcher";
import { suggestSeries, suggestTopics } from "../../../src/admin/youtube/suggest";
import { channelIdOf, playlistIdOf } from "../../../src/admin/youtube/config";
import { entry, fakeYoutube, feed, png } from "../helpers/youtubeFeed";

const A = "aaaaaaaaaa1";
const B = "bbbbbbbbbb2";
afterEach(() => vi.unstubAllGlobals());

describe("parseFeed", () => {
	it("reads the videos, says which are Shorts, and decodes the text once", () => {
		const read = parseFeed(feed("Chùa & Kênh", [{ id: A, title: "Kinh Pháp Cú & lời dạy", description: "Dòng 1\nDòng 2 &lt;b&gt;" }, { id: B, title: "Ngắn", short: true }]))!;
		expect(read.title).toBe("Chùa & Kênh");
		expect(read.broken).toBe(0);
		expect(read.videos).toEqual([
			{ id: A, title: "Kinh Pháp Cú & lời dạy", description: "Dòng 1\nDòng 2 &lt;b&gt;", publishedAt: "2026-12-20T18:30:00.000Z", isShort: false },
			{ id: B, title: "Ngắn", description: "", publishedAt: "2026-12-20T18:30:00.000Z", isShort: true },
		]);
	});

	it("drops what is broken and keeps the rest: no id, a wrong id, no title, an entry cut in the middle, a video named twice", () => {
		const good = entry({ id: A, title: "Tốt" });
		const xml = `<feed><title>K</title>${entry({ id: "ngắn", title: "x" })}${good}${good}${entry({ id: B, title: "" })}${entry({ id: B, title: "Bị cắt" }).slice(0, 180)}`;
		const read = parseFeed(xml)!;
		expect(read.videos.map((video) => video.id)).toEqual([A]);
		expect(read.broken).toBe(3);
	});

	it("is null for what is no feed", () => {
		for (const text of ["", "<html><body>Before you continue</body></html>", "<feed", "<feed><title>K"]) expect(parseFeed(text), text).toBeNull();
		expect(parseFeed(feed("Kênh rỗng", []))!.videos).toEqual([]);
	});

	it("takes out invisible and direction-turning marks, and bears bad entities", () => {
		const read = parseFeed(`<feed>${entry({ id: A, title: "TITLE" }).replace(/TITLE/g, "Lời&#8238; dạy&#0;&#xD800;&#x200B; &bogus; <![CDATA[x]]>")}</feed>`)!;
		for (const mark of ["\u0000", "\u200b", "\u202e"]) expect(read.videos[0].title).not.toContain(mark);
		expect(read.videos[0].title).toContain("Lời dạy");
	});
});

describe("the words of a draft", () => {
	it("takes hashtags off the end of the title only, and never leaves it empty", () => {
		expect(draftTitle("Kinh Pháp Cú (Phần 04) #phatphap #kinhphapcu")).toBe("Kinh Pháp Cú (Phần 04)");
		expect(draftTitle("Bài #1 về chánh niệm")).toBe("Bài #1 về chánh niệm");
		expect(draftTitle("#phatphap")).toBe("phatphap");
	});

	it("makes escaped paragraphs, without the lines of hashtags", () => {
		expect(draftBody('Mở đầu <script>alert(1)</script>\nDòng hai\n\n#a1 #b2\n\n<img src=x onerror="x">')).toBe('<p>Mở đầu &lt;script&gt;alert(1)&lt;/script&gt;<br>Dòng hai</p>\n<p>&lt;img src=x onerror=&quot;x&quot;&gt;</p>');
		expect(draftBody("")).toBe("");
	});

	it("cuts the summary at a word", () => {
		const text = "chánh niệm ".repeat(60);
		const cut = draftSummary(text);
		expect(cut.length).toBeLessThanOrEqual(301);
		expect(cut.endsWith("niệm…") || cut.endsWith("chánh…")).toBe(true);
	});

	it("reads the hashtags once each, not an address's anchor, and not #shorts", () => {
		expect(hashtagsOf("#PhậtPháp #Shorts", "#phatphap https://x.vn/a#muc #kinh_dược_sư")).toEqual(["PhậtPháp", "kinh_dược_sư"]);
	});

	it("reads the part number", () => {
		expect(partOf("Kinh Dược Sư (Phần 04)")).toBe(4);
		expect(partOf("Tập 12: Bố thí")).toBe(12);
		expect(partOf("Một phần đời")).toBe(0);
		expect(partOf("Năm 2026")).toBe(0);
	});
});

describe("suggestions", () => {
	const series = [
		{ id: "s1", title: "Giảng Giải Kinh Dược Sư: Đức Tin – Đại Đức Thích Mẫu", last: 3 },
		{ id: "s2", title: "Kinh Pháp Cú", last: 0 },
	];
	it("finds a series by playlist, by hashtag and by title, with the part", () => {
		expect(suggestSeries({ title: "Buổi giảng", hashtags: [], playlists: [{ title: "Kinh Pháp Cú" }] }, series)).toEqual([{ id: "s2", title: "Kinh Pháp Cú", reason: "Playlist “Kinh Pháp Cú”", part: 1 }]);
		expect(suggestSeries({ title: "Bài giảng (Phần 7)", hashtags: ["KinhDuocSu"], playlists: [] }, series)).toMatchObject([{ id: "s1", reason: "Hashtag #KinhDuocSu", part: 7 }]);
		expect(suggestSeries({ title: "Kinh Pháp Cú: phẩm Song Yếu", hashtags: [], playlists: [] }, series)).toMatchObject([{ id: "s2" }]);
	});
	it("does not match on a short hashtag, the temple's name or nothing at all", () => {
		expect(suggestSeries({ title: "Lễ", hashtags: ["kinh", "tunglamhoaphuc"], playlists: [{ title: "" }] }, [...series, { id: "s3", title: "Khóa tu Tùng Lâm Hòa Phúc", last: 0 }])).toEqual([]);
	});
	it("finds topics by name, address and related word, the name first, and tells which hashtags have none", () => {
		const topics = [
			{ id: "t1", slug: "tu-tap", title: "Tu tập", keywords: ["chánh niệm"], draft: false },
			{ id: "t2", slug: "chanh-niem", title: "Chánh Niệm", keywords: [], draft: true },
		];
		expect(suggestTopics({ title: "", hashtags: ["chanhniem", "TuTập", "voluong"], playlists: [] }, topics)).toEqual({
			topics: [
				{ id: "t2", title: "Chánh Niệm", draft: true, reason: "Hashtag #chanhniem" },
				{ id: "t1", title: "Tu tập", draft: false, reason: "Hashtag #TuTập" },
			],
			unmatched: ["voluong"],
		});
	});
});

describe("addresses typed in the settings", () => {
	it("reads a channel and a playlist from an id or an address of YouTube, and nothing else", () => {
		const channel = `UC${"a".repeat(22)}`;
		expect(channelIdOf(` ${channel} `)).toBe(channel);
		expect(channelIdOf(`https://www.youtube.com/channel/${channel}/videos`)).toBe(channel);
		expect(channelIdOf("https://www.youtube.com/@tunglamhoaphuc")).toBeNull();
		expect(channelIdOf(`https://evil.test/channel/${channel}`)).toBeNull();
		const list = "PLabcdefghij_-1234";
		expect(playlistIdOf(list)).toBe(list);
		expect(playlistIdOf(`https://www.youtube.com/playlist?list=${list}`)).toBe(list);
		expect(playlistIdOf(`https://www.youtube.com/watch?v=${A}&list=${list}&index=2`)).toBe(list);
		expect(playlistIdOf(`https://evil.test/playlist?list=${list}`)).toBeNull();
		expect(playlistIdOf(`${list}&channel_id=x`)).toBeNull();
	});
});

describe("fetching", () => {
	it("tries again when YouTube falters, and says it in words when it stays down", async () => {
		vi.useFakeTimers();
		try {
			const youtube = fakeYoutube({ videos: [{ id: A, title: "Bài" }] });
			let calls = 0;
			youtube.before = () => (++calls === 1 ? new Response("", { status: 500 }) : undefined);
			const once = fetchFeed("channel", "UCx");
			await vi.runAllTimersAsync();
			expect((await once).videos).toHaveLength(1);

			const failing = async (before: () => Response | void) => {
				youtube.before = before;
				const caught = fetchFeed("channel", "UCx").then(() => "", (error: Error) => error.message);
				await vi.runAllTimersAsync();
				return caught;
			};
			expect(await failing(() => { throw new TypeError("fetch failed"); })).toMatch(/Không kết nối được YouTube/);
			expect(await failing(() => { throw new DOMException("t", "TimeoutError"); })).toMatch(/quá chậm/);
			expect(await failing(() => new Response("", { status: 404 }))).toMatch(/không tìm thấy kênh/);
			expect(await failing(() => new Response("<html></html>"))).toMatch(/bị hỏng/);
			expect(await failing(() => new Response("", { status: 302, headers: { location: "https://evil.test" } }))).toMatch(/mã lỗi 302/);
			expect(await failing(() => new Response("x".repeat(3_100_000)))).toMatch(/lớn bất thường/);
		} finally {
			vi.useRealTimers();
		}
	});

	it("takes the best cover there is, only from i.ytimg.com, and not the grey stand-in", async () => {
		const youtube = fakeYoutube();
		expect(await fetchCover(A)).toMatchObject({ ext: "png" });
		expect(youtube.asked.every((url) => url.startsWith("https://i.ytimg.com/"))).toBe(true);
		expect(youtube.asked[0]).toContain("maxresdefault");
		youtube.before = () => new Response(png(120, 90) as BodyInit);
		await expect(fetchCover(A)).rejects.toThrow(/không đọc được/);
		await expect(fetchCover("../../x")).rejects.toThrow(/Mã video/);
	});
});
