"use client";

// Upload of a sound file for a Pháp Âm post: choose the file, listen to it, see the progress, and get its address and length into the
// form (the address field stays beside it for pasting one by hand). Results and errors are blocks in the page, never pop-ups.
import { useEffect, useState } from "react";
import { Alert, Button, errorText } from "../ui";
import { ACCEPT, MAX_BYTES, formatDuration, readDuration, uploadAudioFile } from "./audioClient";

const megabytes = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;

export function AudioUpload({ onUploaded, disabled }: { onUploaded: (result: { url: string; duration: string | null }) => void; disabled?: boolean }) {
	const [file, setFile] = useState<File | null>(null);
	const [preview, setPreview] = useState("");
	const [seconds, setSeconds] = useState<number | null>(null);
	const [progress, setProgress] = useState(0);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [done, setDone] = useState<{ size: number; duration: string | null } | null>(null);

	useEffect(() => () => (preview ? URL.revokeObjectURL(preview) : undefined), [preview]);

	async function choose(chosen: File | null) {
		setError("");
		setDone(null);
		setProgress(0);
		setSeconds(null);
		setFile(null);
		setPreview("");
		if (!chosen) return;
		if (chosen.size > MAX_BYTES) return setError("Tệp lớn hơn 200 MB. Hãy nén lại rồi chọn tệp khác.");
		if (!/\.(mp3|m4a|aac|ogg|wav)$/i.test(chosen.name)) return setError("Chỉ nhận tệp mp3, m4a, aac, ogg hoặc wav.");
		const url = URL.createObjectURL(chosen);
		setFile(chosen);
		setPreview(url);
		const length = await readDuration(url);
		setSeconds(length);
		if (length === null) setError("Trình duyệt không đọc được tệp này như âm thanh. Hãy nghe thử bên dưới; nếu không phát được, đừng tải lên.");
	}

	async function upload() {
		if (!file || busy) return;
		setBusy(true);
		setError("");
		setProgress(0);
		try {
			const result = await uploadAudioFile(file, setProgress);
			const duration = seconds === null ? null : formatDuration(seconds);
			setDone({ size: result.size, duration });
			setProgress(1);
			onUploaded({ url: result.url, duration });
		} catch (caught) {
			setError(errorText(caught));
		} finally {
			setBusy(false);
		}
	}

	return (
		<div className="tq-audio-upload" role="group" aria-label="Tải tệp âm thanh lên">
			<p className="tq-label" style={{ margin: "0 0 6px" }}>
				Tải tệp âm thanh lên
			</p>
			<input type="file" accept={ACCEPT} disabled={disabled || busy} onChange={(event) => void choose(event.target.files?.[0] ?? null)} aria-label="Chọn tệp âm thanh" />
			<p className="tq-muted" style={{ margin: "6px 0" }}>
				mp3, m4a, aac, ogg hoặc wav, tối đa 200 MB. Tệp lớn được tải theo từng phần.
			</p>
			{file && (
				<div style={{ margin: "8px 0" }}>
					<p style={{ margin: "0 0 6px" }}>
						{file.name} · {megabytes(file.size)}
						{seconds !== null && ` · ${formatDuration(seconds) ?? ""}`}
					</p>
					{preview && <audio controls preload="metadata" src={preview} style={{ width: "100%" }} aria-label="Nghe thử tệp đã chọn" />}
					<div style={{ margin: "8px 0" }}>
						<Button onClick={() => void upload()} busy={busy} disabled={disabled || !!done}>
							Tải lên
						</Button>
					</div>
				</div>
			)}
			{(busy || (progress > 0 && !done)) && (
				<div role="status" style={{ margin: "8px 0" }}>
					<progress value={Math.round(progress * 100)} max={100} style={{ width: "100%" }} aria-label="Tiến độ tải lên" />
					<span className="tq-muted">Đã tải {Math.round(progress * 100)}%</span>
				</div>
			)}
			{error && <Alert kind="error">{error}</Alert>}
			{done && (
				<Alert kind="success">
					Đã tải lên ({megabytes(done.size)}). Địa chỉ đã được điền vào ô bên dưới{done.duration ? `, thời lượng ${done.duration}` : ""}. Bấm lưu bài để giữ lại.
				</Alert>
			)}
		</div>
	);
}
