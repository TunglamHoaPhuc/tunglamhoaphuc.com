// Tông Chỉ Tu Học ở một bản dịch. Chính trang tiếng Việt, đọc cùng dữ liệu; chữ khung đổi theo LangProvider của app/[lang]/layout.tsx.
// Lời mở đầu, tên nhóm và tên bài chưa có bản dịch nên vẫn là chữ Việt (lang="vi").
import type { Metadata } from "next";
import TongChiTuHocPage from "@/app/(public)/tong-chi-tu-hoc/page";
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
		title: say(at.strings, "Tông Chỉ Tu Học"),
		description: say(at.strings, "Tông chỉ tu học tại Tùng Lâm Hòa Phúc được hình thành trên nền tảng kế thừa tông phong của chư Tổ, với mong muốn xây dựng một lộ trình tu học rõ ràng, nhất quán và phù hợp cho mọi người phát tâm học Phật."),
		path: "/tong-chi-tu-hoc",
		lang: at.lang,
		langs: await openCodes(),
	});
}

export default async function Page({ params }: Props) {
	await mustOpen((await params).lang, "/tong-chi-tu-hoc");
	return <TongChiTuHocPage />;
}
