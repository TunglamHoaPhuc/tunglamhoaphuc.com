"use client";

// Thư viện ảnh của một bài viết: kéo thả hoặc chọn nhiều ảnh (25 ảnh mỗi lần, tải song song 3), mỗi ảnh được tối ưu
// rồi tải lên thư viện media, sắp xếp bằng kéo thả hoặc nút lên/xuống, sửa tiêu đề và chú thích, gỡ ảnh khỏi bài
// (ảnh vẫn nằm trong thư viện media), rồi bấm "Lưu thư viện". Mọi phản hồi là khối nằm trong luồng trang.
import { useCallback, useEffect, useId, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { api, ApiClientError } from "../api";
import { useAdmin } from "../AdminProvider";
import { appendVariants, formatBytes, postForm, prepareImage, type MediaItem } from "../media/imageTools";
import { MediaPicker } from "../media/MediaPicker";
import { countSmall, SMALL_PICTURE_ADVICE, smallPictureNote } from "../media/smallPicture";
import { Alert, Button, errorText, Loading } from "../ui";
import { addPicked, BATCH_MAX, capAt, GALLERY_MAX, galleryDirty, mergeUploaded, moveItem, PARALLEL, pickedMessage, removeItem, sizeSaving, toEntries, type GalleryItem, type GalleryState } from "./logic";
import type { VersionLink } from "./versionLink";

type Status = "waiting" | "preparing" | "uploading" | "done" | "duplicate" | "error";
type Row = { key: number; name: string; status: Status; message: string; before: number; after: number | null };

const STATUS_TEXT: Record<Status, string> = { waiting: "đang chờ", preparing: "đang tối ưu", uploading: "đang tải", done: "xong", duplicate: "ảnh đã có, dùng bản có sẵn", error: "lỗi" };
const TITLE_MAX = 200;
const CAPTION_MAX = 1000;

let rowKey = 0;
/** What the panel starts from on the "Thêm bài" screen: no post yet, so nothing is read or written here. */
const NOTHING_SAVED: GalleryState = { postId: "", albumId: null, version: 0, items: [], canUpdate: true };
/** The list of a post that does not exist yet: the screen that makes the post holds it and writes it. */
export type GalleryDraft = { items: GalleryItem[]; uploading: boolean };
const path = (postId: string) => `posts/${encodeURIComponent(postId)}/gallery`;
const toItem = (media: MediaItem): GalleryItem => ({ mediaId: media.id, title: "", caption: "", url: media.url, thumbUrl: media.thumbUrl, width: media.width, height: media.height, sizeBytes: media.sizeBytes });

/**
 * With `postId` the panel reads and saves the gallery of that post by itself. With `postId` null (a new post) it only keeps the list and
 * tells it to `onDraft`; `saveLabel` is the name of the button of that screen that writes it.
 * `versions` is shared with the screen that saves the text of the same post (see versionLink.ts); `onSaved` tells it that the version moved.
 */
export function PostGalleryPanel({ postId, disabled, onDraft, saveLabel = "Lưu thư viện", versions, onSaved }: { postId: string | null; disabled?: boolean; onDraft?: (draft: GalleryDraft) => void; saveLabel?: string; versions?: VersionLink; onSaved?: () => void }) {
	const { can } = useAdmin();
	const inputId = useId();
	const alive = useRef(true);
	const [state, setState] = useState<GalleryState | null>(postId ? null : NOTHING_SAVED);
	const [items, setItems] = useState<GalleryItem[]>([]);
	const [loading, setLoading] = useState(postId !== null);
	const [loadError, setLoadError] = useState("");
	const [saving, setSaving] = useState(false);
	const [saveError, setSaveError] = useState("");
	const [itemsError, setItemsError] = useState("");
	const [conflict, setConflict] = useState(false);
	const [savedAt, setSavedAt] = useState(false);
	const [rows, setRows] = useState<Row[]>([]);
	const [uploading, setUploading] = useState(false);
	const [notice, setNotice] = useState("");
	const [over, setOver] = useState(false);
	const [dragIndex, setDragIndex] = useState<number | null>(null);
	const [dropIndex, setDropIndex] = useState<number | null>(null);
	const [live, setLive] = useState("");
	const [picking, setPicking] = useState(false);
	const [picked, setPicked] = useState<{ kind: "success" | "warning"; text: string } | null>(null);
	const pickButton = useRef<HTMLButtonElement>(null);
	// The list as it is now: an upload that ends after pictures were picked from the library counts them too.
	const itemsRef = useRef(items);
	useEffect(() => {
		itemsRef.current = items;
	});

	const apply = useCallback((next: GalleryState) => {
		versions?.read("gallery", next.version);
		setState(next);
		setItems(next.items);
		setConflict(false);
		setSaveError("");
		setItemsError("");
		setLoadError("");
	}, [versions]);

	// The button path: asks again and replaces what is on screen with the newest saved gallery.
	const reload = useCallback(async () => {
		if (!postId) return;
		setLoading(true);
		try {
			const next = await api<GalleryState>("GET", path(postId));
			if (alive.current) apply(next);
		} catch (caught) {
			if (alive.current) setLoadError(errorText(caught));
		} finally {
			if (alive.current) setLoading(false);
		}
	}, [postId, apply]);

	useEffect(() => {
		alive.current = true;
		if (postId) {
			api<GalleryState>("GET", path(postId))
				.then((next) => {
					if (alive.current) apply(next);
				})
				.catch((caught) => {
					if (alive.current) setLoadError(errorText(caught));
				})
				.finally(() => {
					if (alive.current) setLoading(false);
				});
		}
		return () => {
			alive.current = false;
		};
	}, [postId, apply]);

	useEffect(() => {
		onDraft?.({ items, uploading });
	}, [onDraft, items, uploading]);

	const editable = !disabled && !!state?.canUpdate && can("postGallery", "update");
	const dirty = state ? galleryDirty(items, state.items) : false;
	const full = items.length >= GALLERY_MAX;
	const small = countSmall(items);

	const edit = (change: (old: GalleryItem[]) => GalleryItem[]) => {
		setItems(change);
		setSavedAt(false);
	};

	function closePicker() {
		setPicking(false);
		pickButton.current?.focus();
	}

	function pickMany(chosen: MediaItem[]) {
		const result = addPicked(items, chosen.map(toItem));
		if (result.added) edit(() => result.items);
		setPicked({ kind: result.duplicates || result.dropped ? "warning" : "success", text: pickedMessage(result) });
		closePicker();
	}

	function move(from: number, to: number, label: string) {
		if (to < 0 || to >= items.length || from === to) return;
		edit((old) => moveItem(old, from, to));
		setLive(`Đã chuyển ảnh "${label}" tới vị trí ${to + 1} trên ${items.length}.`);
	}

	async function fetchExisting(id: string): Promise<GalleryItem | null> {
		try {
			return toItem(await api<MediaItem>("GET", `media/${encodeURIComponent(id)}`));
		} catch {
			return null;
		}
	}

	async function processOne(key: number, file: File): Promise<GalleryItem | null> {
		const patch = (change: Partial<Row>) => {
			if (alive.current) setRows((old) => old.map((row) => (row.key === key ? { ...row, ...change } : row)));
		};
		patch({ status: "preparing" });
		try {
			const prepared = await prepareImage(file);
			patch({ status: "uploading", after: prepared.blob.size });
			const form = new FormData();
			form.append("file", prepared.blob, prepared.name);
			await appendVariants(form, file, { width: prepared.width, height: prepared.height, bytes: prepared.blob.size });
			const media = await postForm<MediaItem>("POST", "media", form);
			patch({ status: "done" });
			return toItem(media);
		} catch (caught) {
			if (caught instanceof ApiClientError && caught.code === "duplicate" && caught.fields?.id) {
				const existing = await fetchExisting(caught.fields.id);
				if (existing) {
					patch({ status: "duplicate" });
					return existing;
				}
			}
			patch({ status: "error", message: errorText(caught) });
			return null;
		}
	}

	async function run(chosen: File[]) {
		if (uploading || !editable || chosen.length === 0) return;
		const room = GALLERY_MAX - items.length;
		const take = Math.min(BATCH_MAX, room);
		if (take <= 0) {
			setNotice(`Thư viện đã đủ ${GALLERY_MAX} ảnh. Hãy gỡ bớt ảnh trước khi thêm.`);
			return;
		}
		const files = chosen.slice(0, take);
		setPicked(null);
		setNotice(files.length < chosen.length ? `Mỗi lần chỉ thêm tối đa ${Math.min(BATCH_MAX, room)} ảnh; ${chosen.length - files.length} ảnh còn lại chưa được tải. Hãy chọn lại phần còn lại sau.` : "");
		const entries = files.map((file) => ({ key: ++rowKey, file }));
		setRows(entries.map(({ key, file }): Row => ({ key, name: file.name, status: "waiting", message: "", before: file.size, after: null })));
		setUploading(true);
		const results: (GalleryItem | null)[] = new Array(entries.length).fill(null);
		let next = 0;
		try {
			const worker = async () => {
				while (next < entries.length) {
					const at = next++;
					results[at] = await processOne(entries[at].key, entries[at].file);
				}
			};
			await Promise.all(Array.from({ length: Math.min(PARALLEL, entries.length) }, worker));
		} finally {
			if (alive.current) setUploading(false);
		}
		if (!alive.current) return;
		const got = results.filter((r): r is GalleryItem => r !== null);
		if (got.length) {
			const over = mergeUploaded(itemsRef.current, got).length - GALLERY_MAX;
			if (over > 0) setNotice(`Thư viện chứa tối đa ${GALLERY_MAX} ảnh: ${over} ảnh vừa tải không được thêm vào bài (vẫn nằm trong thư viện media).`);
			edit((old) => capAt(mergeUploaded(old, got), GALLERY_MAX));
			setLive(`Đã thêm ${got.length} ảnh vào danh sách. Bấm "${saveLabel}" để ghi vào bài.`);
		}
	}

	function onChoose(event: ChangeEvent<HTMLInputElement>) {
		const files = Array.from(event.target.files ?? []);
		event.target.value = "";
		void run(files);
	}

	function onDropFiles(event: DragEvent<HTMLDivElement>) {
		event.preventDefault();
		setOver(false);
		void run(Array.from(event.dataTransfer.files).filter((file) => file.type.startsWith("image/")));
	}

	async function save() {
		if (!postId || !state || saving) return;
		setSaving(true);
		setSaveError("");
		setItemsError("");
		setSavedAt(false);
		setPicked(null);
		const write = async () => {
			const version = versions?.version("gallery") ?? state.version;
			const next = await api<GalleryState>("PUT", path(postId), { version, items: toEntries(items) });
			versions?.wrote("gallery", version, next.version);
			return next;
		};
		try {
			const next = await (versions ? versions.inTurn(write) : write());
			if (!alive.current) return;
			onSaved?.();
			setState(next);
			setItems((now) => (now === items ? next.items : now)); // what was changed while the save was on its way stays
			setConflict(false);
			setSavedAt(true);
		} catch (caught) {
			if (!alive.current) return;
			if (caught instanceof ApiClientError && caught.status === 409) setConflict(true);
			else if (caught instanceof ApiClientError && caught.status === 400) {
				setItemsError(caught.fields?.items ?? "");
				setSaveError(caught.message);
			} else setSaveError(errorText(caught));
		} finally {
			if (alive.current) setSaving(false);
		}
	}

	if (loading && !state) return <Loading label="Đang tải thư viện ảnh…" />;
	if (loadError && !state) {
		return (
			<div>
				<Alert kind="error">{loadError}</Alert>
				<Button variant="secondary" onClick={() => void reload()}>Thử lại</Button>
			</div>
		);
	}

	return (
		<div className="tq-gal">
			{editable ? (
				<div
					className={`tq-gal-drop${over ? " tq-gal-drop--over" : ""}`}
					onDragOver={(event) => {
						if (event.dataTransfer.types.includes("Files")) {
							event.preventDefault();
							setOver(true);
						}
					}}
					onDragLeave={() => setOver(false)}
					onDrop={onDropFiles}
				>
					<p className="tq-gal-drop-title">Kéo thả ảnh vào đây, hoặc chọn từ máy.</p>
					<label htmlFor={inputId} className="tq-label">Chọn ảnh thêm vào thư viện (JPEG, PNG, WebP, GIF; tối đa {BATCH_MAX} ảnh mỗi lần)</label>
					<input id={inputId} type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif" onChange={onChoose} disabled={uploading || full} />
					<p className="tq-hint">Ảnh được thu nhỏ và nén trước khi tải. Thư viện chứa tối đa {GALLERY_MAX} ảnh; hiện có {items.length}.</p>
					<button ref={pickButton} type="button" className="tq-btn tq-btn--secondary tq-pick-open" aria-expanded={picking} disabled={full && !picking} onClick={() => setPicking((now) => !now)}>
						Chọn nhiều ảnh từ kho Media
					</button>
				</div>
			) : (
				<Alert kind="info">Bạn chỉ xem được thư viện ảnh của bài này.</Alert>
			)}

			{editable && picking ? <MediaPicker onPickMany={pickMany} onCancel={closePicker} /> : null}
			{picked ? <Alert kind={picked.kind}>{picked.text}</Alert> : null}
			{notice ? <Alert kind="warning">{notice}</Alert> : null}

			{rows.length ? (
				<ul className="tq-gal-progress" aria-label="Tiến trình tải ảnh">
					{rows.map((row) => (
						<li key={row.key}>
							<span className="tq-gal-name">{row.name}</span>
							<span className={`tq-badge ${row.status === "done" ? "tq-badge--ok" : row.status === "error" ? "tq-badge--danger" : row.status === "duplicate" ? "tq-badge--warn" : ""}`}>{STATUS_TEXT[row.status]}</span>
							{row.after !== null ? (
								<span className="tq-muted">
									{formatBytes(row.before)} → {formatBytes(row.after)}
									{sizeSaving(row.before, row.after) > 0 ? ` (nhẹ hơn ${sizeSaving(row.before, row.after)}%)` : ""}
								</span>
							) : null}
							{row.message ? <span className="tq-gal-err">{row.message}</span> : null}
						</li>
					))}
				</ul>
			) : null}
			{uploading ? <Alert kind="info">Đang tải ảnh lên, xin đừng đóng trang.</Alert> : null}

			{conflict ? (
				<div className="tq-alert tq-alert--warning" role="alert">
					<p className="tq-gal-alert-text">Thư viện ảnh của bài này đã được người khác sửa trước khi bạn lưu. Hãy tải bản mới nhất rồi làm lại; thay đổi chưa lưu của bạn trong khối này sẽ mất.</p>
					<Button variant="secondary" onClick={() => void reload()} busy={loading}>Tải bản mới nhất</Button>
				</div>
			) : null}
			{saveError ? <Alert kind="error">{saveError}</Alert> : null}
			{itemsError && itemsError !== saveError ? <Alert kind="error">{itemsError}</Alert> : null}
			{savedAt ? <Alert kind="success">Đã lưu thư viện ảnh.</Alert> : null}

			{small ? (
				<Alert kind="warning">
					{small} ảnh trong thư viện này nhỏ, dễ bị mờ trên trang (có ghi chú dưới từng ảnh). {SMALL_PICTURE_ADVICE} Bạn vẫn lưu được bình thường.
				</Alert>
			) : null}

			{items.length === 0 ? (
				<p className="tq-muted tq-gal-empty">Bài này chưa có ảnh trong thư viện.</p>
			) : (
				<ol className="tq-gal-list" aria-label="Ảnh trong thư viện của bài">
					{items.map((item, index) => {
						const label = item.title || `ảnh ${index + 1}`;
						const base = `${inputId}-${item.mediaId}`;
						const smallNote = smallPictureNote({ name: item.url, width: item.width, height: item.height });
						return (
							<li
								key={item.mediaId}
								className={`tq-gal-item${dragIndex === index ? " tq-gal-item--drag" : ""}${dropIndex === index && dragIndex !== index ? " tq-gal-item--drop" : ""}`}
								draggable={editable}
								onDragStart={(event) => {
									if (!editable || (event.target as HTMLElement).closest("input, textarea")) {
										event.preventDefault();
										return;
									}
									event.dataTransfer.effectAllowed = "move";
									event.dataTransfer.setData("text/plain", String(index));
									setDragIndex(index);
								}}
								onDragOver={(event) => {
									if (dragIndex === null) return;
									event.preventDefault();
									setDropIndex(index);
								}}
								onDrop={(event) => {
									if (dragIndex === null) return;
									event.preventDefault();
									move(dragIndex, index, items[dragIndex].title || `ảnh ${dragIndex + 1}`);
									setDragIndex(null);
									setDropIndex(null);
								}}
								onDragEnd={() => {
									setDragIndex(null);
									setDropIndex(null);
								}}
							>
								<span className="tq-gal-no" aria-hidden="true">{index + 1}</span>
								<div className="tq-gal-thumb">
									<img src={item.thumbUrl || item.url} alt="" width={96} height={96} loading="lazy" decoding="async" draggable={false} />
								</div>
								<div className="tq-gal-fields">
									<label htmlFor={`${base}-t`} className="tq-label">Tiêu đề ảnh {index + 1}</label>
									<input id={`${base}-t`} className="tq-input" value={item.title} maxLength={TITLE_MAX} disabled={!editable} onChange={(e) => edit((old) => old.map((it, i) => (i === index ? { ...it, title: e.target.value } : it)))} />
									<label htmlFor={`${base}-c`} className="tq-label">Chú thích ảnh {index + 1}</label>
									<textarea id={`${base}-c`} className="tq-input" rows={2} value={item.caption} maxLength={CAPTION_MAX} disabled={!editable} onChange={(e) => edit((old) => old.map((it, i) => (i === index ? { ...it, caption: e.target.value } : it)))} />
									<p className="tq-hint tq-gal-meta">
										{item.width && item.height ? `${item.width} × ${item.height} px · ` : ""}
										{formatBytes(item.sizeBytes)}
									</p>
									{smallNote ? <p className="tq-hint tq-gal-meta tq-gal-small">{smallNote}</p> : null}
								</div>
								{editable ? (
									<div className="tq-gal-actions">
										<button type="button" className="tq-btn tq-btn--secondary tq-btn--small" disabled={index === 0} onClick={() => move(index, index - 1, label)} aria-label={`Đưa ${label} lên trước`}>
											Lên
										</button>
										<button type="button" className="tq-btn tq-btn--secondary tq-btn--small" disabled={index === items.length - 1} onClick={() => move(index, index + 1, label)} aria-label={`Đưa ${label} xuống sau`}>
											Xuống
										</button>
										<button
											type="button"
											className="tq-btn tq-btn--danger tq-btn--small"
											aria-label={`Gỡ ${label} khỏi bài`}
											onClick={() => {
												edit((old) => removeItem(old, index));
												setLive(`Đã gỡ ảnh "${label}" khỏi danh sách (ảnh vẫn nằm trong thư viện media).`);
											}}
										>
											Gỡ khỏi bài
										</button>
									</div>
								) : null}
							</li>
						);
					})}
				</ol>
			)}

			<p className="tq-gal-sr" role="status" aria-live="polite">{live}</p>

			{editable && !postId ? <p className="tq-hint">Ảnh ở đây được ghi vào bài khi bạn bấm “{saveLabel}”. Gỡ ảnh chỉ gỡ khỏi bài, ảnh vẫn nằm trong thư viện media.</p> : null}
			{editable && postId ? (
				<div className="tq-gal-save">
					<Button onClick={() => void save()} busy={saving} disabled={!dirty || uploading}>Lưu thư viện</Button>
					<span className="tq-muted" role="status">{dirty ? "Có thay đổi chưa lưu." : "Không có thay đổi."}</span>
					<span className="tq-hint">Gỡ ảnh chỉ gỡ khỏi bài, ảnh vẫn nằm trong thư viện media.</span>
				</div>
			) : null}
		</div>
	);
}
