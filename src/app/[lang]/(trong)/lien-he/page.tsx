// Trang Liên hệ của một bản dịch, từ cùng `site.info` của admin; ô chưa có bản dịch đã duyệt thì không hiện.
import type { Metadata } from "next";
import ContactView from "@/app/(public)/lien-he/ContactView";
import { translator } from "@/lib/ngon-ngu/chu";
import { contactIn } from "@/lib/ngon-ngu/lien-he";
import { Hreflang, openCodes } from "@/lib/ngon-ngu/seo";
import { mustOpen, opened, translatedMetadata } from "@/lib/ngon-ngu/trang";
import { getSettings, siteDataFailed } from "@/lib/tlhp-site/siteData";

export const revalidate = 60;

export async function generateStaticParams() {
	return [];
}

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
	const at = await opened((await params).lang);
	if (!at) return {};
	const t = translator(at.strings);
	return translatedMetadata({
		title: t("Liên hệ"),
		description: t("Địa chỉ, số điện thoại và giờ mở cửa của {name}.", { name: t("Tùng Lâm Hòa Phúc") }),
		path: "/lien-he",
		lang: at.lang,
		langs: await openCodes(),
	});
}

export default async function TranslatedContactPage({ params }: Props) {
	const { lang, strings } = await mustOpen((await params).lang, "/lien-he");
	const failed = await siteDataFailed();
	return (
		<>
			<Hreflang path="/lien-he" />
			<ContactView data={contactIn(failed ? {} : await getSettings(), failed, strings)} t={translator(strings)} lang={lang} />
		</>
	);
}
