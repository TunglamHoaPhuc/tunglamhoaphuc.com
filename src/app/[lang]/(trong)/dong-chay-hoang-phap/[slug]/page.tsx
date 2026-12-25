// Một bài Dòng chảy hoằng pháp ở địa chỉ của bản dịch.
import { PostPage, postPageMetadata } from "@/lib/ngon-ngu/trang";

export const revalidate = 30;

export async function generateStaticParams() {
	return [];
}

type Props = { params: Promise<{ lang: string; slug: string }> };

export const generateMetadata = ({ params }: Props) => postPageMetadata(params, "dong-chay-hoang-phap");

export default function TranslatedPostPage({ params }: Props) {
	return <PostPage params={params} section="dong-chay-hoang-phap" />;
}
