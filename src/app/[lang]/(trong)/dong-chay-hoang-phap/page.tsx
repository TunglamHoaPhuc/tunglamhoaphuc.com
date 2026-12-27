// Danh sách Dòng Chảy Hoằng Pháp của một bản dịch: cùng bộ đọc với trang tiếng Việt; các trang sau, danh mục và cách sắp xếp lấy qua
// /api/public/dong-chay kèm mã ngôn ngữ.
import type { Metadata } from "next";
import DongChayHoangPhapClient from "@/app/(public)/dong-chay-hoang-phap/DongChayHoangPhapClient";
import { dongChayPage } from "@/lib/dong-chay";
import { liveDongChayCategories } from "@/lib/dong-chay-categories";
import { translator } from "@/lib/ngon-ngu/chu";
import { articlesIn, categoriesIn } from "@/lib/ngon-ngu/dong-chay";
import { Hreflang, openCodes } from "@/lib/ngon-ngu/seo";
import { mustOpen, opened, translatedMetadata } from "@/lib/ngon-ngu/trang";
import { markTemples, templeMarks } from "@/lib/topics/source";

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
		title: t("Dòng Chảy Hoằng Pháp"),
		description: t("Tin hoạt động, khóa lễ, cộng tu và đại lễ tại Tùng Lâm Hòa Phúc."),
		path: "/dong-chay-hoang-phap",
		lang: at.lang,
		langs: await openCodes(),
	});
}

export default async function TranslatedDongChayPage({ params }: Props) {
	const { lang, strings } = await mustOpen((await params).lang, "/dong-chay-hoang-phap");
	const [first, categories, temples] = await Promise.all([dongChayPage({ page: 1 }), liveDongChayCategories(), templeMarks()]);
	const items = markTemples(await articlesIn(first.items, lang), temples);
	return (
		<>
			<Hreflang path="/dong-chay-hoang-phap" />
			<DongChayHoangPhapClient initial={{ ...first, items }} categories={categoriesIn(categories, strings)} />
		</>
	);
}
