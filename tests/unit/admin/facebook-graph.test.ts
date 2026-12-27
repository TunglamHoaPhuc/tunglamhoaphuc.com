// RV-20.8, the parts without a database: the hashtag, reading Facebook's answer, its errors, the token and the picture servers.
import { afterEach, describe, expect, it, vi } from "vitest";
import { pageIdOf } from "../../../src/admin/facebook/config";
import { failureOf, fetchPicture, fetchPosts, maskToken, pictureUrl } from "../../../src/admin/facebook/graph";
import { draftOf, hasWebTag, parsePosts, type FacebookPost } from "../../../src/admin/facebook/posts";
import { fakeFacebook, graphError, graphPost, PAGE, TOKEN } from "../helpers/facebookGraph";

afterEach(() => vi.unstubAllGlobals());
const post = (message: string, more: Partial<FacebookPost> = {}): FacebookPost => ({ id: "1_2", message, publishedAt: "2026-12-20T18:30:00.000Z", permalink: "", images: [], ...more });

describe("#web", () => {
	it.each(["#web", "Lễ Vu Lan #WEB", "#Web, tối nay", "chữ\n#web", "(#web)", "#phatphap#web #web"])("is met in %j", (text) => expect(hasWebTag(text)).toBe(true));
	it.each(["#website", "#web_cu", "#web2", "#webê", "web", "# web", "a#web", "https://x.test/#web", "&#web", "##web", ""])("is not met in %j", (text) => expect(hasWebTag(text)).toBe(false));
});

describe("the answer of the Graph API", () => {
	it("gives the photos of one and of many, the time and the cursor", () => {
		const page = parsePosts({ data: [graphPost({ id: "1", message: "a", photos: 1 }), graphPost({ id: "2", photos: 3 })], paging: { cursors: { after: "abc" }, next: "https://graph.facebook.com/x" } })!;
		expect(page.posts.map((item) => item.images.length)).toEqual([1, 3]);
		expect(page.posts[0]).toMatchObject({ id: `${PAGE}_1`, publishedAt: "2026-12-20T18:30:00.000Z", message: "a" });
		expect(page.posts[1].message).toBe("");
		expect(page.after).toBe("abc");
	});
	it("leaves out the picture of a video and of a shared link", () => {
		const media = { image: { src: "https://scontent.xx.fbcdn.net/a.jpg" } };
		expect(parsePosts({ data: [{ id: "1_1", attachments: { data: [{ media_type: "video", type: "video_inline", media }, { media_type: "link", type: "share", media }] } }] })!.posts[0].images).toEqual([]);
	});
	it("ends on the last page, drops what is broken, and refuses what is no list", () => {
		expect(parsePosts({ data: [], paging: { cursors: { after: "abc" } } })!.after).toBeNull();
		expect(parsePosts({ data: [null, { id: "<script>" }, { id: "1_1", permalink_url: "javascript:alert(1)" }] })).toMatchObject({ broken: 2, posts: [{ id: "1_1", permalink: "https://www.facebook.com/1_1", publishedAt: null }] });
		for (const wrong of [null, "x", {}, { data: "x" }]) expect(parsePosts(wrong)).toBeNull();
	});
});

describe("the draft of a post", () => {
	it("takes the first line as its title and the rest as its text, escaped and without #web", () => {
		expect(draftOf(post("Lễ Vu Lan #web\n\nKính mời <b>quý vị</b>.\n\n#web #vulan"))).toEqual({ title: "Lễ Vu Lan", summary: "Kính mời <b>quý vị</b>.", html: "<p>Kính mời &lt;b&gt;quý vị&lt;/b&gt;.</p>" });
	});
	it("cuts a long first line at a word and keeps the whole text", () => {
		const long = "Kính mời quý Phật tử ".repeat(12).trim();
		const draft = draftOf(post(`${long} #web`));
		expect(draft.title.length).toBeLessThanOrEqual(121);
		expect(draft.title).toMatch(/\S…$/);
		expect(draft.html).toBe(`<p>${long}</p>`);
	});
	it("names a post without words by its day in Vietnam", () => {
		expect(draftOf(post("#web"))).toEqual({ title: "Bài Fanpage ngày 21/12/2026", summary: "", html: "" });
	});
});

