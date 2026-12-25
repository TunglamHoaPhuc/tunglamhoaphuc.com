"use client";

import { useId, useState } from "react";
import type { FilterOptions } from "@/admin/media/filters";
import { api } from "../api";
import { KIND_LABELS, SECTION_LABELS } from "../taxonomy/types";
import { Alert } from "../ui";
import { useLoader } from "./imageTools";
import { activeFilters, NO_FILTERS, type MediaFilters } from "./mediaFilters";
import { MonthOptions } from "./MonthOptions";

const groupLabel = (kind: string, section: string) => (section ? (SECTION_LABELS[section] ?? section) : (KIND_LABELS[kind] ?? kind));

/** The filters the library page and the picture picker share: year, month, category, occasion, name of the article or event, ★. */
export function MediaFilterBar({ value, onChange, defaultOpen = false, refresh = 0 }: { value: MediaFilters; onChange: (next: MediaFilters) => void; defaultOpen?: boolean; /** Another number: the pictures have changed, the years are asked for again. */ refresh?: number }) {
	const id = useId();
	const [open, setOpen] = useState(defaultOpen);
	const count = activeFilters(value);
	return (
		<div className="tq-kho-filter">
			<div className="tq-actions">
				<button type="button" className="tq-btn tq-btn--secondary tq-btn--small" aria-expanded={open} aria-controls={open ? `${id}-fields` : undefined} onClick={() => setOpen((v) => !v)}>
					{open ? "Thu gọn bộ lọc" : "Mở bộ lọc"}
					{count ? ` (đang lọc ${count})` : ""}
				</button>
				{count ? (
					<button type="button" className="tq-btn tq-btn--link tq-btn--small" onClick={() => onChange(NO_FILTERS)}>
						Xóa bộ lọc
					</button>
				) : null}
			</div>
			{open ? <Fields id={id} value={value} onChange={onChange} refresh={refresh} /> : null}
		</div>
	);
}

function Fields({ id, value, onChange, refresh }: { id: string; value: MediaFilters; onChange: (next: MediaFilters) => void; refresh: number }) {
	const { data, error, reload } = useLoader(() => api<FilterOptions>("GET", "media/filters"), `filters-${refresh}`);
	const set = (change: Partial<MediaFilters>) => onChange({ ...value, ...change });
	const groups = new Map<string, FilterOptions["categories"]>();
	for (const row of data?.categories ?? []) {
		const label = groupLabel(row.kind, row.section);
		groups.set(label, [...(groups.get(label) ?? []), row]);
	}
	return (
		<div id={`${id}-fields`} className="tq-kho-fields" role="group" aria-label="Bộ lọc ảnh">
			{error ? (
				<div className="tq-kho-wide">
					<Alert kind="error">Không tải được danh sách để lọc: {error}</Alert>
					<button type="button" className="tq-btn tq-btn--secondary tq-btn--small" onClick={reload}>
						Thử lại
					</button>
				</div>
			) : null}
			<div className="tq-field">
				<label htmlFor={`${id}-year`} className="tq-label">Năm</label>
				<select id={`${id}-year`} className="tq-input" value={value.year} onChange={(e) => set({ year: e.target.value })}>
					<option value="">Mọi năm</option>
					{(data?.years ?? (value.year ? [value.year] : [])).map((year) => (
						<option key={year} value={year}>
							{year}
						</option>
					))}
				</select>
			</div>
			<div className="tq-field">
				<label htmlFor={`${id}-month`} className="tq-label">Tháng</label>
				<select id={`${id}-month`} className="tq-input" value={value.month} onChange={(e) => set({ month: e.target.value })}>
					<option value="">Mọi tháng</option>
					<MonthOptions />
				</select>
			</div>
			<div className="tq-field">
				<label htmlFor={`${id}-category`} className="tq-label">Chuyên mục</label>
				<select id={`${id}-category`} className="tq-input" value={value.categoryId} onChange={(e) => set({ categoryId: e.target.value })}>
					<option value="">Mọi chuyên mục</option>
					{[...groups].map(([label, rows]) => (
						<optgroup key={label} label={label}>
							{rows.map((row) => (
								<option key={row.id} value={row.id}>
									{row.name}
								</option>
							))}
						</optgroup>
					))}
				</select>
			</div>
			<div className="tq-field">
				<label htmlFor={`${id}-series`} className="tq-label">Dòng sự kiện</label>
				<select id={`${id}-series`} className="tq-input" value={value.seriesId} disabled={data?.series.length === 0} onChange={(e) => set({ seriesId: e.target.value })}>
					<option value="">{data?.series.length === 0 ? "Chưa có" : "Mọi dòng sự kiện"}</option>
					{data?.series.map((row) => (
						<option key={row.id} value={row.id}>
							{row.title}
						</option>
					))}
				</select>
			</div>
			<div className="tq-field">
				<label htmlFor={`${id}-title`} className="tq-label">Tên bài hoặc sự kiện</label>
				<input id={`${id}-title`} type="search" className="tq-input" value={value.title} maxLength={120} autoComplete="off" placeholder="Vu Lan 2025…" onChange={(e) => set({ title: e.target.value })} />
			</div>
			<label className="tq-check tq-kho-check">
				<input type="checkbox" checked={value.starred} onChange={(e) => set({ starred: e.target.checked })} /> Chỉ ảnh đẹp ★
			</label>
		</div>
	);
}
