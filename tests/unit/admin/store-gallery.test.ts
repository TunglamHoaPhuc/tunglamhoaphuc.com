import { describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/components/admin/api";
import { answerLost, sameEntries, storeGallery } from "@/components/admin/post-gallery/storeGallery";
import type { GalleryItem, GalleryState } from "@/components/admin/post-gallery/logic";

const item = (mediaId: string, caption = ""): GalleryItem => ({ mediaId, title: "", caption, url: "", thumbUrl: "", width: 1, height: 1, sizeBytes: 1 });
const state = (version: number, items: GalleryItem[]): GalleryState => ({ postId: "p", albumId: "a", version, items, canUpdate: true });
const lost = new ApiClientError(0, "network", "mất mạng");
const conflict = new ApiClientError(409, "conflict", "đã sửa");
const sent = [item("a", " chú thích "), item("b")];
const stored = [item("a", "chú thích"), item("b")];

const known = (version: number, items: readonly GalleryItem[] = [], unsure: readonly (readonly GalleryItem[])[] = []) => ({ version, items, unsure });

/** A small server that behaves as the real one: a PUT with an old version is a 409, a good one moves the version by one. `lose` drops answers. */
function living(version: number, items: GalleryItem[]) {
	const post = { version, items, lose: false, puts: 0 };
	const call = async (method: "GET" | "PUT", _path: string, body?: unknown) => {
		if (method === "PUT") {
			post.puts++;
			const input = body as { version: number; items: GalleryItem[] };
			if (input.version !== post.version) throw post.lose ? lost : conflict;
			post.version++;
			post.items = input.items.map((one) => ({ ...item(one.mediaId), caption: one.caption.trim() }));
		}
		if (post.lose) throw lost;
		return state(post.version, post.items);
	};
	return { post, call };
}

/** A server that answers PUT and GET with these, in turn (an Error is thrown). */
function server(put: GalleryState | Error, get?: GalleryState | Error) {
	return vi.fn(async (method: "GET" | "PUT") => {
		const answer = method === "PUT" ? put : get;
		if (!answer || answer instanceof Error) throw answer ?? new Error("GET not expected");
		return answer;
	});
}

describe("storeGallery", () => {
	it("a plain save gives the new version and asks nothing more", async () => {
		const call = server(state(2, stored));
		expect(await storeGallery(call, "p/1", known(1), sent)).toEqual({ state: "saved", version: 2 });
		expect(call).toHaveBeenCalledTimes(1);
		expect(call).toHaveBeenCalledWith("PUT", "posts/p%2F1/gallery", { version: 1, items: [{ mediaId: "a", title: "", caption: " chú thích " }, { mediaId: "b", title: "", caption: "" }] });
	});
	it("stored but the answer was lost: found by reading it back", async () => {
		expect(await storeGallery(server(lost, state(2, stored)), "p", known(1), sent)).toEqual({ state: "saved", version: 2 });
	});
	it("a retry that meets 409 because the first write went through counts as done", async () => {
		expect(await storeGallery(server(conflict, state(2, stored)), "p", known(1), sent)).toEqual({ state: "saved", version: 2 });
	});
	it("someone else saved after our write: our version is kept, so the next save of the text is told", async () => {
		expect(await storeGallery(server(conflict, state(5, stored)), "p", known(1), sent)).toEqual({ state: "saved", version: 2 });
	});
	it("409 with other pictures there is a real conflict", async () => {
		expect(await storeGallery(server(conflict, state(3, [item("z")])), "p", known(1), sent)).toMatchObject({ state: "conflict" });
	});
	it("not stored: the version did not move", async () => {
		expect(await storeGallery(server(lost, state(1, [])), "p", known(1), sent)).toMatchObject({ state: "failed", error: lost });
	});
	it("a clear refusal is not read back", async () => {
		const refused = new ApiClientError(400, "invalid", "Có ảnh không còn trong thư viện.");
		const call = server(refused);
		expect(await storeGallery(call, "p", known(1), sent)).toMatchObject({ state: "failed", error: refused, version: 1 });
		expect(call).toHaveBeenCalledTimes(1);
	});
	it("no answer at all stays unknown", async () => {
		expect(await storeGallery(server(lost, lost), "p", known(1), sent)).toMatchObject({ state: "unknown", error: lost, version: 1, unsure: [sent] });
	});
});

describe("storeGallery after a write whose outcome was not known", () => {
	/** The first write went through, but its answer and the check after it were both lost. */
	async function afterUnknown() {
		const server = living(1, []);
		server.post.lose = true;
		const first = await storeGallery(server.call, "p", known(1), sent);
		server.post.lose = false;
		if (first.state !== "unknown") throw new Error(first.state);
		return { ...server, base: known(first.version, first.stored, first.unsure) };
	}
	it("a picture added since then is written on top, with no false conflict", async () => {
		const { post, call, base } = await afterUnknown();
		expect(await storeGallery(call, "p", base, [...sent, item("c")])).toEqual({ state: "saved", version: 3 });
		expect(post.items.map((one) => one.mediaId)).toEqual(["a", "b", "c"]);
	});
	it("so is a changed caption, and a list that was emptied", async () => {
		const caption = await afterUnknown();
		expect(await storeGallery(caption.call, "p", caption.base, [item("a", "khác"), item("b")])).toEqual({ state: "saved", version: 3 });
		expect(caption.post.items[0].caption).toBe("khác");
		const empty = await afterUnknown();
		expect(await storeGallery(empty.call, "p", empty.base, [])).toEqual({ state: "saved", version: 3 });
		expect(empty.post.items).toEqual([]);
	});
	it("two unknown tries in a row: whichever of them arrived is recognised", async () => {
		const { post, call, base } = await afterUnknown();
		post.lose = true;
		const second = await storeGallery(call, "p", base, [item("c")]);
		post.lose = false;
		if (second.state !== "unknown") throw new Error(second.state);
		expect(second.unsure).toHaveLength(2);
		expect(await storeGallery(call, "p", known(second.version, second.stored, second.unsure), [item("d")])).toEqual({ state: "saved", version: 3 });
	});
	it("the pictures found there are told even when the write on top of them is refused", async () => {
		const { call, base } = await afterUnknown();
		const refused = new ApiClientError(400, "invalid", "x");
		const picky = async (method: "GET" | "PUT", path: string, body?: unknown) => {
			if (method === "PUT" && (body as { version: number }).version === 2) throw refused;
			return call(method, path, body);
		};
		expect(await storeGallery(picky, "p", base, [...sent, item("c")])).toEqual({ state: "failed", error: refused, version: 2, stored: sent, unsure: [] });
	});
	it("somebody else saved after the lost write: still a conflict", async () => {
		const { post, call, base } = await afterUnknown();
		post.version++;
		expect(await storeGallery(call, "p", base, [...sent, item("c")])).toMatchObject({ state: "conflict" });
		expect(post.version).toBe(3);
	});
	it("somebody else saved other pictures instead: still a conflict", async () => {
		const { post, call, base } = await afterUnknown();
		post.items = [item("z")];
		expect(await storeGallery(call, "p", base, [...sent, item("c")])).toMatchObject({ state: "conflict" });
	});
	it("the lost write never arrived and somebody else changed the text: an empty list there proves nothing", async () => {
		const { call } = living(2, []);
		expect(await storeGallery(call, "p", known(1, [], [sent]), [])).toMatchObject({ state: "conflict" });
	});
});

describe("helpers", () => {
	it("answerLost: no answer or a server failure, not a refusal", () => {
		expect([lost, new ApiClientError(502, "x", "x"), new TypeError("body")].map(answerLost)).toEqual([true, true, true]);
		expect([conflict, new ApiClientError(400, "x", "x"), new ApiClientError(403, "x", "x")].map(answerLost)).toEqual([false, false, false]);
	});
	it("sameEntries looks at the order and the words", () => {
		expect(sameEntries(stored, sent)).toBe(true);
		expect(sameEntries([...stored].reverse(), sent)).toBe(false);
		expect(sameEntries([item("a", "khác"), item("b")], sent)).toBe(false);
		expect(sameEntries([], sent)).toBe(false);
	});
});
