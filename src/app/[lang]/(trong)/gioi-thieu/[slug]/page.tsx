// Một chủ đề Giới thiệu của một bản dịch: có bản dịch đã duyệt thì theo bố cục chung của các chủ đề, chưa có thì hiện bài tiếng Việt kèm dòng báo.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BaiDich } from "@/components/public/ngon-ngu/BaiDich";
import { GioiThieuDetailLayout } from "@/components/gioi-thieu/GioiThieuDetailLayout";
import { approvedArticles, languagesOf } from "@/lib/ngon-ngu/ban-dich";
import { topicIn } from "@/lib/ngon-ngu/khung";
import { Hreflang } from "@/lib/ngon-ngu/seo";
import { mustOpen, opened, translatedMetadata } from "@/lib/ngon-ngu/trang";
import { liveAbout } from "@/lib/v3-live";

export const revalidate = 30;

export async function generateStaticParams() {
	return [];
}

type Props = { params: Promise<{ lang: string; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
	const { lang: code, slug } = await params;
	const at = await opened(code);
	const topic = at && (await liveAbout()).find((item) => item.slug === slug);
	if (!at || !topic) return {};
	const article = (await approvedArticles("page", [topic.id], at.lang)).get(topic.id);
	return translatedMetadata({
		title: article ? article.seoTitle || article.title : topic.title,
		description: article ? article.seoDescription || article.summary : topic.overviewSummary,
		image: topic.heroBanner || topic.portraitImage,
		path: `/gioi-thieu/${topic.slug}`,
		lang: at.lang,
		langs: await languagesOf("page", topic.id),
	});
}

export default async function TranslatedTopicPage({ params }: Props) {
	const { lang: code, slug } = await params;
	const { lang } = await mustOpen(code, `/gioi-thieu/${slug}`);
	const topics = await liveAbout();
	const topic = topics.find((item) => item.slug === slug);
	if (!topic) redirect(`/gioi-thieu/${slug}`);
	const done = await approvedArticles("page", topics.map((item) => item.id), lang);
	const article = done.get(topic.id);
	if (!article) {
		return <BaiDich banner={topic.heroBanner || topic.portraitImage} bannerPosition={topic.heroBannerPosition} original={`/gioi-thieu/${topic.slug}`} translated={false} content={{ title: topic.title, subtitle: topic.subtitle, intro: topic.overviewSummary, html: topic.mainContentHtml }} />;
	}
	// Các chủ đề khác: chỉ những chủ đề cũng đã có bản dịch.
	const others = topics.flatMap((item) => {
		const other = item.id === topic.id ? undefined : done.get(item.id);
		return other ? [{ id: item.id, slug: item.slug, title: other.title, tag: other.kicker }] : [];
	});
	return (
		<>
			<Hreflang path={`/gioi-thieu/${topic.slug}`} item={{ kind: "page", id: topic.id }} />
			<GioiThieuDetailLayout detail={topicIn(topic, article)} others={others} slug={topic.slug} />
		</>
	);
}
