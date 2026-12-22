// RV-33: xem thử bản nháp của một kỳ bằng mã có hạn admin ký (đặc tả mục 5 "Mã xem thử"). Mã sai kiểu gì cũng ra null, không lộ nháp.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readDraftHolding, verifyEventPreviewToken } from "@/lib/event-series/preview";
import { TRI_TUE_PREVIEW, verifyTriTuePreviewToken } from "@/lib/tlhp-site/triTuePreview";
import { calendarEvent, doc, instance, media, openEventDb, post, series, signToken } from "../helpers/event-series-db";

const SECRET = "bí-mật-thử-nghiệm-đủ-dài-0123456789abcdef";
const NOW = new Date("2026-12-22T10:00:00.000Z");
const WEEK = 7 * 86_400_000;
const good = (over: { id?: string; nonce?: string; expires?: number } = {}) => signToken(["event-instance", over.id ?? "k", over.nonce ?? "nonce-k", over.expires ?? NOW.getTime() + WEEK], SECRET);

function world(over: Record<string, unknown> = {}) {
	const t = openEventDb();
	media(t, "m1");
	series(t, "vu-lan", { title: "Vu Lan", status: "draft" });
	instance(t, { id: "truoc", series: "vu-lan", published: doc("Vu Lan 2025", "2025-09-06") });
	instance(t, { id: "k", series: "vu-lan", slug: "vu-lan-2026", published: doc("Bản đã xuất bản", "2026-08-27"), draft: doc("Bản nháp mới", "2026-08-27", { coverMediaId: "m1" }), over });
	return t.db;
}

test("mã đúng: thấy NHÁP mới nhất của kỳ, kèm ảnh, kể cả khi dòng còn là nháp hoặc kỳ đang ẩn", async () => {
	const h = await readDraftHolding(world({ status: "hidden" }), await good(), { secret: SECRET, now: NOW });
	assert.equal(h?.doc.title, "Bản nháp mới");
	assert.deepEqual([h?.series.slug, h?.slug], ["vu-lan", "vu-lan-2026"]);
	assert.equal(h?.media.m1?.src, "/anh-goc/s2-cnv03/tunglamhoaphuc2/x/m1.webp");
	assert.equal(h?.publishedAt, null, "không mang ngày xuất bản của bản đang chạy");
});

test("mã sai, sửa, hết hạn, nonce cũ, sai khóa, thiếu khóa, kỳ không có hoặc trong thùng rác: null", async () => {
	const db = world();
	const token = await good();
	const [payload, signature] = token.split(".");
	const read = (t: unknown, options = {}) => readDraftHolding(db, t, { secret: SECRET, now: NOW, ...options });
	assert.ok(await read(token));
	assert.equal(await read(token, { now: new Date(NOW.getTime() + WEEK) }), null, "hết hạn");
	assert.equal(await read(token, { secret: `${SECRET}x` }), null, "sai khóa");
	assert.equal(await read(token, { secret: "" }), null, "thiếu khóa");
	assert.equal(await read(`${payload}x.${signature}`), null, "sửa phần đầu");
	assert.equal(await read(`${payload}.${signature}x`), null, "sửa chữ ký");
	assert.equal(await read(`${token}.thừa`), null, "dư một đoạn");
	assert.equal(await read(await good({ nonce: "nonce-cu" })), null, "đã thu hồi");
	assert.equal(await read(await good({ id: "khong-co" })), null, "kỳ không có");
	for (const junk of ["", "abc", "a.b", "x".repeat(1200), null, undefined, 5]) assert.equal(await read(junk), null, String(junk));
	assert.equal(await readDraftHolding(world({ deleted_at: "2026-12-01T00:00:00Z" }), token, { secret: SECRET, now: NOW }), null, "thùng rác");
	assert.equal(await readDraftHolding(openEventDb({ tables: false }).db, token, { secret: SECRET, now: NOW }), null, "chưa có bảng");
});

test("mục gắn sẵn ở bản xem thử cũng chỉ hiện bài và sự kiện đang công khai: không lộ tựa của bài nháp, hẹn giờ, trong thùng rác, sự kiện ẩn", async () => {
	const t = openEventDb();
	series(t, "vu-lan");
	post(t, "dang-hien");
	post(t, "hen-da-toi", { status: "scheduled", publish_at: "2026-01-01T00:00:00.000Z" });
	post(t, "hen-chua-toi", { status: "scheduled", publish_at: "2999-01-01T00:00:00.000Z", title: "KINLO" });
	post(t, "nhap", { status: "draft", title: "KINLO" });
	post(t, "rac", { deleted_at: "2026-01-01T00:00:00Z", title: "KINLO" });
	calendarEvent(t, "su-kien-nhap", { status: "draft", title: "KINLO" });
	calendarEvent(t, "su-kien-rac", { deleted_at: "2026-01-01T00:00:00Z", title: "KINLO" });
	const linked = [["post", "nhap"], ["post", "dang-hien"], ["post", "rac"], ["post", "hen-chua-toi"], ["post", "hen-da-toi"], ["event", "su-kien-nhap"], ["event", "su-kien-rac"]].map(([type, id]) => ({ type: type as "post" | "event", id }));
	instance(t, { id: "k", series: "vu-lan", status: "draft", draft: doc("Nháp", "2026-08-27", { linked }) });
	const h = await readDraftHolding(t.db, await good(), { secret: SECRET, now: NOW });
	assert.deepEqual(h?.linked.map((item) => item.id), ["dang-hien", "hen-da-toi"]);
	assert.doesNotMatch(JSON.stringify(h), /KINLO/);
});

test("mã của trang Trí Tuệ hay của một bài không mở được kỳ, và mã của kỳ không mở được trang Trí Tuệ", async () => {
	const later = NOW.getTime() + WEEK;
	for (const parts of [[TRI_TUE_PREVIEW.kind, TRI_TUE_PREVIEW.id, 0, later], ["posts", "k", "nonce-k", later], ["event-instance", "k", 1, later], ["event-instance", "k", "nonce-k", "2999"], ["event-instance", "k", "nonce-k", later, 1], { id: "k" }]) {
		assert.equal(await verifyEventPreviewToken(await signToken(parts as unknown[], SECRET), SECRET, NOW), null, JSON.stringify(parts));
	}
	assert.equal(await verifyTriTuePreviewToken(await good(), SECRET, NOW), false);
});
