"use client";

import { LANG_NAMES, LANGS, type Lang } from "@/libs/translations/interface";
import { Badge, Button } from "../ui";

export type State = "none" | "draft" | "approved" | "approved-draft";
/** The languages by their Vietnamese names, for the people who work here. */
export const LANG_LABELS: Record<Lang, string> = { en: "Tiếng Anh", zh: "Tiếng Trung", ja: "Tiếng Nhật", bo: "Tiếng Tạng" };
export const HTML_LANG: Record<Lang, string> = { en: "en", zh: "zh-Hans", ja: "ja", bo: "bo" };

export function StateBadge({ state }: { state: State }) {
	if (state === "approved") return <Badge tone="ok">Đã duyệt</Badge>;
	if (state === "approved-draft") return <Badge tone="warn">Đã duyệt, có bản nháp mới</Badge>;
	if (state === "draft") return <Badge tone="warn">Bản nháp, chờ duyệt</Badge>;
	return <Badge>Chưa dịch</Badge>;
}

export function LangPicker({ value, onPick }: { value: Lang; onPick: (lang: Lang) => void }) {
	return (
		<div className="tq-bd-langs" role="group" aria-label="Ngôn ngữ đang làm">
			{LANGS.map((lang) => (
				<Button key={lang} variant="secondary" aria-pressed={lang === value} onClick={() => onPick(lang)}>
					{LANG_LABELS[lang]}&nbsp;<span lang={HTML_LANG[lang]}>({LANG_NAMES[lang]})</span>
				</Button>
			))}
		</div>
	);
}

export const editorHref = (kind: string, id: string, lang: Lang) => `/quan-tri/ban-dich/sua?${new URLSearchParams({ loai: kind, muc: id, "ngon-ngu": lang })}`;
