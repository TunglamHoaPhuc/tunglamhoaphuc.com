// RV-33 đợt 2: video cả bài trên YouTube (hiện, đếm, dừng tiếng, VideoObject) và tag của kỳ (hiện dạng chữ, keywords).
import { DEFAULT_OG_IMAGE } from "@/lib/v3-seo";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HoldingPage } from "@/features/khoa-tu/HoldingPage";
import { audioStarts, videoStarts } from "@/features/khoa-tu/sound";
import type { EventDoc } from "@/lib/event-series/document";
import { getHolding, getSeries, type Holding } from "@/lib/event-series/read";
import { holdingJsonLd } from "@/lib/event-series/seo";
import { tagsOf } from "@/lib/event-series/tags";
import { doc, instance, media, openEventDb, series, talk } from "../helpers/event-series-db";

const VIDEO = "Abc_def-123";
const AUDIO = "/anh-goc/audio/2026/08/a-12345678.mp3";
const CLIP = { youtubeId: "abcdefghijk", title: "Clip mẫu" };

async function holdingWith(over: Partial<EventDoc>): Promise<Holding> {
	const t = openEventDb();
	media(t, "bia");
	series(t, "vu-lan", { title: "Vu Lan" });
	instance(t, { id: "k", series: "vu-lan", published: doc("Vu Lan 2026", "2026-08-27", over) });
	return (await getHolding(t.db, "vu-lan", "k"))!;
}
const page = (holding: Holding) => renderToStaticMarkup(createElement(HoldingPage, { holding, today: "2027-01-01" }));
const jsonLd = (holding: Holding, type: string) => (holdingJsonLd(holding) as Record<string, unknown>[]).filter((item) => item["@type"] === type);

test("video cả bài: đứng đầu bài, trước trình phát và clip; chưa bấm thì không có gì của YouTube trong HTML", async () => {
	const html = page(await holdingWith({ talks: [talk("t", { title: "Bài một", videoId: VIDEO, audioUrl: AUDIO, clips: [CLIP] })] }));
	const button = html.indexOf('aria-label="Xem video cả bài: Bài một"');
	assert.ok(button > 0);
	assert.ok(button < html.indexOf("<audio") && html.indexOf("<audio") < html.indexOf('aria-label="Xem clip: Clip mẫu"'));
	assert.doesNotMatch(html, /<iframe|youtube|ytimg/i);
	assert.ok(!html.includes(VIDEO));
});

