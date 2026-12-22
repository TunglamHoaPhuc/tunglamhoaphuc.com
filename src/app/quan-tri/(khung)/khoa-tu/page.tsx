import type { Metadata } from "next";
import { SeriesList } from "@/components/admin/event-series/SeriesList";

export const metadata: Metadata = { title: "Dòng sự kiện và khóa tu" };

export default function EventSeriesPage() {
	return <SeriesList />;
}
