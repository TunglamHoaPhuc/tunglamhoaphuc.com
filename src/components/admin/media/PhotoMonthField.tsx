"use client";

import { useId } from "react";
import { MonthOptions } from "./MonthOptions";

/** The month of a picture as two fields. */
export type MonthDraft = { month: string; year: string };

export const draftOf = (photoMonth: string | null): MonthDraft => ({ year: photoMonth?.slice(0, 4) ?? "", month: photoMonth?.slice(5) ?? "" });
/** What to save: null for "unknown", or a message when only half of it is filled. */
export function readDraft({ month, year }: MonthDraft): { value: string | null } | { error: string } {
	if (!month && !year.trim()) return { value: null };
	if (!month || !/^(?:19|20)\d{2}$/.test(year.trim())) return { error: "Chọn tháng và nhập năm gồm bốn chữ số, hoặc để trống cả hai." };
	return { value: `${year.trim()}-${month}` };
}

export function PhotoMonthField({ value, onChange, error }: { value: MonthDraft; onChange: (next: MonthDraft) => void; error?: string }) {
	const id = useId();
	const described = { "aria-invalid": error ? (true as const) : undefined, "aria-describedby": `${id}-note` };
	return (
		<fieldset className="tq-field tq-kho-month">
			<legend className="tq-label">Tháng ảnh</legend>
			<div>
				<select aria-label="Tháng của ảnh" className="tq-input" value={value.month} onChange={(e) => onChange({ ...value, month: e.target.value })} {...described}>
					<option value="">Chưa rõ tháng</option>
					<MonthOptions />
				</select>
				<input aria-label="Năm của ảnh" className="tq-input" inputMode="numeric" autoComplete="off" maxLength={4} placeholder="Năm" value={value.year} onChange={(e) => onChange({ ...value, year: e.target.value })} {...described} />
			</div>
			<p id={`${id}-note`} className={error ? "tq-field-error" : "tq-hint"}>{error || "Dùng để lọc và sắp xếp ảnh theo năm, tháng."}</p>
		</fieldset>
	);
}
