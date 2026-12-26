// Triển lãm Văn hóa Việt Nam ở một bản dịch: nằm ngoài (trong) vì trang này không có đầu trang và chân trang chung. Nút và nhãn đổi theo
// LangProvider của app/[lang]/layout.tsx; bài viết trong data.ts vẫn là chữ Việt (lang="vi").
import type { Metadata } from "next";
import VanHoaVietNamPage from "@/app/(van-hoa)/van-hoa-viet-nam/page";
import { say } from "@/lib/ngon-ngu/khung";
import { openCodes } from "@/lib/ngon-ngu/seo";
import { mustOpen, opened, translatedMetadata } from "@/lib/ngon-ngu/trang";
import { vhShareImage } from "@/components/van-hoa-viet-nam/image";

export const revalidate = 60;

export async function generateStaticParams() {
	return [];
}

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
	const at = await opened((await params).lang);
	if (!at) return {};
	return translatedMetadata({
		title: say(at.strings, "Văn Hóa Việt"),
		description: say(at.strings, "Hành trình 2.000 năm Phật giáo đồng hành cùng văn hóa Việt Nam qua 52 khung hình hiện vật Bảo tàng Tùng Lâm Hòa Phúc, nhân Ngày Văn hóa Việt Nam 24/11."),
		image: vhShareImage("/anh-goc/media-tunglamhoaphuc/tunglamhoaphuc2/11-van-hoa-viet-nam/van-hoa-soi-duong-minh-hoa.webp"),
		path: "/van-hoa-viet-nam",
		lang: at.lang,
		langs: await openCodes(),
	});
}

export default async function Page({ params }: Props) {
	await mustOpen((await params).lang, "/van-hoa-viet-nam");
	return <VanHoaVietNamPage />;
}
