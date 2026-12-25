import type { Metadata } from "next";
import { BookList } from "@/components/admin/books/BookList";

export const metadata: Metadata = { title: "Sách" };

export default function BooksPage() {
	return <BookList />;
}
