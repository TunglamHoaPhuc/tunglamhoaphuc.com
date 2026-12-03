"use client";

import { useParams } from "next/navigation";
import { SeriesEditor } from "@/components/admin/tri-tue/SeriesEditor";

export default function SeriesPage() {
	const params = useParams<{ id: string }>();
	const id = Array.isArray(params.id) ? params.id[0] : params.id;
	return <SeriesEditor key={id} id={id} />;
}
