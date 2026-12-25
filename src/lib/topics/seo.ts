// RV-30.6: tiêu đề, mô tả và dữ liệu có cấu trúc của /chu-de và /chu-de/<chủ đề>. Mô tả lấy của admin, chưa có thì câu ghép từ số mục thật.
import type { Metadata } from "next";
import { absoluteUrl } from "@/lib/site-url";
import { ROOT_PATH, type TopicDetail } from "@/lib/topics/read";
import { breadcrumbJsonLd } from "@/lib/v3-jsonld";
import { pageMetadata } from "@/lib/v3-seo";

export const ROOT_TITLE = "Chủ đề";
export const ROOT_LEAD = "Bài viết, pháp thoại, bảo tượng và sách của Tùng Lâm Hòa Phúc, xếp theo chủ đề để tiện tìm đọc.";

export const rootMetadata = (): Metadata => pageMetadata({ title: ROOT_TITLE, description: ROOT_LEAD, path: ROOT_PATH });

export const topicMetadata = (topic: TopicDetail): Metadata =>
	pageMetadata({
		title: topic.title,
		description: topic.description || `${topic.items} bài viết, pháp thoại, bảo tượng và sách về chủ đề ${topic.title} tại Tùng Lâm Hòa Phúc.`,
		path: topic.path,
		image: topic.entries.find((entry) => entry.image)?.image?.src,
	});

export const rootJsonLd = (): object => breadcrumbJsonLd([{ name: ROOT_TITLE, path: ROOT_PATH }]);

export function topicJsonLd(topic: TopicDetail): object[] {
	return [
		{
			"@context": "https://schema.org",
			"@type": "ItemList",
			name: topic.title,
			url: absoluteUrl(topic.path),
			numberOfItems: topic.items,
			itemListElement: topic.entries.map((entry, i) => ({ "@type": "ListItem", position: i + 1, name: entry.title, url: absoluteUrl(entry.href) })),
		},
		breadcrumbJsonLd([{ name: ROOT_TITLE, path: ROOT_PATH }, { name: topic.title, path: topic.path }]),
	];
}
