// Trang Giới thiệu của một bản dịch. Chủ đề chưa có bản dịch đã duyệt vẫn có thẻ, giữ chữ Việt.
import type { Metadata } from "next";
import { GioiThieuOverview } from "@/components/gioi-thieu/GioiThieuOverview";
import { approvedArticles } from "@/lib/ngon-ngu/ban-dich";
import { say, topicIn } from "@/lib/ngon-ngu/khung";
import { Hreflang, openCodes } from "@/lib/ngon-ngu/seo";
import { mustOpen, opened, translatedMetadata } from "@/lib/ngon-ngu/trang";
import { liveAbout } from "@/lib/v3-live";

export const revalidate = 60;

export async function generateStaticParams() {
	return [];
}

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
	const at = await opened((await params).lang);
	if (!at) return {};
	return translatedMetadata({
		title: say(at.strings, "Giới thiệu"),
		description: say(at.strings, "Chốn già lam thanh tịnh – Nơi hội tụ truyền thống truyền thừa, tâm nguyện độ sanh và tinh hoa văn hóa Phật giáo Việt Nam."),
		path: "/gioi-thieu",
		lang: at.lang,
		langs: await openCodes(),
	});
}

export default async function TranslatedAboutPage({ params }: Props) {
	const { lang, strings } = await mustOpen((await params).lang, "/gioi-thieu");
	const topics = await liveAbout();
	const done = await approvedArticles("page", topics.map((topic) => topic.id), lang);
	const list = topics.map((topic) => {
		const article = done.get(topic.id);
		return article ? { ...topicIn(topic, article), tag: article.kicker || say(strings, "Giới thiệu") } : { ...topic, lang: "vi" };
	});
	return (
		<>
			<Hreflang path="/gioi-thieu" />
			<GioiThieuOverview list={list} t={(source) => say(strings, source)} base={`/${lang}/gioi-thieu`} />
		</>
	);
}
