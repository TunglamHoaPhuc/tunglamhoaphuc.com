"use client";

import { useState } from "react";
import { api } from "../api";
import { useLoader } from "../media/imageTools";
import { Alert, errorText, fieldErrors, Loading, TextField } from "../ui";
import { LoadError } from "./common";

type Links = { facebook: string; website: string; version: number };

function QuynhNhaiEditor({ initial, canEdit }: { initial: Links; canEdit: boolean }) {
	const [form, setForm] = useState(initial);
	const [busy, setBusy] = useState(false);
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);

	async function save(event: React.FormEvent) {
		event.preventDefault();
		setBusy(true);
		setErrors({});
		setNotice(null);
		try {
			setForm(await api<Links>("PUT", "settings/quynh-nhai", form));
			setNotice({ kind: "success", text: "Đã lưu liên kết Quỳnh Nhai Cam Lộ Tự." });
		} catch (caught) {
			setErrors(fieldErrors(caught));
			setNotice({ kind: "error", text: errorText(caught) });
		} finally {
			setBusy(false);
		}
	}

	return (
		<form className="tq-panel" onSubmit={(e) => void save(e)} noValidate aria-label="Quỳnh Nhai Cam Lộ Tự">
			<h2 className="tq-h2">Quỳnh Nhai Cam Lộ Tự</h2>
			<p className="tq-muted">Hiện thành nhóm biểu tượng riêng ở chân trang. Ô nào để trống thì không hiện; trống cả hai thì không có nhóm này.</p>
			<fieldset disabled={!canEdit} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
				<TextField label="Facebook" name="facebook" type="url" inputMode="url" autoComplete="off" spellCheck={false} value={form.facebook} error={errors.facebook} hint="Bắt đầu bằng https://" onChange={(e) => setForm({ ...form, facebook: e.target.value })} />
				<TextField label="Trang web" name="website" type="url" inputMode="url" autoComplete="off" spellCheck={false} value={form.website} error={errors.website} hint="Bắt đầu bằng https://" onChange={(e) => setForm({ ...form, website: e.target.value })} />
			</fieldset>
			{notice ? <Alert kind={notice.kind}>{notice.text}</Alert> : null}
			{canEdit ? <button type="submit" className="tq-btn tq-btn--primary" disabled={busy} aria-busy={busy || undefined}>{busy ? "Đang lưu…" : "Lưu liên kết Quỳnh Nhai"}</button> : <Alert kind="info">Bạn chỉ có quyền xem phần này.</Alert>}
		</form>
	);
}

export function QuynhNhaiSection({ canEdit }: { canEdit: boolean }) {
	const load = useLoader(() => api<Links>("GET", "settings/quynh-nhai"), "quynh-nhai");
	if (load.error) return <LoadError error={load.error} onRetry={load.reload} />;
	if (!load.data) return <Loading />;
	return <QuynhNhaiEditor initial={load.data} canEdit={canEdit} />;
}
