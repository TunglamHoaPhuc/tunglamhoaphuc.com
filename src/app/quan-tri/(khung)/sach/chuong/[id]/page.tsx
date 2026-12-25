import type { Metadata } from "next";
import { ChapterEditor } from "@/components/admin/books/ChapterEditor";

export const metadata: Metadata = { title: "Chương sách" };

export default async function BookChapterPage({ params }: { params: Promise<{ id: string }> }) {
	const { id } = await params;
	return <ChapterEditor key={id} id={id} />;
}
