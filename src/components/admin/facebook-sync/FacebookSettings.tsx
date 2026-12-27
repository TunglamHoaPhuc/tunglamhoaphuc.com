"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ConfigView } from "@/admin/facebook/config";
import { api } from "../api";
import { Alert, Button, errorText, fieldErrors, TextField, when } from "../ui";
import { LeaveNotice, useLeaveGuard } from "../useLeaveGuard";

export function FacebookSettings({ config, autoByName, canEdit, saved, onSaved, onChanged }: { config: ConfigView; autoByName: string; canEdit: boolean; /** Just saved from here: said by the form that comes in its place. */ saved: boolean; onSaved: () => Promise<unknown>; /** Whether something typed here is not saved yet. */ onChanged: (changed: boolean) => void }) {
	const [auto, setAuto] = useState(config.auto);
	const [pageId, setPageId] = useState(config.pageId);
	/** Never filled in from the server: it only says whether there is one. */
	const [token, setToken] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [fields, setFields] = useState<Record<string, string>>({});
	const changed = auto !== config.auto || pageId !== config.pageId || !!token;

	useEffect(() => {
		onChanged(changed);
		return () => onChanged(false);
	}, [changed, onChanged]);
	const guard = useLeaveGuard(changed && canEdit);
	const form = useRef<HTMLFormElement>(null);
	useEffect(() => {
		if (Object.keys(fields).length) form.current?.querySelector<HTMLElement>("[aria-invalid]")?.focus();
	}, [fields]);
	// This form came in place of the one whose button was pressed: the focus goes on from what was said.
	const said = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (saved) said.current?.focus();
	}, [saved]);

	async function save(event: FormEvent) {
		event.preventDefault();
		setBusy(true);
		setError("");
		setFields({});
		try {
			// An empty Page id is left out: only the hourly run may have been changed.
			await api("PUT", "facebook-sync/config", { version: config.version, auto, ...(pageId.trim() || config.pageId ? { pageId } : {}), ...(token ? { token } : {}) });
			setToken("");
			await onSaved();
		} catch (caught) {
			setError(errorText(caught));
			setFields(fieldErrors(caught));
		} finally {
			setBusy(false);
		}
	}

	return (
		<form ref={form} className="tq-panel" onSubmit={save} noValidate aria-labelledby="fb-cau-hinh">
			<h2 className="tq-h2" id="fb-cau-hinh">
				Cấu hình
			</h2>
			{canEdit ? null : <p className="tq-muted">Bạn chỉ xem được phần này.</p>}
			<fieldset className="tq-fb-fields" disabled={!canEdit || busy}>
				<legend className="tq-gal-sr">Cấu hình đồng bộ Fanpage</legend>
				<TextField label="Mã Trang (Page ID)" value={pageId} onChange={(event) => setPageId(event.target.value)} error={fields.pageId} maxLength={300} inputMode="numeric" spellCheck={false} autoComplete="off" hint="Dãy số trong phần Giới thiệu, mục Tính minh bạch của Trang." />
				<TextField
					label="Mã truy cập Trang (Page access token)"
					type="password"
					value={token}
					onChange={(event) => setToken(event.target.value)}
					error={fields.token}
					maxLength={2000}
					spellCheck={false}
					autoComplete="new-password"
					hint={config.tokenSet ? `Đã lưu mã${config.tokenAt ? ` lúc ${when(config.tokenAt)}` : ""}. Để trống nếu không đổi.` : "Chưa có mã truy cập. Mã được mã hóa khi lưu và không hiện lại."}
				/>
				<label className="tq-check">
					<input type="checkbox" checked={auto} onChange={(event) => setAuto(event.target.checked)} />
					<span>
						Tự động đồng bộ mỗi giờ
						<span className="tq-hint">Bản nháp ghi tên người bật chế độ này{config.auto && autoByName ? ` (hiện là ${autoByName})` : ""}.</span>
					</span>
				</label>
			</fieldset>
			<LeaveNotice guard={guard} />
			{error ? <Alert kind="error">{error}</Alert> : null}
			<div ref={said} tabIndex={-1} className="tq-fb-said">
				{saved && !changed ? <Alert kind="success">Đã lưu cấu hình.</Alert> : null}
			</div>
			{canEdit ? (
				<div className="tq-actions">
					<Button type="submit" busy={busy} disabled={!changed}>
						Lưu cấu hình
					</Button>
				</div>
			) : null}
		</form>
	);
}
