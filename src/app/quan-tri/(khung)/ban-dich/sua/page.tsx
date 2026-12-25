import type { Metadata } from "next";
import { Suspense } from "react";
import { TranslationEditor } from "@/components/admin/translations/TranslationEditor";

export const metadata: Metadata = { title: "Soạn bản dịch" };

export default function TranslationEditorPage() {
	return (
		<Suspense>
			<TranslationEditor />
		</Suspense>
	);
}
