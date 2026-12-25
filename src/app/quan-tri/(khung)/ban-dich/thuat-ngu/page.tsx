import type { Metadata } from "next";
import { TermTable } from "@/components/admin/translations/TermTable";

export const metadata: Metadata = { title: "Bảng thuật ngữ" };

export default function TermTablePage() {
	return <TermTable />;
}
