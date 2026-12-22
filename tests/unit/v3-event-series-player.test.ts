// RV-33: bấm mốc giờ thì tua và phát, kể cả khi tệp tiếng chưa tải; tệp lỗi thì tải lại từ chỗ đang nghe.
import assert from "node:assert/strict";
import { test } from "node:test";
import { applyPending, playFrom, reload, type Pending } from "@/features/khoa-tu/seek";

function player(readyState: number, currentTime = 0) {
	const log: string[] = [];
	return { log, readyState, currentTime, load() { log.push("load"); this.readyState = 0; this.currentTime = 0; }, play: async () => void log.push("play") };
}

test("đã biết độ dài tệp: tua ngay rồi phát", () => {
	const p = player(1, 12);
	const pending: Pending = { current: null };
	playFrom(p, pending, 150);
	assert.deepEqual([p.currentTime, pending.current, p.log], [150, null, ["play"]]);
});

test("tệp chưa tải: phát ngay trong lần bấm, nhớ mốc và tua khi có độ dài; mốc bấm sau cùng thắng", () => {
	const p = player(0);
	const pending: Pending = { current: null };
	playFrom(p, pending, 150);
	playFrom(p, pending, 330);
	assert.deepEqual([p.currentTime, pending.current, p.log], [0, 330, ["play", "play"]]);
	applyPending(p, pending);
	assert.deepEqual([p.currentTime, pending.current], [330, null]);
	p.currentTime = 400;
	applyPending(p, pending);
	assert.equal(p.currentTime, 400, "không tua lại lần hai");
});

test("mốc 00:00 cũng là một mốc", () => {
	const p = player(0, 50);
	const pending: Pending = { current: null };
	playFrom(p, pending, 0);
	applyPending(p, pending);
	assert.equal(p.currentTime, 0);
});

test("thử lại: tải lại rồi phát từ mốc vừa bấm, mốc còn chờ, hoặc chỗ đang nghe dở", () => {
	for (const [seconds, waiting, expected] of [[90, 30, 90], [undefined, 30, 30], [undefined, null, 61]] as const) {
		const p = player(2, 61);
		const pending: Pending = { current: waiting };
		reload(p, pending, seconds);
		assert.deepEqual(p.log, ["load", "play"]);
		applyPending(p, pending);
		assert.equal(p.currentTime, expected);
	}
});

test("trình duyệt không cho phát thì không thành lỗi chưa bắt", async () => {
	const p = { ...player(1), play: () => Promise.reject(new Error("NotAllowedError")) };
	playFrom(p, { current: null }, 5);
	reload(p, { current: null });
	await new Promise((resolve) => setTimeout(resolve, 5));
});