test("có cả video lẫn âm thanh thì hai nhãn nói là cùng một bài; chỉ có một thứ thì không cần nhãn", async () => {
	const labels = (html: string) => [...html.matchAll(/<h4 class="kt-h4[^"]*">([^<]*)</g)].map((m) => m[1]);
	assert.deepEqual(labels(page(await holdingWith({ talks: [talk("t", { videoId: VIDEO, audioUrl: AUDIO })] }))), ["Xem cả bài", "Nghe cả bài"]);
	assert.deepEqual(labels(page(await holdingWith({ talks: [talk("t", { videoId: VIDEO })] }))), []);
	assert.deepEqual(labels(page(await holdingWith({ talks: [talk("t", { audioUrl: AUDIO })] }))), []);
});

test("nút đầu trang: có tiếng thì Nghe, chỉ có video thì Xem, không có gì thì không có nút", async () => {
	const video = talk("v", { videoId: VIDEO });
	const audio = talk("a", { audioUrl: AUDIO });
	const only = page(await holdingWith({ talks: [video] }));
	assert.match(only, /href="#trong"[^>]*><span class="tt-btn__text"><span>Xem pháp thoại</);
	assert.doesNotMatch(only, /Nghe pháp thoại|<audio/);
	const both = page(await holdingWith({ talks: [video, audio] }));
	assert.match(both, /Nghe pháp thoại/);
	assert.doesNotMatch(both, /Xem pháp thoại/);
	assert.doesNotMatch(page(await holdingWith({ talks: [talk("t", { points: ["Ý"] })] })), /Nghe pháp thoại|Xem pháp thoại/);
});

test("bài chỉ có video: mốc giờ là chữ, vì không có tiếng để tua", async () => {
	const html = page(await holdingWith({ talks: [talk("t", { videoId: VIDEO, transcript: "[00:10] Ngắn" })] }));
	assert.match(html, /<span class="kt-time">00:10<\/span>/);
});

test("danh sách và trang của kỳ cùng một luật: bài chỉ có mã video đúng thì vẽ và đếm, mã sai thì không", async () => {
	const t = openEventDb();
	series(t, "tu");
	const cases: Record<string, [unknown, number]> = {
		dung: [VIDEO, 1], ngan: ["abc", 0], dai: [`${VIDEO}4`, 0], "ky-tu-la": ["abc def/123", 0], "co-dau": ["ábcdefghijk", 0], rong: ["", 0], "xuong-dong": ["abcdefghij\n", 0], so: [12345678901, 0], mang: [[VIDEO], 0], khong: [null, 0], thieu: [undefined, 0],
	};
	for (const [id, [videoId]] of Object.entries(cases)) instance(t, { id, series: "tu", published: JSON.stringify({ ...doc(id, "2026-08-27"), talks: [{ ...talk("t", { title: "" }), videoId }] }) });
	const list = (await getSeries(t.db, "tu"))!.holdings;
	for (const [id, [, count]] of Object.entries(cases)) {
		assert.equal(list.find((h) => h.slug === id)?.talks, count, `danh sách: ${id}`);
		assert.equal((page((await getHolding(t.db, "tu", id))!).match(/<article/g) ?? []).length, count, `trang: ${id}`);
	}
});

const source = () => {
	const state = { paused: 0, pause: () => void state.paused++ };
	return state;
};

test("mở video thì mọi tiếng đang phát dừng và video khác đóng lại", () => {
	const [a, b] = [source(), source()];
	const closed: string[] = [];
	const endFirst = videoStarts([a, b], () => closed.push("một"));
	assert.deepEqual([a.paused, b.paused, closed], [1, 1, []]);
	const endSecond = videoStarts([a, b], () => closed.push("hai"));
	assert.deepEqual(closed, ["một"], "chính nó thì không đóng");
	endFirst();
	endSecond();
	audioStarts(a, [a, b]);
	assert.deepEqual(closed, ["một"], "video đã rời trang thì không gọi nữa");
});

test("tiếng bắt đầu phát thì video đang mở đóng lại, trình phát khác dừng, chính nó không dừng", () => {
	const [a, b] = [source(), source()];
	let closed = 0;
	const end = videoStarts([], () => closed++);
	audioStarts(a, [a, b]);
	end();
	assert.deepEqual([a.paused, b.paused, closed], [0, 1, 1]);
});

test("JSON-LD: bài có video có VideoObject đủ trường Google bắt buộc; bài không có thì không; chưa có ngày xuất bản cũng không", async () => {
	const holding = await holdingWith({ description: "Đại lễ Vu Lan.", talks: [talk("t1", { title: "Bài một", speaker: "Người giảng", videoId: VIDEO, duration: "1:02:03", points: ["Ý một.", "Ý hai."] }), talk("t2", { title: "Bài hai", videoId: "zzzzzzzzzzz" }), talk("t3", { audioUrl: AUDIO })] });
	const [one, two, ...rest] = jsonLd(holding, "VideoObject");
	assert.equal(rest.length, 0);
	assert.deepEqual(
		[one.name, one.description, one.thumbnailUrl, one.uploadDate, one.embedUrl, one.duration],
		["Bài một", "Ý một. Ý hai.", [DEFAULT_OG_IMAGE], "2026-09-01T03:00:00.000Z", `https://www.youtube-nocookie.com/embed/${VIDEO}`, "PT1H2M3S"],
	);
	assert.deepEqual([two.description, two.duration], ["Đại lễ Vu Lan.", undefined]);
	assert.equal(jsonLd(holding, "AudioObject").length, 1);
	const pictured = { ...holding, doc: { ...holding.doc, coverMediaId: "bia" }, media: { bia: { src: "/anh-goc/bia.webp", width: 1200, height: 800, alt: "" } } };
	assert.match(String(jsonLd(pictured, "VideoObject")[0].thumbnailUrl), /\/anh-goc\/bia\.webp$/, "có ảnh bìa thì dùng ảnh bìa");
	assert.equal(jsonLd({ ...holding, publishedAt: null }, "VideoObject").length, 0);
	const bare = jsonLd(await holdingWith({ talks: [talk("t", { title: "", videoId: VIDEO })] }), "VideoObject")[0];
	assert.deepEqual([bare.name, bare.description], ["Vu Lan 2026", "Pháp thoại trong Vu Lan 2026."]);
});

test("tag: bỏ mục trống, gộp khoảng trắng và mục chỉ khác chữ hoa thường hay cách gõ dấu; giữ cách viết đầu tiên", () => {
	assert.deepEqual(tagsOf(["Vu Lan", " vu  lan ", "", "  ", "VU LAN", "Báo hiếu", "Báo hiếu".normalize("NFD"), "Bao hieu"]), ["Vu Lan", "Báo hiếu", "Bao hieu"]);
});

test("tag hiện cuối nội dung, trước Bài liên quan, là danh sách chữ có tiêu đề, không phải liên kết; keywords của Event theo cùng danh sách", async () => {
	const holding = await holdingWith({ tags: ["Vu Lan", "vu lan", "Báo hiếu"], newsHtml: "<p>Nội dung tin</p>" });
	const html = page({ ...holding, linked: [{ type: "post", id: "p", title: "Bài", href: "/x", date: "", summary: "", image: null }] });
	const block = html.slice(html.indexOf('<section class="kt-tags'), html.indexOf("</section>", html.indexOf('<section class="kt-tags')));
	assert.match(block, /aria-labelledby="kt-chu-de"/);
	assert.match(block, /<h2 id="kt-chu-de"[^>]*>Chủ đề<\/h2><ul><li>Vu Lan<\/li><li>Báo hiếu<\/li><\/ul>/);
	assert.doesNotMatch(block, /<a |<button/);
	assert.ok(html.indexOf("Nội dung tin") < html.indexOf("kt-tags") && html.indexOf("kt-tags") < html.indexOf("Bài liên quan"));
	assert.deepEqual(jsonLd(holding, "Event")[0].keywords, ["Vu Lan", "Báo hiếu"]);
});

test("không có tag (hay chỉ toàn mục trống) thì không có khối và không có keywords", async () => {
	for (const tags of [[], ["  "]]) {
		const holding = await holdingWith({ tags });
		assert.doesNotMatch(page(holding), /kt-tags|Chủ đề/);
		assert.ok(!("keywords" in jsonLd(holding, "Event")[0]));
	}
});

test("tài liệu cũ không có trường video và tag vẫn ra trang như trước", async () => {
	const t = openEventDb();
	series(t, "tu");
	const old: Record<string, unknown> = { ...talk("t", { audioUrl: AUDIO }) };
	delete old.videoId;
	const published: Record<string, unknown> = { ...doc("Cũ", "2026-08-27"), talks: [old] };
	delete published.tags;
	instance(t, { id: "cu", series: "tu", published: JSON.stringify(published) });
	assert.equal((await getSeries(t.db, "tu"))!.holdings[0].talks, 1);
	const holding = (await getHolding(t.db, "tu", "cu"))!;
	const html = page(holding);
	assert.match(html, /<audio/);
	assert.doesNotMatch(html, /kt-video|kt-tags/);
	assert.equal(jsonLd(holding, "VideoObject").length, 0);
});
