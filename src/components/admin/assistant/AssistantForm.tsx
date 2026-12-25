"use client";

import { useState } from "react";
import { api } from "../api";
import { useAdmin } from "../AdminProvider";
import { useLoader } from "../media/imageTools";
import { LoadError, NoRight } from "../ops/common";
import { Alert, errorText, fieldErrors, Loading, PageHeader, TextField } from "../ui";

type Screen = { on: boolean; dailyCap: number; version: number; usedToday: number; maxDailyCap: number };

function Editor({ initial, onSaved }: { initial: Screen; onSaved: () => void }) {
	const { can } = useAdmin();
	const [form, setForm] = useState({ on: initial.on, dailyCap: String(initial.dailyCap) });
	const [saved, setSaved] = useState(initial);
	const [busy, setBusy] = useState(false);
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [result, setResult] = useState<{ kind: "success" | "error"; text: string } | null>(null);
	const canEdit = can("assistant", "update");

	async function save(event: React.FormEvent) {
		event.preventDefault();
		setBusy(true);
		setErrors({});
		setResult(null);
		try {
			const cap = form.dailyCap.trim();
			const next = await api<Screen>("PUT", "assistant/settings", { on: form.on, dailyCap: /^\d+$/.test(cap) ? Number(cap) : 0, version: saved.version });
			setSaved(next);
			setForm({ on: next.on, dailyCap: String(next.dailyCap) });
			setResult({ kind: "success", text: next.on ? "Đã lưu. Trợ lý đang bật, trang công khai nhận thay đổi trong vài phút." : "Đã lưu. Trợ lý đang tắt, trang công khai nhận thay đổi trong vài phút." });
			onSaved();
		} catch (caught) {
			setErrors(fieldErrors(caught));
			setResult({ kind: "error", text: errorText(caught) });
		} finally {
			setBusy(false);
		}
	}

	return (
		<form className="tq-panel" onSubmit={(e) => void save(e)} noValidate>
			<p>
				Hôm nay đã trả lời <strong>{saved.usedToday}</strong> trên <strong>{saved.dailyCap}</strong> câu. Số đếm bắt đầu lại lúc 7 giờ sáng (giờ Việt Nam).
			</p>
			<label className="tq-check" style={{ minHeight: 44 }}>
				<input type="checkbox" checked={form.on} disabled={!canEdit} onChange={(e) => setForm({ ...form, on: e.target.checked })} />
				<span>Bật trợ lý hỏi đáp trên trang công khai</span>
			</label>
			<TextField
				label="Số câu trả lời tối đa mỗi ngày"
				inputMode="numeric"
				value={form.dailyCap}
				maxLength={3}
				disabled={!canEdit}
				error={errors.dailyCap}
				hint={`Từ 1 đến ${saved.maxDailyCap}. Mức 100 câu dùng khoảng 28% phần miễn phí mỗi ngày của Cloudflare. Hết lượt thì trang quay về tìm kiếm thường, khách không thấy báo lỗi.`}
				onChange={(e) => setForm({ ...form, dailyCap: e.target.value })}
			/>
			{result ? <Alert kind={result.kind}>{result.text}</Alert> : null}
			{canEdit ? (
				<button type="submit" className="tq-btn tq-btn--primary" disabled={busy} aria-busy={busy || undefined}>
					{busy ? "Đang lưu…" : "Lưu"}
				</button>
			) : (
				<Alert kind="info">Bạn chỉ có quyền xem phần này.</Alert>
			)}
		</form>
	);
}

export function AssistantForm() {
	const { can } = useAdmin();
	const load = useLoader(() => api<Screen>("GET", "assistant/settings"), "assistant");
	if (!can("assistant", "view")) return <NoRight />;
	return (
		<>
			<PageHeader title="Trợ lý hỏi đáp" />
			<p className="tq-muted">Trợ lý đọc các bài đã đăng của chùa rồi trả lời câu hỏi của khách, luôn kèm liên kết tới bài gốc. Câu trả lời do máy viết nên có thể thiếu hoặc sai.</p>
			{load.error ? <LoadError error={load.error} onRetry={load.reload} /> : !load.data ? <Loading /> : <Editor initial={load.data} onSaved={() => undefined} />}
		</>
	);
}
