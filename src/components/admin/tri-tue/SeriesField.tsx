"use client";

// The optional "Thuộc bộ" + "Phần số" boxes of the post form (only for a Trí Tuệ Phật Pháp post). Left empty, the post saves as before.
import { useEffect, useState } from "react";
import { api } from "../api";
import { errorText, Field } from "../ui";
import { rowsOf } from "./logic";

type Option = { id: string; title: string; slug?: string };

export function SeriesField({ seriesId, position, onChange, errors }: { seriesId: string | null; position: number | null; onChange: (patch: { seriesId?: string | null; seriesPosition?: number }) => void; errors: { seriesId?: string; seriesPosition?: string } }) {
	const [state, setState] = useState<{ rows: Option[]; error: string } | null>(null);
	useEffect(() => {
		let alive = true;
		api<unknown>("GET", "series/options")
			.then((data) => alive && setState({ rows: rowsOf<Option>(data, "series"), error: "" }))
			.catch((caught) => alive && setState({ rows: [], error: errorText(caught) }));
		return () => {
			alive = false;
		};
	}, []);
	const rows = state?.rows ?? [];
	const known = !seriesId || rows.some((row) => row.id === seriesId);
	return (
		<>
			<Field label="Thuộc bộ" error={errors.seriesId ?? (state?.error || undefined)} hint="Để trống nếu bài không nằm trong bộ nào.">
				{(a11y) => (
					<select className="tq-input" {...a11y} value={seriesId ?? ""} onChange={(e) => (e.target.value ? onChange({ seriesId: e.target.value }) : onChange({ seriesId: null, seriesPosition: 0 }))}>
						<option value="">— Không thuộc bộ nào —</option>
						{known ? null : <option value={seriesId ?? ""}>Bộ hiện tại (đang tải tên)</option>}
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
