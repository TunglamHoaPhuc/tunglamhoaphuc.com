"use client";

// The optional "Thuộc bộ" + "Phần số" boxes of the post form (only for a Trí Tuệ Phật Pháp post). Left empty, the post saves as before.
import { useEffect, useState } from "react";
import { api } from "../api";
import { errorText, Field, TextField } from "../ui";
import { rowsOf } from "./logic";

type Option = { id: string; title: string; slug?: string };

export function SeriesField({ seriesId, currentTitle, position, onChange, errors }: { seriesId: string | null; currentTitle?: string | null; position: number | null; onChange: (patch: { seriesId?: string | null; seriesPosition?: number }) => void; errors: { seriesId?: string; seriesPosition?: string } }) {
	const [state, setState] = useState<{ rows: Option[]; error: string } | null>(null);
	const [typed, setTyped] = useState("");
	// Every title seen so far, so the chosen series keeps its name when a search no longer lists it.
	const [names, setNames] = useState<Record<string, string>>({});
	useEffect(() => {
		let alive = true;
		const wait = setTimeout(() => {
			const query = typed.trim() ? `?q=${encodeURIComponent(typed.trim().slice(0, 100))}` : "";
			api<unknown>("GET", `series/options${query}`)
				.then((data) => {
					if (!alive) return;
					const rows = rowsOf<Option>(data, "items");
					setState({ rows, error: "" });
					setNames((now) => ({ ...now, ...Object.fromEntries(rows.map((row) => [row.id, row.title])) }));
				})
				.catch((caught) => alive && setState({ rows: [], error: errorText(caught) }));
		}, typed ? 250 : 0);
		return () => {
			alive = false;
			clearTimeout(wait);
		};
	}, [typed]);
	const rows = state?.rows ?? [];
	const listed = !seriesId || rows.some((row) => row.id === seriesId);
	const chosenName = seriesId ? (names[seriesId] ?? currentTitle ?? "Bộ hiện tại") : "";
	return (
		<>
			<TextField label="Tìm bộ" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Gõ tên bộ để lọc danh sách" hint="Danh sách chỉ hiện 20 bộ đầu; gõ tên để tìm các bộ khác." />
			<Field label="Thuộc bộ" error={errors.seriesId ?? (state?.error || undefined)} hint="Để trống nếu bài không nằm trong bộ nào.">
				{(a11y) => (
					<select className="tq-input" {...a11y} value={seriesId ?? ""} onChange={(e) => (e.target.value ? onChange({ seriesId: e.target.value }) : onChange({ seriesId: null, seriesPosition: 0 }))}>
						<option value="">— Không thuộc bộ nào —</option>
						{listed ? null : <option value={seriesId ?? ""}>{chosenName}</option>}
						{rows.map((row) => (
							<option key={row.id} value={row.id}>
								{row.title}
							</option>
						))}
					</select>
				)}
			</Field>
			{seriesId ? (
				<Field label="Phần số" error={errors.seriesPosition} hint="Thứ tự của bài trong bộ (1, 2, 3…). Cũng sắp được ở màn Bộ bài.">
					{(a11y) => <input className="tq-input" type="number" min={0} {...a11y} value={position === null ? "" : String(position)} onChange={(e) => onChange({ seriesPosition: Math.max(0, Math.trunc(Number(e.target.value) || 0)) })} />}
				</Field>
			) : null}
		</>
	);
}
