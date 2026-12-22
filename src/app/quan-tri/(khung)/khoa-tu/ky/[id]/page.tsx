import type { Metadata } from "next";
import { InstanceEditor } from "@/components/admin/event-series/InstanceEditor";

export const metadata: Metadata = { title: "Soạn kỳ" };

export default async function EventInstancePage({ params }: { params: Promise<{ id: string }> }) {
	const { id } = await params;
	return <InstanceEditor key={id} id={id} />;
}
