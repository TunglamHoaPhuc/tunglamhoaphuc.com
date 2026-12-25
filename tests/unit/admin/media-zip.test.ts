// The ZIP the browser makes of the ★ pictures: read back here by a reader of its own, with Node's own CRC-32.
import { crc32 as nodeCrc32 } from "node:zlib";
import { describe, expect, it } from "vitest";
import { fetchPictures, type ZipItem } from "../../../src/components/admin/media/zipFetch";
import { crc32, fileNameOf, uniqueNames, zipBlob } from "../../../src/components/admin/media/zip";

const bytesOf = (...values: number[]) => new Uint8Array(values);
const entry = (name: string, data: Uint8Array<ArrayBuffer>) => ({ name, data: new Blob([data]), crc: crc32(data) });

/** Reads a ZIP from its end, as a real unzipper does, and checks the local header of every file against the directory. */
async function unzip(blob: Blob): Promise<{ name: string; data: Uint8Array }[]> {
	const all = new Uint8Array(await blob.arrayBuffer());
	const view = new DataView(all.buffer);
	const end = all.length - 22;
	expect(view.getUint32(end, true)).toBe(0x06054b50);
	const count = view.getUint16(end + 10, true);
	let at = view.getUint32(end + 16, true);
	expect(at + view.getUint32(end + 12, true)).toBe(end);
	const out: { name: string; data: Uint8Array }[] = [];
	for (let i = 0; i < count; i++) {
		expect(view.getUint32(at, true)).toBe(0x02014b50);
		expect(view.getUint16(at + 8, true) & 0x0800, "names are UTF-8").toBe(0x0800);
		expect(view.getUint16(at + 10, true), "stored").toBe(0);
		const [crc, size, nameLength, local] = [view.getUint32(at + 16, true), view.getUint32(at + 24, true), view.getUint16(at + 28, true), view.getUint32(at + 42, true)];
		const name = new TextDecoder("utf-8", { fatal: true }).decode(all.subarray(at + 46, at + 46 + nameLength));
		expect(view.getUint32(local, true)).toBe(0x04034b50);
		expect(view.getUint32(local + 14, true)).toBe(crc);
		const start = local + 30 + view.getUint16(local + 26, true);
		const data = all.slice(start, start + size);
		expect(nodeCrc32(data)).toBe(crc);
		out.push({ name, data });
		at += 46 + nameLength;
	}
	return out;
}

describe("the ZIP", () => {
	it("counts CRC-32 as everyone does", () => {
		expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
		expect(crc32(bytesOf())).toBe(0);
	});

	it("is read back with the same names and bytes, Vietnamese names and an empty file included", async () => {
		const big = Uint8Array.from({ length: 70_000 }, (_, i) => (i * 31) % 251);
		const files: [string, Uint8Array<ArrayBuffer>][] = [["Lễ Vu Lan – Hòa Phúc.jpg", big], ["sen.webp", bytesOf(1, 2, 3)], ["rong.png", bytesOf()]];
		expect(await unzip(zipBlob(files.map(([name, data]) => entry(name, data))))).toEqual(files.map(([name, data]) => ({ name, data })));
		expect(await unzip(zipBlob([]))).toEqual([]);
	});

	it("numbers a repeated name, whatever its capitals, and never makes a new clash", () => {
		expect(uniqueNames(["a.jpg", "A.JPG", "a (2).jpg", "a.jpg", "b"])).toEqual(["a.jpg", "A (2).JPG", "a (2) (2).jpg", "a (3).jpg", "b"]);
	});

	it("names a file after the file really served, with nothing a system refuses", () => {
		expect(fileNameOf({ url: "/anh-goc/s2-cnv03/uploads/2024/05/le-hoi.jpg", filename: "le-hoi.jpg" })).toBe("le-hoi.jpg");
		expect(fileNameOf({ url: "/anh-goc/s2-cnv03/cms/x/v2/sen.webp", filename: "Sen.png" })).toBe("Sen.webp");
		expect(fileNameOf({ url: "/anh-goc/s2-cnv03/a/%C4%90%E1%BA%A1i%20l%E1%BB%85.jpg", filename: "" })).toBe("Đại lễ.jpg");
		expect(fileNameOf({ url: "/a/100%.jpg", filename: "" })).toBe("100%.jpg");
		expect(fileNameOf({ url: "/a/b.jpg", filename: "../../x:y?.jpg" })).toBe("-..-x-y-.jpg");
	});
});

describe("fetching the pictures", () => {
	const items: ZipItem[] = ["a", "b", "c", "d"].map((id) => ({ id, url: `/anh-goc/${id}.jpg`, name: `${id}.jpg` }));
	const picture = (size: number) => new Response(new Uint8Array(size).fill(7), { headers: { "content-type": "image/jpeg" } });
	const signal = () => new AbortController().signal;

	it("asks for one at a time, names every one that fails, and a second try asks only for those", async () => {
		let open = 0;
		let most = 0;
		const asked: string[] = [];
		const get = async (url: string) => {
			asked.push(url);
			most = Math.max(most, ++open);
			await new Promise((done) => setTimeout(done, 1));
			open--;
			if (url.includes("b.jpg")) return new Response("x", { status: 404 });
			if (url.includes("c.jpg")) return new Response("<html>", { headers: { "content-type": "text/html" } });
			return picture(10);
		};
		const progress: number[] = [];
		const first = await fetchPictures(items, { signal: signal(), onProgress: (n) => progress.push(n), get });
		expect(most).toBe(1);
		expect(progress).toEqual([1, 2, 3, 4]);
		expect([...first.done.keys()]).toEqual(["a", "d"]);
		expect(first.failed.map(({ item, reason }) => [item.name, reason])).toEqual([["b.jpg", "không còn tệp"], ["c.jpg", "tệp nhận được không phải ảnh"]]);
		asked.length = 0;
		const second = await fetchPictures(items, { signal: signal(), onProgress: () => undefined, done: first.done, get: async (url) => (asked.push(url), picture(5)) });
		expect(asked).toEqual(["/anh-goc/b.jpg", "/anh-goc/c.jpg"]);
		expect(second.done.size).toBe(4);
		expect(second.failed).toEqual([]);
	});

	it("stops at the size limit and says which pictures are left out", async () => {
		let calls = 0;
		const got = await fetchPictures(items, { signal: signal(), onProgress: () => undefined, get: async () => (calls++, picture(40)), maxBytes: 100 });
		expect([...got.done.keys()]).toEqual(["a", "b"]);
		expect(got.left.map((item) => item.id)).toEqual(["c", "d"]);
		expect(calls).toBe(3);
	});

	it("stops at once when cancelled", async () => {
		const control = new AbortController();
		let calls = 0;
		const get = async () => {
			if (++calls === 2) control.abort();
			return picture(10);
		};
		await expect(fetchPictures(items, { signal: control.signal, onProgress: () => undefined, get })).rejects.toMatchObject({ name: "AbortError" });
		expect(calls).toBe(2);
	});
});
