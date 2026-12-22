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
		expect(await storeGallery(call, "p/1", 1, sent)).toEqual({ state: "saved", version: 2 });
		expect(call).toHaveBeenCalledTimes(1);
		expect(call).toHaveBeenCalledWith("PUT", "posts/p%2F1/gallery", { version: 1, items: [{ mediaId: "a", title: "", caption: " chú thích " }, { mediaId: "b", title: "", caption: "" }] });
	});
	it("stored but the answer was lost: found by reading it back", async () => {
		expect(await storeGallery(server(lost, state(2, stored)), "p", 1, sent)).toEqual({ state: "saved", version: 2 });
	});
	it("a retry that meets 409 because the first write went through counts as done", async () => {
		expect(await storeGallery(server(conflict, state(2, stored)), "p", 1, sent)).toEqual({ state: "saved", version: 2 });
	});
	it("someone else saved after our write: our version is kept, so the next save of the text is told", async () => {
		expect(await storeGallery(server(conflict, state(5, stored)), "p", 1, sent)).toEqual({ state: "saved", version: 2 });
	});
	it("409 with other pictures there is a real conflict", async () => {
		expect(await storeGallery(server(conflict, state(3, [item("z")])), "p", 1, sent)).toMatchObject({ state: "conflict" });
	});
	it("not stored: the version did not move", async () => {
		expect(await storeGallery(server(lost, state(1, [])), "p", 1, sent)).toMatchObject({ state: "failed", error: lost });
	});
	it("a clear refusal is not read back", async () => {
		const refused = new ApiClientError(400, "invalid", "Có ảnh không còn trong thư viện.");
		const call = server(refused);
		expect(await storeGallery(call, "p", 1, sent)).toEqual({ state: "failed", error: refused });
		expect(call).toHaveBeenCalledTimes(1);
	});
	it("no answer at all stays unknown", async () => {
		expect(await storeGallery(server(lost, lost), "p", 1, sent)).toEqual({ state: "unknown", error: lost });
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
