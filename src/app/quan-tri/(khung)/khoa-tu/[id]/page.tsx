import type { Metadata } from "next";
import { SeriesEditor } from "@/components/admin/event-series/SeriesEditor";

export const metadata: Metadata = { title: "Dòng sự kiện" };

export default async function EventSeriesDetailPage({ params }: { params: Promise<{ id: string }> }) {
	const { id } = await params;
	return <SeriesEditor key={id} id={id} />;
}
