"use client";

import { useState } from "react";
import type { InterfaceDoc } from "@/admin/translations/documents";
import type { InterfaceSource } from "@/admin/translations/source";
import { samePlaceholders, type Lang } from "@/libs/translations/interface";
import { Badge, Field } from "../ui";
import { HTML_LANG, LANG_LABELS } from "./kit";

type Props = { source: InterfaceSource; doc: InterfaceDoc; lang: Lang; readOnly: boolean; onChange: (doc: InterfaceDoc) => void };

export function InterfaceFields({ source, doc, lang, readOnly, onChange }: Props) {
	const [onlyOpen, setOnlyOpen] = useState(false);
	/** Decided when the filter is switched on, so a row does not vanish while somebody types in it. */
	const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
	const wrong = (key: string, max: number | null): string | undefined => {
		const value = doc.strings[key] ?? "";
		if (!value.trim()) return undefined;
		if (!samePlaceholders(key, value)) return "Giữ nguyên các phần trong ngoặc nhọn như bản gốc, ví dụ {name}.";
		return max !== null && value.length > max ? `Tối đa ${max} ký tự, đang có ${value.length}.` : undefined;
	};
	const pending = (key: string, max: number | null) => !doc.strings[key]?.trim() || !!wrong(key, max) || doc.unsure.includes(key);
	return (
		<section className="tq-panel" aria-label="Chữ giao diện">
			<label className="tq-bd-check">
				<input
					type="checkbox"
					checked={onlyOpen}
					onChange={(event) => {
						setOnlyOpen(event.target.checked);
						setOpen(new Set(source.groups.flatMap((group) => group.items.filter((item) => pending(item.source, item.max)).map((item) => item.source))));
					}}
				/>
				Chỉ hiện chữ còn trống, sai hoặc chưa chắc
			</label>
			{source.groups.map((group) => {
				const items = onlyOpen ? group.items.filter((item) => open.has(item.source)) : group.items;
				const left = group.items.filter((item) => pending(item.source, item.max)).length;
				if (!items.length) return null;
				return (
					<details key={group.label} className="tq-bd-group" open>
						<summary>
							{group.label} {left ? <Badge tone="warn">Còn {left} chữ</Badge> : <Badge tone="ok">Đủ</Badge>}
						</summary>
						{items.map(({ source: key, max }) => (
							<div key={key} className="tq-bd-pair">
								<p className="tq-bd-source" lang="vi">
									{key}
								</p>
								<div>
									<Field label={LANG_LABELS[lang]} error={wrong(key, max)}>
										{(a11y) => (
											<textarea
												className="tq-input"
												lang={HTML_LANG[lang]}
												rows={key.length > 70 ? 3 : 1}
												readOnly={readOnly}
												{...a11y}
												aria-label={`${LANG_LABELS[lang]}: ${key}`}
												value={doc.strings[key] ?? ""}
												onChange={(event) => onChange({ ...doc, strings: { ...doc.strings, [key]: event.target.value } })}
											/>
										)}
									</Field>
									{doc.strings[key]?.trim() ? (
										<label className="tq-bd-check">
											<input type="checkbox" disabled={readOnly} checked={doc.unsure.includes(key)} aria-label={`Chưa chắc: ${key}`} onChange={(event) => onChange({ ...doc, unsure: event.target.checked ? [...doc.unsure, key] : doc.unsure.filter((item) => item !== key) })} />
											Chưa chắc, cần người hiệu đính xem
										</label>
									) : null}
								</div>
							</div>
						))}
					</details>
				);
			})}
		</section>
	);
}
