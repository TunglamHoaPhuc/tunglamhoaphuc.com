// Xem thử bản nháp trang Trí Tuệ Phật Pháp trên V3: dùng lại mã xem thử có hạn của bài viết (www src/admin/content/preview.ts).
// Mã do admin ký; V3 chỉ kiểm bằng bản viết lại cùng thuật toán (không kéo thư viện jose). Phần ký bằng mã thật của www cần TLHP_WWW_SRC.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import { readTriTuePreview, TRI_TUE_PREVIEW, verifyTriTuePreviewToken } from "@/lib/tlhp-site/triTuePreview";
import { createD1Repository } from "@/lib/tlhp-content/sources/d1";
import { createFakeD1 } from "../helpers/d1";

const WWW = process.env.TLHP_WWW_SRC;
const SKIP_WWW: string | false = WWW && existsSync(path.join(WWW, "admin/content/preview.ts")) ? false : "TLHP_WWW_SRC chưa đặt (thư mục src của www): bỏ qua việc ký bằng mã của www";
const SECRET = "bí-mật-thử-nghiệm-đủ-dài-0123456789abcdef";
const NOW = new Date("2026-11-28T10:00:00.000Z");

type Signer = (claims: { kind: string; id: string; version: number }, secret: string, now: Date) => Promise<{ token: string; expiresAt: string }>;
const signer = async (): Promise<Signer> => ((await import(pathToFileURL(path.join(WWW as string, "admin/content/preview.ts")).href)) as { signPreview: Signer }).signPreview;

function repoWithDraft() {
	const db = createFakeD1();
	db.insert("setting", { key: "page.tri-tue.header", value: JSON.stringify({ title: "Đang chạy" }) });
	db.insert("setting", { key: "page.tri-tue.header.draft", value: JSON.stringify({ title: "Bản nháp" }) });
	return createD1Repository(db);
}

test("mã do www ký cho trang Trí Tuệ: V3 nhận, trả bản nháp đè lên bản đã xuất bản", { skip: SKIP_WWW }, async () => {
	const signPreview = await signer();
	const { token, expiresAt } = await signPreview({ kind: TRI_TUE_PREVIEW.kind, id: TRI_TUE_PREVIEW.id, version: 0 }, SECRET, NOW);
	assert.equal(expiresAt, new Date(NOW.getTime() + 30 * 60 * 1000).toISOString());
	assert.equal(await verifyTriTuePreviewToken(token, SECRET, NOW), true);
	assert.deepEqual(await readTriTuePreview(token, { secret: SECRET, now: NOW, repo: repoWithDraft() }), { header: { title: "Bản nháp" } });
});

test("mã bị từ chối: hết hạn, sai bí mật, bị sửa, của bài khác, thiếu bí mật hay không phải mã", { skip: SKIP_WWW }, async () => {
	const signPreview = await signer();
	const { token } = await signPreview({ kind: TRI_TUE_PREVIEW.kind, id: TRI_TUE_PREVIEW.id, version: 0 }, SECRET, NOW);
	const later = new Date(NOW.getTime() + 30 * 60 * 1000 + 1);
	assert.equal(await verifyTriTuePreviewToken(token, SECRET, later), false, "hết hạn sau 30 phút");
	assert.equal(await verifyTriTuePreviewToken(token, `${SECRET}x`, NOW), false, "sai bí mật");
	const [payload, signature] = token.split(".");
	assert.equal(await verifyTriTuePreviewToken(`${payload}x.${signature}`, SECRET, NOW), false, "sửa phần đầu");
	assert.equal(await verifyTriTuePreviewToken(`${payload}.${signature}x`, SECRET, NOW), false, "sửa chữ ký");
	assert.equal(await verifyTriTuePreviewToken(`${token}.thừa`, SECRET, NOW), false, "dư một đoạn");
	assert.equal(await verifyTriTuePreviewToken(token, "", NOW), false, "thiếu bí mật");
	assert.equal(await verifyTriTuePreviewToken(token, undefined, NOW), false, "thiếu bí mật");
	for (const other of [{ kind: "posts", id: TRI_TUE_PREVIEW.id }, { kind: TRI_TUE_PREVIEW.kind, id: "bai-1" }, { kind: "posts", id: "bai-1" }]) {
		const foreign = await signPreview({ ...other, version: 1 }, SECRET, NOW);
		assert.equal(await verifyTriTuePreviewToken(foreign.token, SECRET, NOW), false, `mã của ${other.kind}/${other.id}`);
	}
	for (const junk of ["", "abc", "a.b", "a.b.c", "x".repeat(1200), null, undefined, 5]) assert.equal(await verifyTriTuePreviewToken(junk, SECRET, NOW), false, String(junk));
});

test("readTriTuePreview: mã sai hoặc thiếu thì trả null (trang rơi về bản đã xuất bản), không đọc kho", async () => {
	let read = 0;
	const repo = { getTriTueSettings: async () => (read++, {}) };
	assert.equal(await readTriTuePreview(undefined, { secret: SECRET, repo }), null);
	assert.equal(await readTriTuePreview("", { secret: SECRET, repo }), null);
	assert.equal(await readTriTuePreview("không.phải-mã", { secret: SECRET, repo }), null);
	assert.equal(await readTriTuePreview("a.b", { secret: "", repo }), null);
	assert.equal(read, 0);
});

test("mã tự ký đúng khuôn (không cần www) cũng được nhận, và bản nháp không lộ khi mã sai", async () => {
	const enc = new TextEncoder();
	const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
	const payload = b64url(enc.encode(JSON.stringify([TRI_TUE_PREVIEW.kind, TRI_TUE_PREVIEW.id, 0, NOW.getTime() + 60_000])));
	const key = await crypto.subtle.importKey("raw", enc.encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
	const signature = b64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`preview:${payload}`))));
	assert.deepEqual(await readTriTuePreview(`${payload}.${signature}`, { secret: SECRET, now: NOW, repo: repoWithDraft() }), { header: { title: "Bản nháp" } });
	assert.equal(await readTriTuePreview(`${payload}.${signature}`, { secret: "khác", now: NOW, repo: repoWithDraft() }), null);
});
