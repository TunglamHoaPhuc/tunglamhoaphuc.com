"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore, type ChangeEvent, type DragEvent } from "react";
import { useAdmin } from "../AdminProvider";
import { errorText } from "../ui";
import { libraryQueue } from "./libraryQueue";
import { SMALL_PICTURE_ADVICE } from "./smallPicture";
import { UploadProgress } from "./UploadProgress";
import { duplicateOf, preparePicture, sendPicture } from "./uploadPicture";
import { countRows, takeBatch, UPLOAD_MAX } from "./uploadQueue";
import { useUploads } from "./useUploads";

/** How many boxes are on the page: two pickers can be open at once. */
let boxes = 0;
/** Pictures are on their way, failed or were stopped. */
const unfinished = () => {
	const { failed, stopped, left } = countRows(libraryQueue.getState().rows);
	return failed + stopped + left > 0;
};

/**
 * Drag-and-drop or choose pictures; they go up through the library's own queue (libraryQueue.ts), each with its own status line.
 * `hidden` puts the box out of sight; an upload that is running or left something undone stays on screen. `onDone`: an upload ended.
 */
export function UploadZone({ folderId, onDone, onUseExisting, hidden = false }: { folderId: string | null; onDone: () => void; onUseExisting?: (id: string) => void; hidden?: boolean }) {
	const { can } = useAdmin();
	const inputId = useId();
	const mayUpload = can("media", "create");
	const [over, setOver] = useState(false);
	// Opened from an article or a holding with no folder chosen, the pictures go to the folder of that article or holding.
	const uploads = useUploads<string>({
		enabled: mayUpload,
		queue: libraryQueue,
		folderId,
		steps: (target) => ({
			prepare: (file) => preparePicture(file, target),
			send: async (form) => {
				try {
					return { value: (await sendPicture(form)).id, status: "done" };
				} catch (error) {
					const existingId = duplicateOf(error);
					if (!existingId) throw error;
					return { value: null, status: "duplicate", message: errorText(error), existingId };
				}
			},
			explain: errorText,
		}),
	});
	const { busy } = uploads;
	const open = useSyncExternalStore(libraryQueue.subscribe, unfinished, unfinished);
	// Told by the queue and not by the box that began the upload: that one may have been closed since.
	const was = useRef(busy);
	const done = useRef(onDone);
	useEffect(() => {
		done.current = onDone;
	});
	useEffect(() => {
		if (was.current && !busy) done.current();
		was.current = busy;
	}, [busy]);
	// The list goes with the last box; an upload still running keeps it.
	useEffect(() => {
		boxes++;
		return () => {
			if (--boxes || libraryQueue.isBusy()) return;
			libraryQueue.say([]);
			libraryQueue.clear();
		};
	}, []);

	if (!mayUpload) return null;

	function run(chosen: File[]) {
		const { taken, left } = takeBatch(chosen);
		uploads.start(taken, left ? `Mỗi lần tải tối đa ${UPLOAD_MAX} ảnh; ${left} ảnh còn lại chưa được tải. Hãy chọn lại phần đó sau.` : "");
	}

	function onChoose(event: ChangeEvent<HTMLInputElement>) {
		const files = Array.from(event.target.files ?? []);
		event.target.value = "";
		run(files);
	}

	function onDrop(event: DragEvent<HTMLDivElement>) {
		event.preventDefault();
		setOver(false);
		run(Array.from(event.dataTransfer.files));
	}

	return (
		<div>
			<div
				hidden={hidden}
				onDragOver={(event) => {
					event.preventDefault();
					setOver(true);
				}}
				onDragLeave={() => setOver(false)}
				onDrop={onDrop}
				style={{
					border: "2px dashed var(--tq-line)",
					borderRadius: "var(--tq-radius)",
					padding: 16,
					background: over ? "var(--tq-accent-soft)" : "var(--tq-card)",
				}}
			>
				<p style={{ margin: "0 0 8px" }}>Kéo thả ảnh vào đây, hoặc chọn từ máy.</p>
				<label htmlFor={inputId} className="tq-label">Chọn ảnh để tải lên (JPEG, PNG, WebP, GIF; tối đa {UPLOAD_MAX} ảnh mỗi lần, 15 MB mỗi ảnh)</label>
				<input id={inputId} type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif" onChange={onChoose} disabled={busy} style={{ maxWidth: "100%" }} />
				<p className="tq-hint" style={{ margin: "8px 0 0" }}>
					Ảnh lớn được thu nhỏ về tối đa 2560 px ở cạnh dài trước khi tải. {folderId ? "Ảnh mới vào thư mục đang chọn." : uploads.automatic ? "" : "Ảnh mới chưa thuộc thư mục nào."}
				</p>
				{uploads.line}
			</div>

			{!hidden || open ? (
				<UploadProgress
					uploads={uploads}
					onUseExisting={onUseExisting}
					advice={`${SMALL_PICTURE_ADVICE} Ảnh nhỏ vẫn tải lên được bình thường.`}
				/>
			) : null}
		</div>
	);
}
