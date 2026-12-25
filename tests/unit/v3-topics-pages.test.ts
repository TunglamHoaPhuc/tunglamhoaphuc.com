// RV-30.6, RV-30.7, RV-28.5: HTML của trang chủ đề, khối cuối bài và dấu chùa trên thẻ.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PostCard } from "@/components/common/PostCard";
import { EndBlock } from "@/features/chu-de/EndBlock";
import { TopicPage, TopicsPage } from "@/features/chu-de/pages";
import NewsSection from "@/features/home/components/NewsSection";
import { PILLARS } from "@/lib/topics/pillars";
import type { OpenTopic, TalkCard, TopicDetail } from "@/lib/topics/read";
import { topicJsonLd, topicMetadata } from "@/lib/topics/seo";
import type { PostItem } from "@/types/post";

const topic: TopicDetail = {
	slug: "niem-phat", path: "/chu-de/niem-phat", title: "Niệm Phật", group: "Tu tập – chuyển hóa", description: "", items: 3,
	entries: [
		{ key: "statue:s", type: "statue", kind: "Bảo tượng", title: "Tượng Di Đà", href: "/bao-tuong/di-da", date: "", summary: "", image: null },
		{ key: "post:a", type: "post", kind: "Pháp âm", title: "Bài một", href: "/tri-tue-phat-phap/bai-mot", date: "2026-05-01", summary: "Tóm tắt", image: { src: "/anh-goc/media-tunglamhoaphuc/a.webp", position: "center top" } },
		{ key: "book:k", type: "book", kind: "Sách", title: "Sách hai", href: "/tri-tue-phat-phap/sach-hai", date: "", summary: "", image: null },
	],
};
const talk = (over: Partial<TalkCard> = {}): TalkCard => ({ slug: "bai-x", href: "/tri-tue-phat-phap/bai-x", title: "Bài X", kind: "Pháp âm", date: "2026-05-01", image: null, videoId: "", ...over });

test("trang chủ đề: một h1, các mục đúng thứ tự trong danh sách có thứ tự, không bịa phần giới thiệu khi admin chưa viết", () => {
	const html = renderToStaticMarkup(createElement(TopicPage, { topic }));
	assert.equal(html.match(/<h1/g)?.length, 1);
	assert.match(html, /<ol class="tt-sub-rows">/);
	const at = ["/bao-tuong/di-da", "/tri-tue-phat-phap/bai-mot", "/tri-tue-phat-phap/sach-hai"].map((href) => html.indexOf(`href="${href}"`));
	assert.ok(at.every((n, i) => n > 0 && (i === 0 || n > at[i - 1])));
	assert.match(html, /<time dateTime="2026-05-01">01\/05\/2026<\/time>/);
	assert.doesNotMatch(html, /tt-sub-lead/);
});

test("canonical, mô tả và dữ liệu có cấu trúc của chủ đề", () => {
	const meta = topicMetadata(topic);
	assert.equal(meta.alternates?.canonical, "https://www.tunglamhoaphuc.com/chu-de/niem-phat");
	assert.match(String(meta.description), /^3 bài viết/);
	const [list] = topicJsonLd(topic) as { numberOfItems: number; itemListElement: { url: string }[] }[];
	assert.equal(list.numberOfItems, 3);
	assert.equal(list.itemListElement[1].url, "https://www.tunglamhoaphuc.com/tri-tue-phat-phap/bai-mot");
});

test("/chu-de: gom theo nhóm, mỗi nhóm một h2, ghi số mục thật", () => {
	const open = (slug: string, group: string): OpenTopic => ({ slug, path: `/chu-de/${slug}`, title: slug, group, description: "", items: 4 });
	const html = renderToStaticMarkup(createElement(TopicsPage, { topics: [open("a", "Nhóm 1"), open("b", "Nhóm 1"), open("c", "")] }));
	assert.deepEqual([...html.matchAll(/<h2>([^<]+)<\/h2>/g)].map((m) => m[1]), ["Nhóm 1", "Chủ đề khác"]);
	assert.equal(html.match(/4 mục/g)?.length, 3);
});

test("cuối bài: không có pháp thoại hay chủ đề hợp thì ẩn phần đó, bốn trụ cột luôn có và đánh dấu mục đang xem", () => {
	const html = renderToStaticMarkup(createElement(EndBlock, { current: "/vu-tru-phat-giao" }));
	assert.doesNotMatch(html, /Pháp thoại liên quan|Chủ đề:/);
	for (const { path } of PILLARS) assert.ok(html.includes(`href="${path}"`));
	assert.equal(html.match(/aria-current/g)?.length, 1);
	assert.match(html, /<a[^>]*aria-current="true"[^>]*href="\/vu-tru-phat-giao"|<a[^>]*href="\/vu-tru-phat-giao"[^>]*aria-current="true"/);
});

test("cuối bài: video chỉ là nút bấm, chưa nạp gì của YouTube; pháp âm dẫn tới bài", () => {
	const html = renderToStaticMarkup(createElement(EndBlock, { current: "/tri-tue-phat-phap", topics: [topic], talks: [talk(), talk({ slug: "v", href: "/tri-tue-phat-phap/v", title: "Video V", kind: "Video", videoId: "abcdefghijk" })] }));
	assert.doesNotMatch(html, /youtube|iframe|abcdefghijk/);
	assert.match(html, /<button type="button" aria-label="Xem video: Video V"/);
	assert.match(html, /href="\/tri-tue-phat-phap\/bai-x"/);
	assert.match(html, /href="\/chu-de\/niem-phat"/);
});

const card: PostItem = { id: "p", imageUrl: "/anh-goc/media-tunglamhoaphuc/a.webp", category1: "Cộng tu", title: "Bài", publishedDate: "01/05/2026", viewsCount: 0, targetUrl: "/dong-chay-hoang-phap/bai" };
test("dấu chùa chỉ có khi bài đã gắn chùa, ở cả hai kiểu thẻ và ở Tin mới nhất", () => {
	for (const variant of ["golden", "portrait"] as const) {
		const plain = renderToStaticMarkup(createElement(PostCard, { post: card, variant }));
		assert.doesNotMatch(plain, /Quỳnh Nhai|Chùa /);
		const marked = renderToStaticMarkup(createElement(PostCard, { post: { ...card, templeMark: "Quỳnh Nhai" }, variant }));
		assert.equal(marked.match(/Quỳnh Nhai/g)?.length, 1);
		assert.equal(marked.replace(/<span class="pointer-events-none[^>]*><span class="sr-only">Chùa <\/span>Quỳnh Nhai<\/span>/, ""), plain, "ngoài dấu chùa, thẻ không đổi");
	}
	const news = { id: "n", category: "Cộng tu", title: "TIN", subtitle: "", imgUrl: "/anh-goc/media-tunglamhoaphuc/a.webp", targetUrl: "/x" };
	assert.doesNotMatch(renderToStaticMarkup(createElement(NewsSection, { items: [news] })), /Chùa /);
	assert.match(renderToStaticMarkup(createElement(NewsSection, { items: [{ ...news, templeMark: "Hòa Phúc" }] })), /Chùa <\/span>Hòa Phúc/);
});
