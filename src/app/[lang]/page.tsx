// Trang chủ của một bản dịch: cùng các bộ đọc với trang chủ tiếng Việt, chữ lấy từ bộ chữ đã duyệt. Khối Lời Thầy, thông báo đầu trang và
// các khung đầu trang tự động là chữ Việt do admin nhập nên không có ở đây.
import type { Metadata } from "next";
import HomeClient from "@/app/HomeClient";
import { cardsIn, heroIn, say, welcomeIn } from "@/lib/ngon-ngu/khung";
import { Hreflang, openCodes } from "@/lib/ngon-ngu/seo";
import { mustOpen, opened, translatedMetadata } from "@/lib/ngon-ngu/trang";
import { getSettings } from "@/lib/tlhp-site/siteData";
import { siteDb } from "@/lib/v3-db";
import { dharmaTilesFrom, loadDharmaFeatured } from "@/lib/v3-dharma";
import { homeGallery, readFeaturedAreaIds } from "@/lib/v3-home";
import { loadHomeNews } from "@/lib/v3-home-news";
import { liveAreas } from "@/lib/v3-live";
import { liveStatueRecords } from "@/lib/v3-statues";

export const revalidate = 60;

export async function generateStaticParams() {
	return [];
}

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
	const at = await opened((await params).lang);
	if (!at) return {};
	return translatedMetadata({
		title: say(at.strings, "Tùng Lâm Hòa Phúc – Nơi để trở về – Chốn thiêng bình yên"),
		description: say(at.strings, "Kênh thông tin chính thức của Chùa Tùng Lâm Hòa Phúc - Lịch tu học, lễ hội, bài giảng Phật pháp và hoạt động Phật sự."),
		path: "/",
		lang: at.lang,
		langs: await openCodes(),
	});
}

export default async function TranslatedHome({ params }: Props) {
	const { lang, strings } = await mustOpen((await params).lang);
	const quiet = <V,>(what: string, value: Promise<V>) =>
		value.catch((error: unknown) => {
			console.error(`[ngon-ngu] trang chủ: không đọc được ${what}`, error);
			return null;
		});
	const settings = (await quiet("cấu hình", getSettings())) ?? {};
	const [areas, statues, db, dharma, news, welcome] = await Promise.all([liveAreas(), liveStatueRecords(), siteDb(), quiet("Dấu ấn hoằng pháp", loadDharmaFeatured()), quiet("Tin mới nhất", loadHomeNews()), quiet("Lời chào", welcomeIn(settings, lang, strings))]);
	const cards = await cardsIn(news, dharmaTilesFrom(dharma), lang, strings);
	const featuredIds = db ? await readFeaturedAreaIds(db) : [];
	return (
		<>
			<Hreflang path="/" />
			<HomeClient gallery={homeGallery(areas, statues, featuredIds)} hero={heroIn(settings, strings)} dharma={cards.posts} welcome={welcome} quotes={null} news={cards.news} />
		</>
	);
}
