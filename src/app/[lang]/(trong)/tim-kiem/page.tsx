// Trang tìm kiếm của một bản dịch. Như trang tiếng Việt: dựng theo từ khóa ở mỗi lượt xem và không để máy tìm kiếm lập chỉ mục, nên không có hreflang.
import type { Metadata } from "next";
import SearchView from "@/app/(public)/tim-kiem/SearchView";
import { translator } from "@/lib/ngon-ngu/chu";
import { resultsIn } from "@/lib/ngon-ngu/tim-kiem";
import { mustOpen, opened } from "@/lib/ngon-ngu/trang";
import { getSettings } from "@/lib/tlhp-site/siteData";
import { assistantSettings } from "@/lib/tro-ly/settings";
import { readSearchQuery } from "@/lib/v3-search";
import { searchSite } from "@/lib/v3-search-site";

type Props = { params: Promise<{ lang: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
	const at = await opened((await params).lang);
	if (!at) return {};
	const t = translator(at.strings);
	return { title: `${t("Tìm kiếm")} – ${t("Tùng Lâm Hòa Phúc")}`, robots: { index: false, follow: true } };
}

export default async function TranslatedSearchPage({ params, searchParams }: Props) {
	const { lang, strings } = await mustOpen((await params).lang, "/tim-kiem");
	const sent = await searchParams;
	const query = readSearchQuery(sent);
	const [found, settings] = await Promise.all([query.q ? searchSite(query.q) : [], getSettings().catch(() => ({}))]);
	return <SearchView query={query} results={await resultsIn(found, query, lang)} assistant={assistantSettings(settings).on ? { auto: sent.hoi === "1" } : null} t={translator(strings)} lang={lang} />;
}
