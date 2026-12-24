// Tua âm thanh (24/12/2026): trình duyệt chỉ tua được khi lần xin đầu "bytes=0-" được trả 206 kèm Content-Range.
import assert from "node:assert/strict";
import { test } from "node:test";
import * as audio from "@/app/anh-goc/audio/[...key]/route";
import { serveAudio, type AudioReadBucket } from "@/lib/tlhp-content/audioRoute";

const SIZE = 1000;
const bucket: AudioReadBucket = {
	async get(_key, options) {
		const range = options?.range;
		const offset = range && "offset" in range ? range.offset : 0;
		const length = range && "offset" in range ? (range.length ?? SIZE - offset) : SIZE;
		return { body: new Response("x").body!, size: SIZE, ...(range ? { range: { offset, length } } : {}) };
	},
	head: async () => ({ size: SIZE }),
};
const KEY = ["2026", "12", "bai-mau-0123abcd.mp3"];

test("lần xin đầu của trình duyệt và lần tua giữa bài đều nhận 206 đúng khoảng", async () => {
	for (const [asked, given] of [["bytes=0-", "bytes 0-999/1000"], ["bytes=0-1", "bytes 0-1/1000"], ["bytes=600-", "bytes 600-999/1000"]]) {
		const response = await serveAudio(KEY, bucket, asked);
		assert.equal(response.status, 206, asked);
		assert.equal(response.headers.get("Content-Range"), given);
		assert.equal(response.headers.get("Accept-Ranges"), "bytes");
	}
});

test("route âm thanh không đi qua Workers Cache (lớp đó bỏ header Range)", () => {
	assert.equal(audio.dynamic, "force-dynamic");
	assert.equal(typeof audio.GET, "function");
});
