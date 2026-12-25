"use client";

// The album of a holding: many pictures at once from the phone or from the library. A retreat gives a hundred of them, so the album is a
// grid of thumbnails; pressing one opens its title, caption and place right under it. Pictures go in as they arrive, in the order they were
// chosen; those that failed are kept and can be sent again. Works on the holding's document only: nothing here talks to a post.
import { Fragment, useEffect, useId, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { MAX_GALLERY_ITEMS, type EventGalleryItem } from "@/libs/eventSeries/document";
import { useAdmin } from "../AdminProvider";
import type { MediaItem } from "../media/imageTools";
import { libraryQueue } from "../media/libraryQueue";
import { MediaPicker } from "../media/MediaPicker";
import { UploadProgress, useQueueBusy } from "../media/UploadProgress";
import { preparePicture, sendOrFind } from "../media/uploadPicture";
import { placeArrived, takeBatch, UPLOAD_MAX } from "../media/uploadQueue";
import { useUploads } from "../media/useUploads";
import { moveItem } from "../post-gallery/logic";
import { Alert, Button, errorText, TextArea, TextField } from "../ui";
import { at, atPath, useLanding, useUndo, type DocForm } from "./kit";
import { putBack } from "./logic";

const words = (count: number) => `${count} ảnh`;

export function EventGallery({ form, onUploading }: { form: DocForm; onUploading: (busy: boolean) => void }) {
	const { doc, update, media, addMedia, readOnly, error } = form;
	const { can } = useAdmin();
	const inputId = useId();
	const pickButton = useRef<HTMLButtonElement>(null);
	const count = useRef(doc.gallery.length);
	const [notice, setNotice] = useState<{ kind: "success" | "warning"; text: string } | null>(null);
	const [picking, setPicking] = useState(false);
	const [over, setOver] = useState(false);
	const [openId, setOpenId] = useState("");
	const [live, setLive] = useState("");
	const land = useLanding();
	const undo = useUndo(form.epoch);
	const items = doc.gallery;
	const editable = !readOnly;

	useEffect(() => {
		count.current = doc.gallery.length;
	});
	/** What the album held when the upload began. */
	const before = useRef<ReadonlySet<string>>(new Set());
	/** Puts pictures into the album, without repeats and within the limit: at the end, or, with the `order` of an upload, where they were chosen. */
	function append(list: MediaItem[], order: MediaItem[] = []) {
		addMedia(Object.fromEntries(list.map((item) => [item.id, { url: item.url, thumbUrl: item.thumbUrl }])));
		const fresh = list.map((item): EventGalleryItem => ({ mediaId: item.id, title: "", caption: "" }));
		const place = { order: order.map((item) => item.id), before: before.current, max: MAX_GALLERY_ITEMS };
		update((now) => ({ ...now, gallery: placeArrived(now.gallery, fresh, place).items }));
	}
	const pickerBusy = useQueueBusy(libraryQueue);

	const uploads = useUploads<MediaItem>({
		enabled: editable && can("media", "create"),
		steps: (target) => ({
			prepare: (file) => preparePicture(file, target),
			send: async (form) => {
				const { media, found } = await sendOrFind(form);
				return { value: media, status: found ? "duplicate" : "done" };
			},
			explain: errorText,
			onReady: append,
		}),
		onEnd: ({ values, failed, stopped }) => {
			if (!failed && !stopped) uploads.queue.clear();
			// The file box was off meanwhile, and the button pressed is gone.
			land([at("album-tep"), at("album-kho")], "if-lost");
			if (values.length) setNotice((old) => old ?? { kind: "success", text: `Đã đưa ${words(values.length)} vào album. Bấm Lưu nháp để giữ lại.` });
		},
	});
	const { busy } = uploads;
	useEffect(() => {
		onUploading(busy);
	}, [busy, onUploading]);

	function run(chosen: File[]) {
		if (busy || !editable || chosen.length === 0) return;
		const room = Math.max(0, MAX_GALLERY_ITEMS - count.current);
		const { taken, left } = takeBatch(chosen, room);
		const why = room < UPLOAD_MAX ? `Album chứa tối đa ${words(MAX_GALLERY_ITEMS)}` : `Mỗi lần tải tối đa ${words(UPLOAD_MAX)}`;
		setNotice(left ? { kind: "warning", text: `${why}, nên ${words(left)} không được tải.` } : null);
		before.current = new Set(items.map((item) => item.mediaId));
		uploads.start(taken);
	}

	function onChoose(event: ChangeEvent<HTMLInputElement>) {
		const files = Array.from(event.target.files ?? []);
		event.target.value = "";
		run(files);
	}
	function onDrop(event: DragEvent<HTMLDivElement>) {
		event.preventDefault();
		setOver(false);
		run(Array.from(event.dataTransfer.files).filter((file) => file.type.startsWith("image/")));
	}
	function closePicker() {
		setPicking(false);
		pickButton.current?.focus();
	}
	const patch = (id: string, part: Partial<EventGalleryItem>) => update((now) => ({ ...now, gallery: now.gallery.map((item) => (item.mediaId === id ? { ...item, ...part } : item)) }));
	function move(from: number, to: number) {
		const place = Math.max(0, Math.min(items.length - 1, to));
		if (place === from) return;
		update((now) => ({ ...now, gallery: moveItem(now.gallery, from, place) }));
		setLive(`Ảnh đã sang vị trí ${place + 1} trên ${items.length}.`);
	}
	function remove(index: number) {
		const item = items[index];
		setOpenId("");
		update((now) => ({ ...now, gallery: now.gallery.filter((one) => one.mediaId !== item.mediaId) }));
		const photo = (i: number) => `${atPath(`gallery.${i}`)} button`;
		if (!item.title.trim() && !item.caption.trim()) {
			setLive(`Đã gỡ ảnh ${index + 1} khỏi album. Ảnh vẫn nằm trong thư viện.`);
			return land([photo(Math.min(index, items.length - 2)), at("album-kho")]);
		}
		setLive("");
		const back = () => update((now) => (now.gallery.some((one) => one.mediaId === item.mediaId) ? now : { ...now, gallery: putBack(now.gallery, index, item) }));
		undo.offer(`Đã bỏ ảnh ${index + 1} cùng chú thích. Ảnh vẫn nằm trong thư viện.`, index, back, [photo(index)]);
	}

	return (
		<div className="tq-kt-group" data-path="gallery" tabIndex={-1} role="group" aria-label="Album ảnh">
			<p className="tq-label">Album ảnh ({items.length})</p>
			{error("gallery") ? <Alert kind="error">{error("gallery")}</Alert> : null}
			{editable ? (
				<div
					className={`tq-gal-drop${over ? " tq-gal-drop--over" : ""}`}
					onDragOver={(event) => {
						if (!event.dataTransfer.types.includes("Files")) return;
						event.preventDefault();
						setOver(true);
					}}
					onDragLeave={() => setOver(false)}
					onDrop={onDrop}
				>
					{can("media", "create") ? (
						<>
							<label htmlFor={inputId} className="tq-label">
								Tải ảnh mới (chọn được nhiều ảnh một lần)
							</label>
							<input id={inputId} data-focus="album-tep" type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif" onChange={onChoose} disabled={busy} />
							<p className="tq-hint">Ảnh được thu nhỏ trước khi tải. Tối đa {words(UPLOAD_MAX)} mỗi lần, {words(MAX_GALLERY_ITEMS)} một album.</p>
							{uploads.line}
						</>
					) : (
						<p className="tq-hint">Bạn chưa có quyền tải ảnh mới, nhưng vẫn chọn được ảnh trong thư viện.</p>
					)}
					<button ref={pickButton} data-focus="album-kho" type="button" className="tq-btn tq-btn--secondary tq-pick-open" aria-expanded={picking} disabled={picking && pickerBusy} onClick={() => setPicking((now) => !now)}>
						Chọn nhiều ảnh từ kho Media
					</button>
				</div>
			) : null}
			{editable && picking ? (
				<MediaPicker
					onCancel={closePicker}
					onPickMany={(chosen) => {
						const had = new Set(items.map((item) => item.mediaId));
						const again = chosen.filter((item) => had.has(item.id)).length;
						append(chosen);
						setNotice({ kind: again ? "warning" : "success", text: `Đã đưa ${words(chosen.length - again)} vào album.${again ? ` ${words(again)} đã có sẵn trong album nên được bỏ qua.` : ""} Bấm Lưu nháp để giữ lại.` });
						closePicker();
					}}
				/>
			) : null}
			<UploadProgress
				uploads={uploads}
				onRetry={(only) => {
					setNotice(null);
					uploads.retry(only);
				}}
				duplicateText="ảnh đã có, dùng bản có sẵn"
			/>
			{notice ? <Alert kind={notice.kind}>{notice.text}</Alert> : null}
			{items.length ? (
				<ol className="tq-kt-album" aria-label="Ảnh trong album">
					{items.map((item, index) => {
						const pic = media[item.mediaId];
						const open = openId === item.mediaId;
						return (
							<Fragment key={item.mediaId}>
								{undo.index === index ? <li className="tq-kt-photo-undo">{undo.line}</li> : null}
								<li className={open ? "tq-kt-photo tq-kt-photo--open" : "tq-kt-photo"} data-path={`gallery.${index}`}>
									<button type="button" className="tq-kt-photo-btn" aria-expanded={open} aria-label={`Ảnh ${index + 1}${item.title ? `: ${item.title}` : ""}`} onClick={() => setOpenId(open ? "" : item.mediaId)}>
										{pic ? <img src={pic.thumbUrl || pic.url} alt="" loading="lazy" decoding="async" /> : <span className="tq-kt-photo-lost">Ảnh không còn trong thư viện</span>}
										<span className="tq-kt-photo-no" aria-hidden="true">
											{index + 1}
										</span>
									</button>
									{open ? (
										<div className="tq-kt-photo-edit" role="group" aria-label={`Sửa ảnh ${index + 1}`}>
											<div className="tq-kt-two">
												<TextField label="Tiêu đề ảnh" value={item.title} maxLength={200} disabled={!editable} onChange={(e) => patch(item.mediaId, { title: e.target.value })} />
												<PlaceField
													index={index}
													length={items.length}
													disabled={!editable}
													onMove={(to, next) => {
														move(index, to);
														land([next, at("anh-vi-tri")]);
													}}
												/>
											</div>
											<TextArea label="Chú thích" rows={2} value={item.caption} maxLength={1000} disabled={!editable} onChange={(e) => patch(item.mediaId, { caption: e.target.value })} />
											{editable ? (
												<div className="tq-actions">
													<Button
														variant="secondary"
														data-focus="anh-truoc"
														disabled={index === 0}
														onClick={() => {
															move(index, index - 1);
															land([at("anh-truoc"), at("anh-sau")]);
														}}
													>
														Lên trước
													</Button>
													<Button
														variant="secondary"
														data-focus="anh-sau"
														disabled={index === items.length - 1}
														onClick={() => {
															move(index, index + 1);
															land([at("anh-sau"), at("anh-truoc")]);
														}}
													>
														Xuống sau
													</Button>
													<Button
														variant="secondary"
														disabled={doc.coverMediaId === item.mediaId}
														onClick={() => {
															update((now) => ({ ...now, coverMediaId: item.mediaId }));
															setLive(`Ảnh ${index + 1} là ảnh bìa của kỳ.`);
															land([at("anh-sau"), at("anh-truoc"), `${atPath(`gallery.${index}`)} button`]);
														}}
													>
														{doc.coverMediaId === item.mediaId ? "Đang là ảnh bìa" : "Đặt làm ảnh bìa"}
													</Button>
													<Button variant="secondary" onClick={() => remove(index)}>
														Gỡ khỏi album
													</Button>
												</div>
											) : null}
										</div>
									) : null}
								</li>
							</Fragment>
						);
					})}
					{undo.index >= items.length ? <li className="tq-kt-photo-undo">{undo.line}</li> : null}
				</ol>
			) : (
				<>
					{undo.line}
					<p className="tq-hint">Album chưa có ảnh.</p>
				</>
			)}
			{items.length ? <p className="tq-hint">Bấm vào một ảnh để ghi chú thích, đổi thứ tự hoặc gỡ khỏi album.</p> : null}
			<p className="tq-gal-sr" role="status">
				{live}
			</p>
		</div>
	);
}

/** The place of a picture as a number. It moves at Enter, or when the box is left: `next` is then where the person went. */
function PlaceField({ index, length, disabled, onMove }: { index: number; length: number; disabled: boolean; onMove: (to: number, next: Element | null) => void }) {
	const [typed, setTyped] = useState<string | null>(null);
	function commit(next: Element | null) {
		const to = Math.max(1, Math.min(length, Math.round(Number(typed)))) - 1;
		setTyped(null);
		if (typed && Number.isFinite(to) && to !== index) onMove(to, next);
	}
	return (
		<TextField
			label={`Vị trí (1 đến ${length})`}
			data-focus="anh-vi-tri"
			type="number"
			min={1}
			max={length}
			value={typed ?? String(index + 1)}
			disabled={disabled}
			onChange={(e) => setTyped(e.target.value)}
			onBlur={(e) => commit(e.relatedTarget)}
			onKeyDown={(e) => {
				if (e.key !== "Enter") return;
				e.preventDefault();
				commit(null);
			}}
		/>
	);
}
