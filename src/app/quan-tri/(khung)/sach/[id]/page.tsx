import type { Metadata } from "next";
import { BookEditor } from "@/components/admin/books/BookEditor";

export const metadata: Metadata = { title: "Sách" };

export default async function BookPage({ params }: { params: Promise<{ id: string }> }) {
	const { id } = await params;
	return <BookEditor key={id} id={id} />;
}
