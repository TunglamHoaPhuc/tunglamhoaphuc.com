"use client";

import { useParams } from "next/navigation";
import { TopicEditor } from "@/components/admin/topics/TopicEditor";

export default function TopicPage() {
	const params = useParams<{ id: string }>();
	const id = decodeURIComponent(Array.isArray(params.id) ? params.id[0] : params.id);
	return <TopicEditor key={id} id={id} />;
}
