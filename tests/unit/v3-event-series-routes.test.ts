// RV-33: các cổng thật của Next chạy trên D1 (SQLite) qua đúng đường lấy binding của Worker: tệp lịch, và khối "Thuộc khóa tu" ở ba trang chi tiết.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import { test } from "node:test";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HoldingNote } from "@/features/khoa-tu/HoldingNote";
import type { D1Like } from "@/lib/tlhp-content/sources/d1";
import { calendarEvent, doc, instance, link, openEventDb, post, series } from "../helpers/event-series-db";

process.env.CONTENT_SOURCE = "d1";
const env: { DB?: D1Like } = {};
(globalThis as { rv33Env?: typeof env }).rv33Env = env;
// "cloudflare:workers" chỉ có trong Worker: thay bằng một mô-đun trả đúng binding của test. Tệp .css do bộ dựng xử lý: ở đây là mô-đun trống.
const stub = `data:text/javascript,${encodeURIComponent("export const env = globalThis.rv33Env;")}`;
register(`data:text/javascript,${encodeURIComponent(`export const resolve = (name, context, next) => name === "cloudflare:workers" ? { url: ${JSON.stringify(stub)}, shortCircuit: true } : name.endsWith(".css") ? { url: "data:text/javascript,", shortCircuit: true } : next(name, context);`)}`);

function world() {
	const t = openEventDb();
	series(t, "vu-lan", { title: "Vu Lan" });
	instance(t, { id: "k26", series: "vu-lan", slug: "vu-lan-2026", published: doc("Vu Lan 2026", "2026-08-27") });
	instance(t, { id: "nhap", series: "vu-lan", status: "draft", draft: doc("NHAPKIN", "2027-08-27") });
	// Một thế giới cho cả tệp: lớp nội dung của V3 giữ bài và lịch trong bộ nhớ một lúc, đổi D1 giữa chừng thì nó chưa thấy.
	for (const id of ["co", "khong"]) {
		post(t, `dc-${id}`, { section: "dong-chay-hoang-phap" });
		post(t, `tt-${id}`, { section: "tri-tue-phat-phap" });
		calendarEvent(t, `sk-${id}`);
	}
	link(t, "k26", "post", "dc-co", { role: "news", managed: 1 });
	link(t, "k26", "post", "tt-co", { role: "talk", managed: 1 });
	link(t, "k26", "calendar_event", "sk-co", { role: "event", managed: 1 });
	return t;
}
env.DB = world().db;

test("lich.ics: đúng kiểu tệp, tên tệp và nội dung; kỳ nháp hay không có thì 404 không lưu đệm", async () => {
	const { GET } = await import("@/app/(public)/khoa-tu/[series]/[ky]/lich.ics/route");
	const get = (ky: string, dong = "vu-lan") => GET(new Request(`https://www.tunglamhoaphuc.com/khoa-tu/${dong}/${ky}/lich.ics`), { params: Promise.resolve({ series: dong, ky }) });
	const ok = await get("vu-lan-2026");
	assert.equal(ok.status, 200);
	assert.equal(ok.headers.get("Content-Type"), "text/calendar; charset=utf-8");
	assert.equal(ok.headers.get("Content-Disposition"), 'inline; filename="vu-lan-2026.ics"');
	const body = await ok.text();
	assert.match(body, /^BEGIN:VCALENDAR\r\n/);
	assert.match(body, /SUMMARY:Vu Lan 2026\r\n/);
	for (const missing of [await get("nhap"), await get("khong-co"), await get("vu-lan-2026", "phat-dan")]) {
		assert.equal(missing.status, 404);
		assert.equal(missing.headers.get("Cache-Control"), "no-store");
		assert.doesNotMatch(await missing.text(), /NHAPKIN|VCALENDAR/);
	}
});

/** Khối "Thuộc khóa tu" mà trang đưa vào ô `extra` của thành phần chi tiết. */
function noteOf(node: ReactNode): ReactElement | null {
	if (Array.isArray(node)) return node.map(noteOf).find(Boolean) ?? null;
	if (!isValidElement<{ children?: ReactNode; extra?: ReactNode }>(node)) return null;
	if (node.type === HoldingNote) return node;
	return noteOf(node.props.extra) ?? noteOf(node.props.children);
}

const PAGES = {
	"/dong-chay-hoang-phap/bai-dc": () => import("@/app/(public)/dong-chay-hoang-phap/[slug]/page"),
	"/tri-tue-phat-phap/bai-tt": () => import("@/app/(public)/tri-tue-phat-phap/[slug]/page"),
	"/lich-tu-hoc/lich-sk": () => import("@/app/(public)/lich-tu-hoc/[slug]/page"),
};

for (const [address, load] of Object.entries(PAGES)) {
	test(`trang chi tiết ${address}: mục của kỳ đang hiện có khối Thuộc khóa tu, mục khác thì không`, async () => {
		const { default: Page } = await load();
		const html = async (id: string) => {
			const note = noteOf(await Page({ params: Promise.resolve({ slug: `${address.split("/")[2]}-${id}` }) }));
			assert.ok(note, "trang có nối khối này");
			return renderToStaticMarkup(note);
		};
		assert.match(await html("co"), /href="\/khoa-tu\/vu-lan\/vu-lan-2026"/);
		assert.equal(await html("khong"), "");
	});
}

test("ba thành phần chi tiết vẽ ô `extra` mà trang đưa vào", () => {
	for (const file of ["dong-chay-hoang-phap/[slug]/DongChayDetailClient", "lich-tu-hoc/[slug]/ScheduleDetailClient", "tri-tue-phat-phap/[slug]/TriTueDetailClient"]) {
		assert.match(readFileSync(`src/app/(public)/${file}.tsx`, "utf8"), /\{extra\}/, file);
	}
});
