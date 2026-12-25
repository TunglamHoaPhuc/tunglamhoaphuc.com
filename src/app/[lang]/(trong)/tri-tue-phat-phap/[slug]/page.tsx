// Một bài Trí Tuệ Phật Pháp ở địa chỉ của bản dịch. Chuyên mục và sách chưa có bản dịch: về trang chủ của ngôn ngữ đó.
import { redirect } from "next/navigation";
import { findSubCategory } from "@/features/tri-tue-sub/query";
import { subRepo } from "@/features/tri-tue-sub/source";
import { openBook } from "@/lib/books/source";
import { opened, PostPage, postPageMetadata } from "@/lib/ngon-ngu/trang";
import { livePost } from "@/lib/v3-live";

export const revalidate = 30;

export async function generateStaticParams() {
	return [];
}

type Props = { params: Promise<{ lang: string; slug: string }> };

export const generateMetadata = ({ params }: Props) => postPageMetadata(params, "tri-tue-phat-phap");

export default async function TranslatedPostPage({ params }: Props) {
	const { lang, slug } = await params;
	const category = await findSubCategory(await subRepo(), slug);
	const book = !category && !(await livePost(slug, "tri-tue-phat-phap")) && (await openBook(slug));
	if ((category || book) && (await opened(lang))) redirect(`/${lang}`);
	return <PostPage params={params} section="tri-tue-phat-phap" />;
}
