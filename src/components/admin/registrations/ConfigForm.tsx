"use client";

import { useEffect, useState } from "react";
import { DEFAULT_BODY, DEFAULT_SUBJECT, fill, PLACEHOLDERS, SAMPLE, templateProblem } from "@/admin/registrations/template";
import { api } from "../api";
import { useLoader } from "../media/imageTools";
import { LoadError } from "../ops/common";
import { Feedback } from "../special/kit";
import { Alert, Button, errorText, fieldErrors, Loading, TextArea, TextField } from "../ui";

type Config = { days: number; version: number; smtpReady: boolean; canEdit: boolean; reminder: { enabled: boolean; subject: string; body: string } };

type OnDirty = (dirty: boolean) => void;

export function ConfigForm({ onDirty }: { onDirty: OnDirty }) {
	const load = useLoader(() => api<Config>("GET", "registrations/settings"), "registration-settings");
	if (load.error) return <LoadError error={load.error} onRetry={load.reload} />;
	if (!load.data) return <Loading />;
	// Keyed by the version: what the server holds after a reload replaces the form.
	return <Form key={load.data.version} config={load.data} onReload={load.reload} onDirty={onDirty} />;
}

function Form({ config, onReload, onDirty }: { config: Config; onReload: () => void; onDirty: OnDirty }) {
	const [saved, setSaved] = useState(config);
	const [days, setDays] = useState(String(config.days));
	const [mail, setMail] = useState(config.reminder);
	const [busy, setBusy] = useState(false);
	const [message, setMessage] = useState<{ error?: string; notice?: string }>({});
	const [errors, setErrors] = useState<Record<string, string>>({});
	const locked = !config.canEdit;
	const dirty = days !== String(saved.days) || JSON.stringify(mail) !== JSON.stringify(saved.reminder);
	// The page asks before it leaves: it holds the switch between the two views.
	useEffect(() => {
		onDirty(dirty);
		return () => onDirty(false);
	}, [dirty, onDirty]);
	const problem = templateProblem(mail.subject, false) ?? templateProblem(mail.body, true);

	async function save(event: React.FormEvent) {
		event.preventDefault();
		setBusy(true);
		setMessage({});
		setErrors({});
		try {
			const next = await api<Config>("PUT", "registrations/settings", { days: days.trim() === "" ? null : Number(days), reminder: mail, version: saved.version });
			setSaved(next);
			setDays(String(next.days));
			setMail(next.reminder);
			setMessage({ notice: "Đã lưu." });
		} catch (caught) {
			setErrors(fieldErrors(caught));
			setMessage({ error: errorText(caught) });
		} finally {
			setBusy(false);
		}
	}

	return (
		<form onSubmit={save} noValidate>
			{locked ? <Alert kind="info">Bạn chỉ xem được phần này. Người có quyền Xuất bản của mục Đăng ký khóa tu mới sửa được.</Alert> : null}
			<fieldset className="tq-dk-form" disabled={locked || busy}>
				<section className="tq-panel" aria-labelledby="dk-days">
					<h2 className="tq-h2" id="dk-days">
						Thời hạn lưu
					</h2>
					<div className="tq-dk-days">
						<TextField label="Số ngày lưu sau khi khóa tu kết thúc" type="number" inputMode="numeric" min={1} max={730} value={days} error={errors.days} onChange={(event) => setDays(event.target.value)} />
					</div>
					<p className="tq-muted">
						Quá hạn thì đăng ký tự bị xóa hẳn. Biểu mẫu trên trang công khai báo đúng số ngày này. Người đã đăng ký được giữ theo số ngày ghi lúc họ gửi; hạ số ngày thì áp dụng cho cả các đăng ký cũ.
					</p>
				</section>

				<section className="tq-panel" aria-labelledby="dk-mail">
					<h2 className="tq-h2" id="dk-mail">
						Thư nhắc trước 2 ngày
					</h2>
					<label className="tq-check">
						<input type="checkbox" checked={mail.enabled} onChange={(event) => setMail({ ...mail, enabled: event.target.checked })} aria-describedby="dk-mail-note" />
						<span>Gửi thư nhắc lúc 08:00 sáng, trước ngày bắt đầu 2 ngày</span>
					</label>
					{errors["reminder.enabled"] ? <p className="tq-field-error">{errors["reminder.enabled"]}</p> : null}
					<p className="tq-muted" id="dk-mail-note">
						Mỗi đăng ký còn hiệu lực và có email nhận đúng một thư, kèm tệp lịch và mã QR của mã đăng ký. {config.smtpReady ? "Máy chủ thư đã cấu hình." : "Chưa bật được vì chưa cấu hình máy chủ thư (màn Cấu hình hệ thống)."}
					</p>
					<div className="tq-dk-mail">
						<div>
							<TextField label="Tiêu đề thư" value={mail.subject} maxLength={150} error={errors["reminder.subject"]} onChange={(event) => setMail({ ...mail, subject: event.target.value })} />
							<TextArea label="Nội dung thư" rows={18} value={mail.body} maxLength={4000} error={errors["reminder.body"]} onChange={(event) => setMail({ ...mail, body: event.target.value })} />
							<Button variant="secondary" disabled={mail.subject === DEFAULT_SUBJECT && mail.body === DEFAULT_BODY} onClick={() => setMail({ ...mail, subject: DEFAULT_SUBJECT, body: DEFAULT_BODY })}>
								Dùng lại lời thư mẫu
							</Button>
							<details className="tq-dk-marks">
								<summary>Các ô thay thế dùng được</summary>
								<dl className="tq-kv">
									{Object.entries(PLACEHOLDERS).map(([name, meaning]) => (
										<div key={name}>
											<dt>{`{${name}}`}</dt>
											<dd>{meaning}</dd>
										</div>
									))}
								</dl>
							</details>
						</div>
						<div className="tq-dk-preview" role="group" aria-label="Xem trước thư với dữ liệu mẫu">
							{problem ? (
								<p className="tq-field-error">{problem}</p>
							) : (
								<>
									<p className="tq-dk-preview-subject">{fill(mail.subject, SAMPLE)}</p>
									<p className="tq-dk-preview-body">{fill(mail.body, SAMPLE)}</p>
									<p className="tq-dk-preview-files">Mã QR của mã đăng ký nằm cuối thư. Đính kèm: lich-khoa-tu.ics, ma-qr-dang-ky.png</p>
								</>
							)}
						</div>
					</div>
				</section>
			</fieldset>
			<Feedback notice={message.notice} error={message.error} />
			{locked ? null : (
				<div className="tq-actions">
					<Button type="submit" busy={busy} disabled={!dirty}>
						Lưu
					</Button>
					{message.error ? (
						<Button variant="secondary" onClick={onReload}>
							Tải lại cấu hình
						</Button>
					) : null}
				</div>
			)}
		</form>
	);
}
