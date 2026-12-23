"use client";

// "Trong khóa tu": the dharma talks. For each: its sound (uploaded with the box the Pháp Âm posts use), its video on YouTube, five points (typed, or suggested by
// the machine from the transcript and then read by a person), the transcript with its time marks (and the subtitles made from it), quotes and YouTube clips.
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { MAX_TALKS, transcriptParts, emptyTalk, type EventTalk } from "@/libs/eventSeries/document";
import { srtOf } from "@/libs/eventSeries/srt";
import type { SuggestedPoints } from "@/admin/eventSeries/types";
import { api } from "../api";
import { AudioUpload } from "../audio/AudioUpload";
import { slugify, youtubeWatchUrl } from "../content/editorLogic";
import { moved, MoveButtons } from "../special/kit";
import { Alert, Badge, Button, errorText, TextArea, TextField } from "../ui";
import { Ask, at, atPath, Disclosure, OutLink, useLanding, useSaid, useUndo, type DocForm } from "./kit";
import { blankQuote, blankTalk, clipOf, newTalkKey, pointBoxes, putBack, stageReport, typedVideo, VIDEO_PROBLEM, videoText, withSuggested, withVideo } from "./logic";

/** The most the server reads for one suggestion. */
const SUGGEST_MAX = 90_000;
/** A sound file being sent up, or chosen and still waiting for "Tải lên". */
export type AudioState = "" | "waiting" | "uploading";
type TalkChange = (change: (talk: EventTalk) => EventTalk) => void;

export function StageDuring({ form, instanceId, aiAvailable, onAudio }: { form: DocForm; instanceId: string; aiAvailable: boolean; onAudio: (key: string, state: AudioState) => void }) {
	const { doc, set, update, readOnly, error } = form;
	const [removing, setRemoving] = useState("");
	const { missing } = stageReport(doc, "trong");
	const land = useLanding();
	const add = () => {
		update((now) => ({ ...now, talks: [...now.talks, { ...emptyTalk(newTalkKey(now.talks.map((talk) => talk.key))), speaker: now.talks[now.talks.length - 1]?.speaker ?? "" }] }));
		// The last one there is room for switches this button off.
		land([atPath(`talks.${doc.talks.length}.title`)], "if-lost");
	};
	const remove = (key: string) => {
		const index = doc.talks.findIndex((talk) => talk.key === key);
		onAudio(key, "");
		setRemoving("");
		update((now) => ({ ...now, talks: now.talks.filter((talk) => talk.key !== key) }));
		// The heading of the talk that follows it, or of the one before the last.
		const next = doc.talks[index + 1] ?? doc.talks[index - 1];
		land([next ? at(`bai-${next.key}`) : null, at("them-bai")]);
	};
	const move = (from: number, to: number) => {
		set("talks", moved(doc.talks, from, to));
		const [up, down] = ["lên", "xuống"].map((way) => `[aria-label="Đưa bài ${to + 1} ${way}"]`);
		land(to < from ? [up, down] : [down, up]);
	};

	return (
		<div className="tq-kt-fields" data-path="talks" tabIndex={-1}>
			{error("talks") ? <Alert kind="error">{error("talks")}</Alert> : null}
			{doc.talks.map((talk, index) => {
				const lacks = missing.filter((item) => item.path.startsWith(`talks.${index}.`));
				const needed = lacks.filter((item) => item.must).length;
				return (
					<Disclosure
						key={talk.key}
						level={3}
						name={`bai-${talk.key}`}
						open={doc.talks.length === 1 || blankTalk(talk)}
						title={`Bài ${index + 1}${talk.title.trim() ? `: ${talk.title.trim()}` : ""}`}
						badge={blankTalk(talk) ? <Badge>Chưa có gì</Badge> : needed ? <Badge tone="warn">Còn thiếu {needed} mục</Badge> : <Badge tone="ok">{lacks.length ? "Đủ phần cần có" : "Đủ nội dung"}</Badge>}
					>
						<fieldset className="tq-kt-fields" disabled={readOnly}>
							<legend className="tq-gal-sr">Bài pháp thoại {index + 1}</legend>
							<TalkFields
								form={form}
								talk={talk}
								index={index}
								instanceId={instanceId}
								aiAvailable={aiAvailable}
								onAudio={onAudio}
								change={(change) => update((now) => ({ ...now, talks: now.talks.map((one) => (one.key === talk.key ? change(one) : one)) }))}
							/>
						</fieldset>
						{/* Outside the block above, which switches off every button in it. */}
						{readOnly && talk.transcript.trim() ? (
							<div className="tq-kt-group">
								<Subtitles talk={talk} no={index + 1} />
							</div>
						) : null}
						{readOnly ? null : removing === talk.key ? (
							<Ask
								yes={`Bỏ bài ${index + 1}`}
								no="Giữ lại"
								noName={`Giữ lại bài ${index + 1}`}
								onYes={() => remove(talk.key)}
								onNo={() => {
									setRemoving("");
									land([at(`bo-${talk.key}`)]);
								}}
							>
								<p className="tq-kt-ask">Bỏ bài {index + 1} khỏi kỳ này? Chữ đã nhập cho bài sẽ mất. Nếu bài đã đăng ở Trí Tuệ Phật Pháp, lần xuất bản sau sẽ ẩn bài đó.</p>
							</Ask>
						) : (
							<div className="tq-actions tq-kt-talk-foot">
								{doc.talks.length > 1 ? <MoveButtons index={index} length={doc.talks.length} label={`bài ${index + 1}`} onMove={(to) => move(index, to)} /> : null}
								{doc.talks.length > 1 || !blankTalk(talk) ? (
									<Button variant="secondary" data-focus={`bo-${talk.key}`} aria-label={`Bỏ bài này (bài ${index + 1})`} onClick={() => (blankTalk(talk) ? remove(talk.key) : setRemoving(talk.key))}>
										Bỏ bài này
									</Button>
								) : null}
							</div>
						)}
					</Disclosure>
				);
			})}
			{readOnly ? (
				doc.talks.length ? null : <p className="tq-hint">Kỳ này chưa có bài pháp thoại.</p>
			) : (
				<Button variant="secondary" data-focus="them-bai" data-goto={doc.talks.length ? undefined : ""} onClick={add} disabled={doc.talks.length >= MAX_TALKS}>
					{doc.talks.length ? "Thêm bài pháp thoại" : "Thêm bài pháp thoại đầu tiên"}
				</Button>
			)}
		</div>
	);
}