describe("errors and the token", () => {
	it.each([
		[190, 463, "token"], [102, undefined, "token"], [10, undefined, "permission"], [200, undefined, "permission"], [283, undefined, "permission"], [100, 33, "permission"],
		[4, undefined, "busy"], [80001, undefined, "busy"], [2, undefined, "retry"], [100, undefined, "other"],
	])("code %s/%s is %s", (code, subcode, kind) => {
		const failure = failureOf(400, { error: { code, error_subcode: subcode, message: TOKEN } });
		expect(failure.kind).toBe(kind);
		expect(failure.message).toContain(String(code));
		expect(failure.message).not.toContain(TOKEN);
	});
	it("masks the token in any shape", () => {
		const odd = "abc|def/ghi+jkl=";
		for (const text of [`x ${odd} y`, `?t=${encodeURIComponent(odd)}`]) expect(maskToken(text, odd)).not.toMatch(/ghi/);
		expect(maskToken(`https://x.test/?access_token=secretsecret&b=1 and ${TOKEN}`)).toBe("https://x.test/?access_token=[đã che]&b=1 and [đã che]");
	});
	it("sends the token in the header, never in the address, and asks once when it is refused", async () => {
		const facebook = fakeFacebook([{ id: "1" }]);
		await fetchPosts(PAGE, TOKEN, "cur sor");
		expect(facebook.asked[0].authorization).toBe(`Bearer ${TOKEN}`);
		expect(facebook.asked[0].url).toMatch(/^https:\/\/graph\.facebook\.com\/v27\.0\/100000000000001\/published_posts\?/);
		expect(facebook.asked[0].url).not.toMatch(/EAA|access_token/);
		facebook.before = () => graphError(190, 463);
		await expect(fetchPosts(PAGE, TOKEN, null)).rejects.toMatchObject({ kind: "token" });
		expect(facebook.asked).toHaveLength(2);
	});
	it("asks again when Facebook falters", async () => {
		const facebook = fakeFacebook([{ id: "1" }]);
		let times = 0;
		facebook.before = () => (times++ ? undefined : graphError(2, undefined, 500));
		expect((await fetchPosts(PAGE, TOKEN, null)).posts).toHaveLength(1);
	});
});

describe("pictures", () => {
	it.each(["http://scontent.xx.fbcdn.net/a.jpg", "https://fbcdn.net.evil.test/a.jpg", "https://evilfbcdn.net/a.jpg", "https://a@scontent.xx.fbcdn.net/a.jpg", "https://scontent.xx.fbcdn.net:8443/a.jpg", "https://www.facebook.com/a.jpg", "https://127.0.0.1/a.jpg", "x"])("refuses %s", async (address) => {
		const facebook = fakeFacebook();
		expect(pictureUrl(address)).toBeNull();
		await expect(fetchPicture(address)).rejects.toThrow(/không thuộc máy chủ ảnh/);
		expect(facebook.asked).toEqual([]);
	});
	it("asks again for a picture that did not come", async () => {
		const facebook = fakeFacebook();
		let times = 0;
		facebook.before = () => {
			if (!times++) throw new TypeError("fetch failed");
		};
		expect((await fetchPicture("https://scontent.xx.fbcdn.net/a.jpg")).ext).toBe("png");
		expect(facebook.asked).toHaveLength(2);
	});
	it("looks at the bytes, not the name, follows no redirect, reads no giant, and is not sent the token", async () => {
		const facebook = fakeFacebook();
		const address = "https://scontent.xx.fbcdn.net/a.jpg";
		expect((await fetchPicture(address)).ext).toBe("png");
		expect(facebook.asked[0].authorization).toBeNull();
		facebook.before = () => new Response("<html>".repeat(20), { headers: { "content-type": "image/jpeg" } });
		await expect(fetchPicture(address)).rejects.toThrow(/không đọc được/);
		facebook.before = () => new Response(null, { status: 302, headers: { location: "https://evil.test/" } });
		await expect(fetchPicture(address)).rejects.toThrow(/302/);
		facebook.before = () => new Response("x", { headers: { "content-length": "99999999" } });
		await expect(fetchPicture(address)).rejects.toThrow(/quá lớn/);
	});
});

it("reads the number of a Page from its address too", () => {
	expect(pageIdOf(` ${PAGE} `)).toBe(PAGE);
	expect(pageIdOf(`https://www.facebook.com/profile.php?id=${PAGE}`)).toBe(PAGE);
	expect(pageIdOf(`https://www.facebook.com/people/Chua/${PAGE}/`)).toBe(PAGE);
	for (const wrong of ["", "tunglamhoaphuc", "../me", "https://evil.test/profile.php?id=12345678"]) expect(pageIdOf(wrong)).toBeNull();
});
