"use client";

// Pins of a block: the chosen items (up/down, remove) and a search that lists posts or series to add.
import { useEffect, useId, useState } from "react";
import type { Pin } from "@/libs/triTueSettings";
import { api } from "../api";
import { useDebounced } from "../media/imageTools";
import { moved, MoveButtons } from "../special/kit";
import { Badge, Button, errorText, Pager, TextField } from "../ui";
import { addPin, KIND_LABELS, pinKey, pinName, rowsOf } from "./logic";

const PAGE_SIZE = 10;

export type PinOption = { type: "post" | "series"; id: string; title: string; kind?: string; date?: string };

export function PinPicker({ label, pins, max, titles, onChange, onTitle, disabled }: { label: string; pins: Pin[]; max: number; titles: Record<string, string>; onChange: (pins: Pin[]) => void; onTitle: (key: string, title: string) => void; disabled?: boolean }) {
	const [type, setType] = useState<"post" | "series">("post");
	const [q, setQ] = useState("");
	const search = useDebounced(q.trim(), 300);
	const [found, setFound] = useState<{ key: string; rows: PinOption[]; error: string } | null>(null);
	const id = useId();
	const key = `${type}|${search}`;
	// The page number belongs to one search: a new search starts again at page 1.
	const [paging, setPaging] = useState({ key: "", page: 1 });
	const page = paging.key === key ? paging.page : 1;

	useEffect(() => {
		if (disabled) return;
		let alive = true;
		api<unknown>("GET", `tri-tue/pin-options?${new URLSearchParams({ q: search, type })}`)
			.then((data) => alive && setFound({ key, rows: rowsOf<PinOption>(data, "items"), error: "" }))
			.catch((caught) => alive && setFound({ key, rows: [], error: errorText(caught) }));
		return () => {
			alive = false;
		};
	}, [key, search, type, disabled]);

	const current = found?.key === key ? found : null;
	const full = pins.length >= max;
	const all = current?.rows ?? [];
	const shown = all.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
	return (
		<fieldset className="tq-tt-pins" style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }} disabled={disabled}>
			<legend className="tq-label">
				{label} ({pins.length}/{max})
			</legend>
			{pins.length === 0 ? <p className="tq-hint">Chưa ghim mục nào.</p> : null}
			<ol className="tq-tt-list">
				{pins.map((pin, index) => (
					<li key={pinKey(pin)} className="tq-tt-row">
						<span className="tq-tt-row-text">
							<Badge>{pin.type === "series" ? "Bộ" : "Bài"}</Badge> {pinName(pin, titles)}
						</span>
						<span className="tq-actions" style={{ flexWrap: "nowrap" }}>
							<MoveButtons index={index} length={pins.length} label={`mục ghim ${index + 1}`} onMove={(to) => onChange(moved(pins, index, to))} />
							<Button variant="secondary" onClick={() => onChange(pins.filter((_, at) => at !== index))} aria-label={`Bỏ ghim ${pinName(pin, titles)}`}>
								Bỏ ghim
							</Button>
						</span>
					</li>
				))}
			</ol>
			{full ? (
				<p className="tq-hint">Đã đủ {max} mục ghim. Bỏ một mục để thêm mục khác.</p>
			) : (
				<div className="tq-tt-search" role="search" aria-label={`Tìm mục để ghim: ${label}`}>
					<div className="tq-field">
						<label className="tq-label" htmlFor={`${id}-type`}>
							Loại mục
						</label>
						<select id={`${id}-type`} className="tq-input" value={type} onChange={(e) => setType(e.target.value as "post" | "series")}>
							<option value="post">Bài viết</option>
							<option value="series">Bộ bài</option>
						</select>
					</div>
					<TextField label="Tìm theo tên" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Gõ một phần tên" />
					{current?.error ? <p className="tq-field-error">{current.error}</p> : null}
					{!current ? <p className="tq-hint" role="status">Đang tìm…</p> : null}
					{current && !current.error && all.length > 0 ? <p className="tq-hint" role="status">Tìm thấy {all.length} mục.</p> : null}
					{current && !current.error && current.rows.length === 0 ? <p className="tq-hint">Không có mục nào khớp.</p> : null}
					<ul className="tq-tt-list" aria-label="Kết quả tìm">
						{shown.map((row) => {
							const already = pins.some((pin) => pin.type === row.type && pin.id === row.id);
							return (
								<li key={`${row.type}:${row.id}`} className="tq-tt-row">
									<span className="tq-tt-row-text">
										{row.title}
										<span className="tq-muted"> · {row.type === "series" ? "Bộ bài" : (KIND_LABELS[row.kind ?? ""] ?? "Bài")}{row.date ? ` · ${row.date.slice(0, 10)}` : ""}</span>
									</span>
									<Button
										variant="secondary"
										disabled={already}
										aria-label={already ? `${row.title} đã ghim` : `Ghim ${row.title}`}
										onClick={() => {
											onTitle(pinKey(row), row.title);
											onChange(addPin(pins, { type: row.type, id: row.id }, max));
										}}
									>
										{already ? "Đã ghim" : "Ghim"}
									</Button>
								</li>
							);
						})}
					</ul>
					<Pager page={page} pageSize={PAGE_SIZE} total={all.length} onPage={(next) => setPaging({ key, page: next })} />
				</div>
			)}
		</fieldset>
	);
}