function TalkFields({ form, talk, index, instanceId, aiAvailable, onAudio, change }: { form: DocForm; talk: EventTalk; index: number; instanceId: string; aiAvailable: boolean; onAudio: (key: string, state: AudioState) => void; change: TalkChange }) {
	const base = `talks.${index}`;
	const error = (path: string) => form.error(`${base}.${path}`);
	const put = (part: Partial<EventTalk>) => change((now) => ({ ...now, ...part }));
	return (
		<>
			<div className="tq-kt-two">
				<TextField label="Tên bài pháp thoại" data-path={`${base}.title`} value={talk.title} onChange={(e) => put({ title: e.target.value })} error={error("title")} maxLength={200} />
				<TextField label="Người giảng" data-path={`${base}.speaker`} value={talk.speaker} onChange={(e) => put({ speaker: e.target.value })} error={error("speaker")} maxLength={120} />
			</div>
			<div className="tq-kt-group" data-path={`${base}.audioUrl`}>
				{form.readOnly ? null : <WatchedUpload label={`Âm thanh của bài ${index + 1}`} onState={(state) => onAudio(talk.key, state)} onUploaded={(result) => put({ audioUrl: result.url, ...(result.duration ? { duration: result.duration } : {}) })} />}
				{/* The admin's own policy plays sounds of this site only. */}
				{talk.audioUrl.startsWith("/") ? <audio className="tq-kt-audio" controls preload="none" src={talk.audioUrl} aria-label={`Nghe tệp của bài ${index + 1}`} /> : null}
				<div className="tq-kt-two">
					<TextField label="Địa chỉ tệp âm thanh" value={talk.audioUrl} onChange={(e) => put({ audioUrl: e.target.value })} error={error("audioUrl")} hint="Tự điền sau khi tải lên. Chỉ dán tay khi tệp đã nằm ở nơi khác." inputMode="url" />
					<TextField label="Thời lượng" data-path={`${base}.duration`} value={talk.duration} onChange={(e) => put({ duration: e.target.value })} error={error("duration")} hint="Tự đọc từ tệp. Dạng 45:30 hoặc 1:05:30." inputMode="numeric" />
				</div>
			</div>
			<Video talk={talk} no={index + 1} epoch={form.epoch} path={`${base}.videoId`} error={error("videoId")} change={change} />
			<Transcript talk={talk} no={index + 1} path={`${base}.transcript`} error={error("transcript")} readOnly={form.readOnly} onChange={(transcript) => put({ transcript })} />
			<Points talk={talk} no={index + 1} path={`${base}.points`} error={(i) => error(`points.${i}`) ?? (i === 0 ? error("points") : undefined)} readOnly={form.readOnly} instanceId={instanceId} aiAvailable={aiAvailable} change={change} />
			<Quotes talk={talk} no={index + 1} epoch={form.epoch} path={`${base}.quotes`} error={error} change={change} />
			<Clips talk={talk} no={index + 1} epoch={form.epoch} path={`${base}.clips`} error={error("clips")} change={change} />
		</>
	);
}

