// Vũ Trụ Phật Giáo ở một bản dịch. Chính trang tiếng Việt, đọc cùng dữ liệu; chữ khung đổi theo LangProvider của app/[lang]/layout.tsx.
// Tên và lời giới thiệu các khu vực chưa có bản dịch nên vẫn là chữ Việt (lang="vi").
import type { Metadata } from "next";
import VuTruPhatGiaoPage from "@/app/(public)/vu-tru-phat-giao/page";
import { say } from "@/lib/ngon-ngu/khung";
import { openCodes } from "@/lib/ngon-ngu/seo";
import { mustOpen, opened, translatedMetadata } from "@/lib/ngon-ngu/trang";

export const revalidate = 60;

export async function generateStaticParams() {
	return [];
}

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
	const at = await opened((await params).lang);
	if (!at) return {};
	return translatedMetadata({
		title: say(at.strings, "Vũ Trụ Phật Giáo"),
		description: say(at.strings, "Sơ đồ không gian kiến trúc & hệ thống tự viện Tùng Lâm Hòa Phúc."),
		path: "/vu-tru-phat-giao",
		lang: at.lang,
		langs: await openCodes(),
	});
}

export default async function Page({ params }: Props) {
	await mustOpen((await params).lang, "/vu-tru-phat-giao");
	return <VuTruPhatGiaoPage />;
}
