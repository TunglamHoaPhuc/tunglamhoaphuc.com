// Trang Trí Tuệ Phật Pháp của một bản dịch: cùng mô hình với trang tiếng Việt, chữ thay bằng bản đã duyệt.
import type { Metadata } from "next";
import "@/features/tri-tue/tri-tue.css";
import { loadTriTuePage } from "@/features/tri-tue/source";
import { TriTuePage } from "@/features/tri-tue/TriTuePage";
import { translator } from "@/lib/ngon-ngu/chu";
import { Hreflang, openCodes } from "@/lib/ngon-ngu/seo";
import { mustOpen, opened, translatedMetadata } from "@/lib/ngon-ngu/trang";
import { triTueIn } from "@/lib/ngon-ngu/tri-tue";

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
		title: t("Trí Tuệ Phật Pháp"),
		description: t("Tổng hợp bài viết, câu chuyện, pháp âm & video lưu thông pháp bảo của Tùng Lâm Hòa Phúc."),
		path: "/tri-tue-phat-phap",
		lang: at.lang,
		langs: await openCodes(),
	});
}

export default async function TranslatedTriTuePage({ params }: Props) {
	const { lang, strings } = await mustOpen((await params).lang, "/tri-tue-phat-phap");
	return (
		<>
			<Hreflang path="/tri-tue-phat-phap" />
			<TriTuePage page={await triTueIn(await loadTriTuePage(), lang, strings)} t={translator(strings)} lang={lang} />
		</>
	);
}