/** The shared upload box, watched from outside: while it is busy, or holds a file nobody has sent yet, the screen must not say "all saved". */
function WatchedUpload({ label, onState, onUploaded }: { label: string; onState: (state: AudioState) => void; onUploaded: (result: { url: string; duration: string | null }) => void }) {
	const box = useRef<HTMLDivElement>(null);
	const tell = useRef(onState);
	useEffect(() => {
		tell.current = onState;
	});
	useEffect(() => {
		const node = box.current;
		if (!node) return;
		let last: AudioState = "";
		const look = () => {
			const button = node.querySelector<HTMLButtonElement>(".tq-audio-upload button");
			const state: AudioState = !button ? "" : button.getAttribute("aria-busy") === "true" ? "uploading" : button.disabled ? "" : "waiting";
			if (state === last) return;
			// Its button is off while the file goes up, and after: the focus waits on the box instead of leaving the talk.
			if (state === "uploading" && (document.activeElement === document.body || document.activeElement === button)) node.focus({ preventScroll: true });
			tell.current((last = state));
		};
		const watcher = new MutationObserver(look);
		watcher.observe(node, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-busy", "disabled"] });
		return () => {
			watcher.disconnect();
			if (last) tell.current("");
		};
	}, []);
	return (
		<div ref={box} role="group" aria-label={label} tabIndex={-1}>
			<AudioUpload onUploaded={onUploaded} />
		</div>
	);
}

/** Which talk a control belongs to, for who hears the controls one by one: every talk has the same ones. */
const OfTalk = ({ no }: { no: number }): ReactNode => <span className="tq-gal-sr"> của bài {no}</span>;

/** The whole talk on YouTube: one box to paste into; once it holds a video, the way to it and the button that takes it out. */
function Video({ talk, no, epoch, path, error, change }: { talk: EventTalk; no: number; epoch: number; path: string; error?: string; change: TalkChange }) {
	/** A pasted address is taken, or called wrong, at once; a typed one when the box is left or Enter is pressed. */
	const [typing, setTyping] = useState(false);
	const land = useLanding();
	const undo = useUndo(epoch);
	const { say, line } = useSaid();
	const typed = videoText(talk.videoId);
	const problem = error ?? (typed && !typing && !clipOf(typed) ? VIDEO_PROBLEM : undefined);
	const link = `${atPath(path)} a`;
	function put(value: string, whole: boolean) {
		const videoId = whole ? withVideo(value) : typedVideo(value);
		if (videoId !== talk.videoId) change((now) => ({ ...now, videoId }));
		setTyping(!whole);
		if (!videoId || videoText(videoId)) return say("");
		say(`Đã nhận video của bài ${no}.`);
		// The box gives its place to the link.
		land([link], "if-lost");
	}
	function remove() {
		const { videoId } = talk;
		change((now) => ({ ...now, videoId: "" }));
		say("");
		undo.offer(`Đã bỏ video của bài ${no}.`, 0, () => change((now) => ({ ...now, videoId })), [link]);
	}
	return (
		<div className="tq-kt-group" data-path={path}>
			{talk.videoId && !typed ? (
				<>
					<p className="tq-label">Video cả bài trên YouTube</p>
					<div className="tq-actions">
						<OutLink className="tq-btn tq-btn--link" to={youtubeWatchUrl(talk.videoId)} label={`Mở video của bài ${no} ở thẻ mới`}>
							Mở video
						</OutLink>
						<Button variant="secondary" aria-label={`Bỏ video của bài ${no}`} onClick={remove}>
							Bỏ video
						</Button>
					</div>
					{error ? <p className="tq-field-error">{error}</p> : null}
				</>
			) : (
				<TextField
					label="Video cả bài trên YouTube"
					aria-label={`Video cả bài trên YouTube của bài ${no}`}
					value={typed}
					placeholder="https://youtu.be/…"
					inputMode="url"
					error={problem}
					hint="Không bắt buộc. Dán đường dẫn của video dài, không phải clip ngắn. Nhận ra video rồi thì ô này đổi thành nút Mở video."
					onChange={(e) => put(e.target.value, (e.nativeEvent as InputEvent).inputType === "insertFromPaste")}
					onKeyDown={(e) => {
						if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
						e.preventDefault();
						put(typed, true);
					}}
					onBlur={() => put(typed, true)}
				/>
			)}
			{/* With something in the box, putting the old one back would go over it. */}
			{talk.videoId ? null : undo.line}
			{line}
			{/* The focus is still in the box when a pasted address is refused: that is told in short, the words under it say the rest. */}
			<span className="tq-gal-sr" role="status">
				{problem ? "Đường dẫn video chưa đúng." : ""}
			</span>
		</div>
	);
}

/** Saves a text as a file through a temporary link. */
function saveText(text: string, filename: string) {
	const url = URL.createObjectURL(new Blob([text], { type: "application/x-subrip;charset=utf-8" }));
	const link = document.createElement("a");
	link.href = url;
	link.download = filename;
	document.body.appendChild(link);
	link.click();
	link.remove();
	window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** The subtitles for YouTube, made when the button is pressed: a transcript may be 300,000 characters long. */
function Subtitles({ talk, no }: { talk: EventTalk; no: number }) {
	const id = useId();
	/** What the last press came to, and the words it was made from: once they change it is no longer true. */
	const [last, setLast] = useState<{ kind: "error" | "warning"; text: string; transcript: string; duration: string; turn: number } | null>(null);
	const { say, line } = useSaid();
	const told = last && last.transcript === talk.transcript && last.duration === talk.duration ? last : null;
	function download() {
		const { transcript, duration } = talk;
		const made = srtOf(transcript, duration);
		const text = made.ok ? made.note : made.reason;
		setLast((old) => (text ? { kind: made.ok ? "warning" : "error", text, transcript, duration, turn: (old?.turn ?? 0) + 1 } : null));
		if (!made.ok) return say("");
		const filename = `${slugify(talk.title, 80) || `bai-${no}`}.srt`;
		saveText(made.text, filename);
		say(`Đã tạo tệp ${filename} với ${made.cues} câu phụ đề.${made.note ? " Có điều cần kiểm lại ở ngay dưới." : ""}`);
	}
	return (
		<>
			<div className="tq-actions">
				<Button variant="secondary" aria-describedby={id} onClick={download}>
					Tải phụ đề .srt
					<OfTalk no={no} />
				</Button>
				{line}
			</div>
			<p className="tq-hint" id={id}>
				Dùng cho phụ đề CC trên YouTube. Giờ của từng câu trong một đoạn là ước lượng.
			</p>
			{told ? (
				<Alert key={told.turn} kind={told.kind}>
					{told.text}
				</Alert>
			) : null}
		</>
	);
}

function Transcript({ talk, no, path, error, readOnly, onChange }: { talk: EventTalk; no: number; path: string; error?: string; readOnly: boolean; onChange: (value: string) => void }) {
	const [open, setOpen] = useState(false);
	const parts = open ? transcriptParts(talk.transcript) : [];
	const marked = parts.filter((part) => part.seconds !== null).length;
	return (
		<div className="tq-kt-group">
			<TextArea label="Bản chép lời" data-path={path} rows={8} value={talk.transcript} onChange={(e) => onChange(e.target.value)} error={error} hint="Dán cả bản chép lời. Muốn người nghe bấm để tua, đặt mốc giờ ở đầu đoạn, ví dụ [12:30]. Dòng trống ngăn hai đoạn." />
			{talk.transcript.trim() ? (
				<details className="tq-kt-preview" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
					<summary>
						Xem trước bản chép lời và mốc giờ<OfTalk no={no} />
					</summary>
					{open ? (
						<>
							<p className="tq-hint">
								{parts.length} đoạn, {marked} đoạn có mốc giờ.{marked === 0 ? " Chưa có mốc giờ thì trang vẫn hiện chữ, nhưng không bấm để tua được." : ""}
							</p>
							<ol className="tq-kt-lines" tabIndex={0} aria-label="Bản chép lời xem trước">
								{parts.map((part, i) => (
									<li key={i}>
										{part.mark ? <span className="tq-kt-mark">{part.mark}</span> : null}
										<span>{part.text}</span>
									</li>
								))}
							</ol>
						</>
					) : null}
				</details>
			) : null}
			{talk.transcript.trim() && !readOnly ? <Subtitles talk={talk} no={no} /> : null}
		</div>
	);
}

function Points({ talk, no, path, error, readOnly, instanceId, aiAvailable, change }: { talk: EventTalk; no: number; path: string; error: (index: number) => string | undefined; readOnly: boolean; instanceId: string; aiAvailable: boolean; change: TalkChange }) {
	const [busy, setBusy] = useState(false);
	const [failure, setFailure] = useState("");
	const [said, setSaid] = useState("");
	/** Suggestions that came while there was already something in the boxes: the person says what to do with them. */
	const [offered, setOffered] = useState<string[] | null>(null);
	const land = useLanding();
	const [ask, keep] = [`goi-y-${talk.key}`, `giu-chu-${talk.key}`];
	const boxes = pointBoxes(talk.points);
	// What is in the boxes when the answer comes, not when the button was pressed.
	const latest = useRef(boxes);
	useEffect(() => {
		latest.current = boxes;
	});
	const length = talk.transcript.trim().length;
	const why = !aiAvailable ? "Máy gợi ý chưa bật trên máy chủ này. Hãy tự viết 5 ý." : length === 0 ? "Dán bản chép lời ở trên trước, rồi máy mới gợi ý được." : length > SUGGEST_MAX ? "Bản chép lời dài quá 90.000 ký tự nên máy không đọc hết được. Hãy tự viết 5 ý." : "";

	async function suggest() {
		setBusy(true);
		setFailure("");
		setSaid("");
		setOffered(null);
		try {
			const { points } = await api<SuggestedPoints>("POST", `event-instances/${encodeURIComponent(instanceId)}/suggest-points`, { transcript: talk.transcript });
			if (!points.length) setFailure("Máy không rút được ý nào từ bản chép lời này. Hãy tự viết.");
			else if (latest.current.some((point) => point.trim())) {
				setOffered(points);
				land([at(keep)], "if-lost");
			} else take(points, "all");
		} catch (caught) {
			setFailure(errorText(caught));
		} finally {
			setBusy(false);
			land([at(ask)], "if-lost");
		}
	}
	function take(points: string[], mode: "all" | "blanks") {
		change((now) => ({ ...now, points: withSuggested(now.points, points, mode) }));
		setOffered(null);
		setSaid("Đã điền gợi ý của máy. Hãy đọc lại từng ý, sửa cho đúng lời giảng rồi mới lưu.");
		land([atPath(`${path}.0`)], "if-lost");
	}

	return (
		<fieldset className="tq-kt-group" data-path={path} tabIndex={-1}>
			<legend className="tq-label">Tóm tắt 5 ý cốt lõi</legend>
			{boxes.map((point, i) => (
				<TextArea key={i} label={`Ý ${i + 1}`} data-path={`${path}.${i}`} rows={2} className="tq-input tq-kt-point" value={point} maxLength={600} error={error(i)} onChange={(e) => change((now) => ({ ...now, points: pointBoxes(now.points).map((old, k) => (k === i ? e.target.value : old)) }))} />
			))}
			{readOnly ? null : (
				<>
					<Button variant="secondary" data-focus={ask} busy={busy} disabled={!!why} onClick={() => void suggest()}>
						Gợi ý 5 ý từ bản chép lời
						<OfTalk no={no} />
					</Button>
					<p className="tq-hint">{why || "Máy chỉ đọc bản chép lời ở trên và có thể hiểu sai lời giảng."}</p>
				</>
			)}
			{failure ? <Alert kind="error">{failure}</Alert> : null}
			{said ? <Alert kind="info">{said}</Alert> : null}
			{offered ? (
				<div className="tq-alert tq-alert--warning" role="alert">
					<p className="tq-kt-ask">Các ô đang có chữ của bạn. Máy gợi ý:</p>
					<ol className="tq-kt-offer">
						{offered.map((point, i) => (
							<li key={i}>{point}</li>
						))}
					</ol>
					<div className="tq-actions">
						<Button
							variant="secondary"
							data-focus={keep}
							onClick={() => {
								setOffered(null);
								land([at(ask)]);
							}}
						>
							Giữ chữ của tôi
						</Button>
						{boxes.some((point) => !point.trim()) ? (
							<Button variant="secondary" onClick={() => take(offered, "blanks")}>
								Chỉ điền ô còn trống
							</Button>
						) : null}
						<Button variant="danger" onClick={() => take(offered, "all")}>
							Thay hết bằng gợi ý
						</Button>
					</div>
				</div>
			) : null}
		</fieldset>
	);
}

function Quotes({ talk, no, epoch, path, error, change }: { talk: EventTalk; no: number; epoch: number; path: string; error: (path: string) => string | undefined; change: TalkChange }) {
	const put = (index: number, part: Partial<EventTalk["quotes"][number]>) => change((now) => ({ ...now, quotes: now.quotes.map((quote, i) => (i === index ? { ...quote, ...part } : quote)) }));
	const land = useLanding();
	const undo = useUndo(epoch);
	const [row, more] = [(i: number) => at(`bo-trich-${talk.key}-${i}`), at(`them-trich-${talk.key}`)];
	function remove(index: number) {
		const quote = talk.quotes[index];
		change((now) => ({ ...now, quotes: now.quotes.filter((_, i) => i !== index) }));
		if (blankQuote(quote)) return land([row(Math.min(index, talk.quotes.length - 2)), more]);
		undo.offer(`Đã bỏ lời trích ${index + 1} của bài ${no}.`, index, () => change((now) => ({ ...now, quotes: putBack(now.quotes, index, quote) })), [atPath(`${path}.${index}.text`), more]);
	}
	return (
		<fieldset className="tq-kt-group" data-path={path} tabIndex={-1}>
			<legend className="tq-label">Lời trích (không bắt buộc)</legend>
			{talk.quotes.map((quote, i) => (
				<div className="tq-kt-quote" key={i} role="group" aria-label={`Phần lời trích ${i + 1}`}>
					<TextArea label={`Lời trích ${i + 1}`} data-path={`${path}.${i}.text`} rows={2} value={quote.text} maxLength={600} error={error(`quotes.${i}.text`)} onChange={(e) => put(i, { text: e.target.value })} />
					<TextField label={`Mốc giờ lời trích ${i + 1}`} data-path={`${path}.${i}.time`} value={quote.time} placeholder="12:30" inputMode="numeric" error={error(`quotes.${i}.time`)} onChange={(e) => put(i, { time: e.target.value })} />
					<Button variant="secondary" data-focus={`bo-trich-${talk.key}-${i}`} aria-label={`Bỏ lời trích ${i + 1} của bài ${no}`} onClick={() => remove(i)}>
						Bỏ
					</Button>
				</div>
			))}
			{undo.line}
			{error("quotes") ? <p className="tq-field-error">{error("quotes")}</p> : null}
			<Button
				variant="secondary"
				data-focus={`them-trich-${talk.key}`}
				disabled={talk.quotes.length >= 10}
				onClick={() => {
					change((now) => ({ ...now, quotes: [...now.quotes, { text: "", time: "" }] }));
					land([atPath(`${path}.${talk.quotes.length}.text`)], "if-lost");
				}}
			>
				Thêm lời trích
				<OfTalk no={no} />
			</Button>
		</fieldset>
	);
}

function Clips({ talk, no, epoch, path, error, change }: { talk: EventTalk; no: number; epoch: number; path: string; error?: string; change: TalkChange }) {
	const [typed, setTyped] = useState("");
	const [problem, setProblem] = useState("");
	const land = useLanding();
	const undo = useUndo(epoch);
	const { say, line } = useSaid();
	const full = talk.clips.length >= 6;
	function remove(index: number) {
		const clip = talk.clips[index];
		change((now) => ({ ...now, clips: now.clips.filter((_, i) => i !== index) }));
		say("");
		const back = () => change((now) => (now.clips.some((one) => one.youtubeId === clip.youtubeId) ? now : { ...now, clips: putBack(now.clips, index, clip) }));
		undo.offer(`Đã bỏ clip ${index + 1} của bài ${no}${clip.title.trim() ? ` (${clip.title.trim()})` : ""}.`, index, back, [atPath(`${path}.${index}.title`)]);
	}
	function add(value: string, said: boolean) {
		const id = clipOf(value);
		if (!id) {
			setProblem(said && value.trim() ? "Chưa nhận ra đường dẫn YouTube. Hãy chép lại đường dẫn từ nút Chia sẻ của video." : "");
			setTyped(value);
			return;
		}
		if (talk.clips.some((clip) => clip.youtubeId === id)) {
			setProblem("Clip này đã có trong danh sách.");
			setTyped(value);
			return;
		}
		change((now) => ({ ...now, clips: [...now.clips, { youtubeId: id, title: "" }] }));
		setTyped("");
		setProblem("");
		say(`Đã thêm clip ${talk.clips.length + 1}.`);
		// With the sixth clip the box to paste into goes away.
		land([atPath(`${path}.${talk.clips.length}.title`)], "if-lost");
	}
	return (
		<fieldset className="tq-kt-group" data-path={path} tabIndex={-1}>
			<legend className="tq-label">Clip YouTube (không bắt buộc)</legend>
			{talk.clips.map((clip, i) => (
				<div className="tq-kt-clip" key={clip.youtubeId} role="group" aria-label={`Clip ${i + 1}`}>
					<TextField label={`Tên clip ${i + 1}`} data-path={`${path}.${i}.title`} value={clip.title} maxLength={200} onChange={(e) => change((now) => ({ ...now, clips: now.clips.map((one, k) => (k === i ? { ...one, title: e.target.value } : one)) }))} />
					<OutLink className="tq-btn tq-btn--link" to={youtubeWatchUrl(clip.youtubeId)} label={`Mở clip ${i + 1} của bài ${no} ở thẻ mới`}>
						Mở clip
					</OutLink>
					<Button variant="secondary" aria-label={`Bỏ clip ${i + 1} của bài ${no}`} onClick={() => remove(i)}>
						Bỏ
					</Button>
				</div>
			))}
			{undo.line}
			{full ? (
				<p className="tq-hint">Đã đủ 6 clip.</p>
			) : (
				<TextField
					label="Dán đường dẫn YouTube"
					value={typed}
					placeholder="https://youtu.be/…"
					inputMode="url"
					error={problem || error}
					hint="Dán xong là clip được thêm ngay."
					onChange={(e) => add(e.target.value, false)}
					onBlur={(e) => add(e.target.value, true)}
				/>
			)}
			{line}
		</fieldset>
	);
}
