// Bảo Tượng Phật Giáo ở một bản dịch. Chính trang tiếng Việt, đọc cùng dữ liệu; chữ khung đổi theo LangProvider của app/[lang]/layout.tsx.
// Tên tượng, chúng hội và khu vực chưa có bản dịch nên vẫn là chữ Việt (lang="vi").
import type { Metadata } from "next";
import BaoTuongPhatGiaoPage from "@/app/(public)/bao-tuong-phat-giao/page";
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
		title: say(at.strings, "Bảo Tượng Phật Giáo"),
		description: say(at.strings, "Hệ thống tượng pháp dát vàng, sơn son thếp vàng tôn thờ tại Tùng Lâm Hòa Phúc."),
		path: "/bao-tuong-phat-giao",
		lang: at.lang,
		langs: await openCodes(),
	});
}

export default async function Page({ params }: Props) {
	await mustOpen((await params).lang, "/bao-tuong-phat-giao");
	return <BaoTuongPhatGiaoPage />;
}
