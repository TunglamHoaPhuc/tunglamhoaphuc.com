"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { SyncConfig } from "@/admin/youtube/config";
import { api } from "../api";
import { Alert, Button, errorText, fieldErrors, TextArea, TextField } from "../ui";
import { LeaveNotice, useLeaveGuard } from "../useLeaveGuard";

export function SyncSettings({ config, autoByName, canEdit, saved, onSaved, onChanged }: { config: SyncConfig; autoByName: string; canEdit: boolean; /** Just saved from here: said by the form that comes in its place. */ saved: boolean; onSaved: () => Promise<unknown>; /** Whether something typed here is not saved yet. */ onChanged: (changed: boolean) => void }) {
	const [auto, setAuto] = useState(config.auto);
	const [shorts, setShorts] = useState(config.shorts);
	const [channelId, setChannelId] = useState(config.channelId);
	const [playlists, setPlaylists] = useState(config.playlists.join("\n"));
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [fields, setFields] = useState<Record<string, string>>({});
	const changed = auto !== config.auto || shorts !== config.shorts || channelId !== config.channelId || playlists !== config.playlists.join("\n");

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
			await api("PUT", "youtube-sync/config", { version: config.version, auto, shorts, channelId, playlists: playlists.split("\n") });
			await onSaved();
		} catch (caught) {
			setError(errorText(caught));
			setFields(fieldErrors(caught));
		} finally {
			setBusy(false);
		}
	}

	return (
		<form ref={form} className="tq-panel" onSubmit={save} noValidate aria-labelledby="yt-cau-hinh">
			<h2 className="tq-h2" id="yt-cau-hinh">
				Cấu hình
			</h2>
			{canEdit ? null : <p className="tq-muted">Bạn chỉ xem được phần này.</p>}
			<fieldset className="tq-yt-fields" disabled={!canEdit || busy}>
				<legend className="tq-gal-sr">Cấu hình đồng bộ YouTube</legend>
				<label className="tq-check">
					<input type="checkbox" checked={auto} onChange={(event) => setAuto(event.target.checked)} />
					<span>
						Tự động đồng bộ mỗi giờ
						<span className="tq-hint">Bản nháp ghi tên người bật chế độ này{config.auto && autoByName ? ` (hiện là ${autoByName})` : ""}.</span>
					</span>
				</label>
				<label className="tq-check">
					<input type="checkbox" checked={shorts} onChange={(event) => setShorts(event.target.checked)} />
					<span>
						Lấy cả video ngắn (Shorts)
						<span className="tq-hint">Khi bật, lượt chạy sau sẽ lấy cả các video ngắn đã bỏ qua mà YouTube còn trả về.</span>
					</span>
				</label>
				<TextField label="Mã kênh YouTube" value={channelId} onChange={(event) => setChannelId(event.target.value)} error={fields.channelId} maxLength={200} spellCheck={false} autoComplete="off" hint="Mặc định là kênh @tunglamhoaphuc." />
				<TextArea
					label="Playlist dùng để gợi ý bộ bài (không bắt buộc)"
					value={playlists}
					onChange={(event) => setPlaylists(event.target.value)}
					error={fields.playlists}
					rows={3}
					spellCheck={false}
					hint="Mỗi dòng một địa chỉ hoặc mã playlist, tối đa 10. YouTube chỉ cho đọc 15 video đầu của mỗi playlist."
				/>
			</fieldset>
			<LeaveNotice guard={guard} />
			{error ? <Alert kind="error">{error}</Alert> : null}
			<div ref={said} tabIndex={-1} className="tq-yt-said">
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
