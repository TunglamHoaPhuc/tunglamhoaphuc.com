"use client";

// What the person sees of an upload: how far it is, "Dừng tải", what failed with "Thử lại", the list of the pictures, and the question
// before the page is left while pictures are on their way. Only this block follows the queue picture by picture; the screen around it, which
// may show 300 pictures, is drawn again only when the upload begins and ends (useQueueBusy).
import { useRouter } from "next/navigation";
import { memo, useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { leavingHref } from "../content/editorLogic";
import { sizeSaving } from "../post-gallery/logic";
import { Alert, Button } from "../ui";
import { formatBytes } from "./imageTools";
import { countRows, UploadQueue, type QueueView, type UploadCounts, type UploadRow, type UploadStatus } from "./uploadQueue";
import type { Uploads } from "./useUploads";

const STATUS_TEXT: Record<UploadStatus, string> = { waiting: "đang chờ", preparing: "đang tối ưu", uploading: "đang tải", done: "xong", duplicate: "ảnh đã có", error: "lỗi", stopped: "chưa tải" };
const STATUS_TONE: Partial<Record<UploadStatus, string>> = { done: " tq-badge--ok", error: " tq-badge--danger", duplicate: " tq-badge--warn", stopped: " tq-badge--warn" };
/** A screen reader is told how far it is once in so many pictures. */
const SAY_EVERY = 25;

/** One queue for as long as the component lives. When it goes no more pictures begin. */
export function useUploadQueue<R>(): UploadQueue<R> {
	const [queue] = useState(() => new UploadQueue<R>());
	useEffect(() => queue.stop, [queue]);
	return queue;
}

export const useQueueBusy = (queue: QueueView): boolean => useSyncExternalStore(queue.subscribe, queue.isBusy, queue.isBusy);

/** "Đã tải 37 trên 200 ảnh. 1 ảnh lỗi." */
function summary({ total, done, failed, stopped }: UploadCounts): string {
	return [`Đã tải ${done} trên ${total} ảnh.`, failed ? `${failed} ảnh lỗi.` : "", stopped ? `${stopped} ảnh chưa tải.` : ""].filter(Boolean).join(" ");
}

/**
 * Asks before a link inside the admin takes the person away from a running upload. It listens one step after useLeaveGuard, whose question
 * about unsaved words comes first and is enough. Closing the tab gets the browser's own question.
 */
function useStayWhile(busy: boolean) {
	const [to, setTo] = useState("");
	useEffect(() => {
		if (!busy) return;
		const onUnload = (event: BeforeUnloadEvent) => {
			event.preventDefault();
			event.returnValue = "";
		};
		const onClick = (event: MouseEvent) => {
			if (event.defaultPrevented || !(event.target instanceof Element)) return;
			const anchor = event.target.closest("a[href]");
			if (!anchor) return;
			const { button, ctrlKey, metaKey, shiftKey, altKey } = event;
			const href = leavingHref({ href: anchor.getAttribute("href"), target: anchor.getAttribute("target"), download: anchor.hasAttribute("download"), button, ctrlKey, metaKey, shiftKey, altKey, origin: window.location.origin, current: window.location.pathname + window.location.search });
			if (!href) return;
			event.preventDefault();
			event.stopPropagation();
			setTo(href);
		};
		const root = document.documentElement;
		window.addEventListener("beforeunload", onUnload);
		root.addEventListener("click", onClick, true);
		return () => {
			window.removeEventListener("beforeunload", onUnload);
			root.removeEventListener("click", onClick, true);
		};
	}, [busy]);
	return { to: busy ? to : "", stay: () => setTo("") };
}

function StayQuestion({ left, onStay, onLeave }: { left: number; onStay: () => void; onLeave: () => void }) {
	const stay = useRef<HTMLButtonElement>(null);
	useEffect(() => stay.current?.focus(), []);
	return (
		<div className="tq-alert tq-alert--warning" role="alert" onKeyDown={(event) => event.key === "Escape" && onStay()}>
			<p className="tq-up-text">
				<strong>Ảnh đang tải lên.</strong> Rời trang lúc này thì {left} ảnh còn lại không được tải.
			</p>
			<div className="tq-actions">
				<button ref={stay} type="button" className="tq-btn tq-btn--primary" onClick={onStay}>
					Ở lại
				</button>
				<button type="button" className="tq-btn tq-btn--danger" onClick={onLeave}>
					Rời trang
				</button>
			</div>
		</div>
	);
}

type LineProps = { row: UploadRow; busy: boolean; duplicateText?: string; showNote: boolean; onRetry: (key: number) => void; onUseExisting?: (id: string) => void };
const Line = memo(function Line({ row, busy, duplicateText, showNote, onRetry, onUseExisting }: LineProps) {
	return (
		<li>
			<span className="tq-gal-name">{row.name}</span>
			<span className={`tq-badge${STATUS_TONE[row.status] ?? ""}`}>{row.status === "duplicate" && duplicateText ? duplicateText : STATUS_TEXT[row.status]}</span>
			{row.after !== null ? (
				<span className="tq-muted">
					{formatBytes(row.before)} → {formatBytes(row.after)}
					{sizeSaving(row.before, row.after) ? ` (nhẹ hơn ${sizeSaving(row.before, row.after)}%)` : ""}
				</span>
			) : null}
			{row.message ? <span className={row.status === "error" ? "tq-gal-err" : "tq-muted"}>{row.message}</span> : null}
			{showNote && row.note ? <span className="tq-gal-small">{row.note}</span> : null}
			{row.status === "error" && !busy ? (
				<button type="button" className="tq-btn tq-btn--secondary tq-btn--small" aria-label={`Thử lại ${row.name}`} onClick={() => onRetry(row.key)}>
					Thử lại
				</button>
			) : null}
			{row.existingId && onUseExisting ? (
				<button type="button" className="tq-btn tq-btn--link tq-btn--small" onClick={() => onUseExisting(row.existingId)}>
					Dùng ảnh có sẵn
				</button>
			) : null}
		</li>
	);
});

export function UploadProgress({ uploads, onRetry = uploads.retry, onUseExisting, duplicateText, advice }: { uploads: Uploads; /** Sends again the picture named, or all that failed or were stopped. */ onRetry?: (only?: number) => void; onUseExisting?: (id: string) => void; duplicateText?: string; /** Shows what is to know about each picture, and this once under the list. */ advice?: ReactNode }) {
	const { queue, busy } = uploads;
	const { rows, stopping, notices } = useSyncExternalStore(queue.subscribe, queue.getState, queue.getState);
	const router = useRouter();
	const guard = useStayWhile(busy);
	const box = useRef<HTMLDivElement>(null);
	const pressed = useRef(false);
	const latest = useRef(onRetry);
	useEffect(() => {
		latest.current = onRetry;
	});
	const retry = useCallback((only?: number) => {
		pressed.current = true;
		latest.current(only);
	}, []);
	// The button that was pressed goes away with the change it made: the focus moves to what took its place, not to the top of the page.
	useEffect(() => {
		if (!pressed.current) return;
		if (!busy) pressed.current = false;
		if (!document.activeElement || document.activeElement === document.body || document.activeElement.matches(":disabled")) box.current?.querySelector<HTMLElement>(".tq-up-acts button:not(:disabled)")?.focus();
	}, [busy]);

	const counts = countRows(rows);
	const telling = (
		<>
			{guard.to ? (
				<StayQuestion
					left={counts.left}
					onStay={guard.stay}
					onLeave={() => {
						queue.stop();
						router.push(guard.to);
					}}
				/>
			) : null}
			{notices.map((text) => (
				<Alert key={text} kind="warning">
					{text}
				</Alert>
			))}
			{busy ? <Alert kind="info">Đang tải ảnh lên, xin đừng đóng trang.</Alert> : null}
		</>
	);
	if (!rows.length) return notices.length ? <div className="tq-up">{telling}</div> : null;
	const settled = counts.done + counts.failed;
	const again = counts.failed + counts.stopped;
	const shown = busy ? rows : [...rows].sort((a, b) => Number(b.status === "error") - Number(a.status === "error"));
	return (
		<div className="tq-up" ref={box}>
			{telling}
			<progress className="tq-up-bar" value={settled} max={counts.total} aria-label="Tiến độ tải ảnh" />
			<div className="tq-up-head">
				<p className="tq-up-text">
					{summary(counts)}
					{stopping ? " Đang dừng, chờ nốt ảnh đang gửi." : ""}
				</p>
				<div className="tq-up-acts">
					{busy ? (
						<Button
							variant="secondary"
							disabled={stopping}
							onClick={() => {
								pressed.current = true;
								queue.stop();
							}}
						>
							Dừng tải
						</Button>
					) : null}
					{!busy && again ? (
						<Button variant="secondary" onClick={() => retry()}>
							{counts.failed ? `Tải lại ${again} ảnh` : `Tải tiếp ${again} ảnh`}
						</Button>
					) : null}
					{!busy ? (
						<Button variant="link" onClick={queue.clear}>
							Ẩn danh sách
						</Button>
					) : null}
				</div>
			</div>
			<ul className="tq-gal-progress tq-up-list" aria-label="Tiến trình tải ảnh" tabIndex={rows.length > 6 ? 0 : undefined}>
				{shown.map((row) => (
					<Line key={row.key} row={row} busy={busy} duplicateText={duplicateText} showNote={!!advice} onRetry={retry} onUseExisting={onUseExisting} />
				))}
			</ul>
			{advice && rows.some((row) => row.note) ? <p className="tq-hint">{advice}</p> : null}
			<p className="tq-gal-sr" role="status">
				{busy ? (settled >= SAY_EVERY ? `Đã tải ${settled - (settled % SAY_EVERY)} trên ${counts.total} ảnh.` : `Bắt đầu tải ${counts.total} ảnh.`) : summary(counts)}
			</p>
		</div>
	);
}
