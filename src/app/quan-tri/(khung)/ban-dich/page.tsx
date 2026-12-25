import type { Metadata } from "next";
import { Suspense } from "react";
import { TranslationHome } from "@/components/admin/translations/TranslationHome";

export const metadata: Metadata = { title: "Bản dịch" };

export default function TranslationHomePage() {
	return (
		<Suspense>
			<TranslationHome />
		</Suspense>
	);
}
