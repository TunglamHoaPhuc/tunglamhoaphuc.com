// Trang một bộ bài của Trí Tuệ Phật Pháp: tên, mô tả, ảnh bìa và các phần theo thứ tự. Bộ không có, chưa xuất bản hay không còn
// phần nào hiển thị: 404. Không đọc searchParams nên được lưu đệm.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SeriesPage, seriesMetadata } from "@/features/tri-tue-sub/pages";
import { seriesDetail, subRepo } from "@/features/tri-tue-sub/source";

export const revalidate = 30;

export async function generateStaticParams() {
	return [];
}

const slugOf = async (params: Promise<{ slug: string }>) => {
	const raw = (await params).slug;
	try {
		return decodeURIComponent(raw);
	} catch {
		return raw;
	}
};

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
	const series = await seriesDetail(await subRepo(), await slugOf(params));
	return series ? seriesMetadata(series) : {};
}

export default async function SeriesRoute({ params }: { params: Promise<{ slug: string }> }) {
	const series = await seriesDetail(await subRepo(), await slugOf(params));
	if (!series) notFound();
	return <SeriesPage series={series} />;
}
