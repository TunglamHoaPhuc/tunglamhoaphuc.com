"use client";

import { useId, useState } from "react";
import { api, apiList } from "../api";
import { useAdmin } from "../AdminProvider";
import { Alert, Badge, EmptyState, errorText, Loading, Pager } from "../ui";
import { addSelected, toggleSelected } from "./selection";
import { flattenFolders, useDebounced, useLoader, usePage, type FolderList, type MediaItem } from "./imageTools";
import { UploadZone } from "./UploadZone";

/** The thumbnails of a list of pictures: each one is a button; `selectedId` marks the one that is open. */
export function MediaGrid({ items, selectedId, onOpen, busy }: { items: MediaItem[]; selectedId?: string | null; onOpen: (item: MediaItem) => void; busy?: boolean }) {
	return (
		<ul aria-busy={busy || undefined} style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: 10, opacity: busy ? 0.6 : 1 }}>
			{items.map((item) => {
				const active = selectedId === item.id;
				return (
					<li key={item.id}>
						<button
							type="button"
							onClick={() => onOpen(item)}
							aria-label={`${item.title || item.filename}${item.usageCount ? `, đang dùng ${item.usageCount} chỗ` : ""}`}
							aria-pressed={selectedId === undefined ? undefined : active}
							style={{
								display: "block",
								width: "100%",
								padding: 6,
								textAlign: "left",
								font: "inherit",
								color: "inherit",
								cursor: "pointer",
								background: active ? "var(--tq-accent-soft)" : "var(--tq-card)",
								border: `2px solid ${active ? "var(--tq-accent)" : "var(--tq-line)"}`,
								borderRadius: "var(--tq-radius)",
							}}
						>
							<span style={{ display: "block", aspectRatio: "1 / 1", background: "var(--tq-line-soft)", borderRadius: 6, overflow: "hidden" }}>
								<img src={item.thumbUrl || item.url} alt={item.alt || item.filename} loading="lazy" decoding="async" width={140} height={140} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
							</span>
							<span style={{ display: "block", marginTop: 6, fontSize: 13, wordBreak: "break-all", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={item.filename}>
								{item.filename}
							</span>
							<span style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 4 }}>
								{item.source === "imported" ? <Badge>Ảnh cũ</Badge> : null}
								{item.usageCount > 0 ? <Badge tone="ok">Đang dùng ×{item.usageCount}</Badge> : null}
							</span>
						</button>
					</li>
				);
			})}
		</ul>
	);
}

/** The same thumbnails with a tick box on each: the whole tile is the label of a real checkbox (Tab moves to it, Space ticks it). */
function MediaTickGrid({ items, selected, onToggle, busy }: { items: MediaItem[]; selected: readonly MediaItem[]; onToggle: (item: MediaItem) => void; busy: boolean }) {
	return (
		<ul className="tq-pick-grid" aria-busy={busy || undefined}>
			{items.map((item) => (
				<li key={item.id}>
					<label className="tq-pick-tile">
						<input
							type="checkbox"
							className="tq-pick-box"
							checked={selected.some((one) => one.id === item.id)}
							onChange={() => onToggle(item)}
							aria-label={`Chọn ảnh ${item.title || item.filename}${item.usageCount ? `, đang dùng ${item.usageCount} chỗ` : ""}`}
						/>
						<span className="tq-pick-thumb">
							<img src={item.thumbUrl || item.url} alt="" loading="lazy" decoding="async" width={140} height={140} />
						</span>
						<span className="tq-pick-name" title={item.filename}>
							{item.filename}
						</span>
						<span className="tq-pick-tags">
							{item.source === "imported" ? <Badge>Ảnh cũ</Badge> : null}
							{item.usageCount > 0 ? <Badge tone="ok">Đang dùng ×{item.usageCount}</Badge> : null}
						</span>
					</label>
				</li>
			))}
		</ul>
	);
}

/** One picture (`onPick`: a click takes it) or several (`onPickMany`: tick them, then one button hands them over in the order they were ticked). */
type PickerProps = { folderId?: string; onCancel?: () => void } & ({ onPick: (item: MediaItem) => void; onPickMany?: undefined } | { onPickMany: (items: MediaItem[]) => void; onPick?: undefined });

/**
 * Picks a picture from the library: search, a folder filter and an upload zone. It is a block in the page flow
 * (not a pop-up); `onPick` gets the chosen picture, `onCancel` (when given) shows a "Hủy" button.
 */
export function MediaPicker(props: PickerProps) {
	const { can } = useAdmin();
	// The library belongs to the Media module: without its "view" right nothing is asked (it would be a 403) and the person is told why.
	if (!can("media", "view")) {
		return (
			<section className="tq-panel" aria-label="Chọn ảnh từ thư viện">
				<Alert kind="warning">Bạn không có quyền xem thư viện media nên chưa chọn được ảnh ở đây. Hãy nhờ quản trị viên cấp quyền xem mục Thư viện Media.</Alert>
				{props.onCancel ? (
					<button type="button" className="tq-btn tq-btn--secondary" onClick={props.onCancel}>
						Đóng
					</button>
				) : null}
			</section>
		);
	}
	return <PickerBody {...props} />;
}

function PickerBody({ onPick, onPickMany, folderId, onCancel }: PickerProps) {
	const own = useId();
	// Two pickers for several pictures can be open on one page (the body's and the gallery's): each has its own ids.
	const [searchId, folderFieldId] = onPick ? ["picker-q", "picker-folder"] : [`${own}-q`, `${own}-folder`];
	const [q, setQ] = useState("");
	const [folder, setFolder] = useState(folderId ?? "");
	const [message, setMessage] = useState("");
	// Whole pictures, not ids: what was ticked on another page or in another folder is still at hand when the button is pressed.
	const [selected, setSelected] = useState<MediaItem[]>([]);
	const search = useDebounced(q.trim(), 300);

	const params = new URLSearchParams();
	if (search) params.set("q", search);
	if (folder) params.set("folderId", folder);
	const filterKey = params.toString();
	const [page, setPage] = usePage(filterKey);
	params.set("page", String(page));
	params.set("pageSize", "24");
	const query = params.toString();

	const folders = useLoader(() => api<FolderList>("GET", "media/folders"), "folders");
	const list = useLoader(() => apiList<MediaItem>(`media?${query}`), query);
	const result = list.data;
	const options = flattenFolders(folders.data?.folders ?? []);

	async function pickExisting(id: string) {
		setMessage("");
		try {
			const item = await api<MediaItem>("GET", `media/${encodeURIComponent(id)}`);
			if (onPick) onPick(item);
			else setSelected((old) => addSelected(old, item));
		} catch (caught) {
			setMessage(errorText(caught));
		}
	}

	return (
		<section className="tq-panel" aria-label="Chọn ảnh từ thư viện">
			<div className="tq-toolbar" role="search">
				<div className="tq-field">
					<label htmlFor={searchId} className="tq-label">Tìm ảnh</label>
					<input id={searchId} type="search" className="tq-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tên tệp, tiêu đề hoặc mô tả" />
				</div>
				<div className="tq-field">
					<label htmlFor={folderFieldId} className="tq-label">Thư mục</label>
					<select id={folderFieldId} className="tq-input" value={folder} onChange={(e) => setFolder(e.target.value)}>
						<option value="">Tất cả</option>
						<option value="none">Chưa phân thư mục</option>
						{options.map((option) => (
							<option key={option.id} value={option.id}>
								{option.label}
							</option>
						))}
					</select>
				</div>
				{onCancel ? (
					<button type="button" className="tq-btn tq-btn--secondary" onClick={onCancel}>
						Hủy
					</button>
				) : null}
			</div>

			<UploadZone folderId={folder && folder !== "none" ? folder : null} onDone={list.reload} onUseExisting={(id) => void pickExisting(id)} />

			{message ? <Alert kind="error">{message}</Alert> : null}
			{list.error ? (
				<>
					<Alert kind="error">{list.error}</Alert>
					<button type="button" className="tq-btn tq-btn--secondary" onClick={list.reload}>
						Thử lại
					</button>
				</>
			) : !result ? (
				<Loading />
			) : result.rows.length === 0 ? (
				<EmptyState>{search || folder ? "Không có ảnh nào khớp." : "Thư viện chưa có ảnh nào."}</EmptyState>
			) : (
				<>
					<p className="tq-hint">{onPick ? "Chọn một ảnh để dùng." : "Tick các ảnh cần dùng, có thể sang trang, tìm hoặc đổi thư mục rồi tick tiếp. Ảnh được chèn theo thứ tự bạn tick."}</p>
					{onPick ? (
						<MediaGrid items={result.rows} onOpen={onPick} busy={list.loading} />
					) : (
						<MediaTickGrid items={result.rows} selected={selected} onToggle={(item) => setSelected((old) => toggleSelected(old, item))} busy={list.loading} />
					)}
					<Pager page={result.page} pageSize={result.pageSize} total={result.total} onPage={setPage} />
				</>
			)}
			{onPickMany ? (
				<div className="tq-pick-bar">
					<button type="button" className="tq-btn tq-btn--primary" disabled={selected.length === 0} onClick={() => onPickMany(selected)}>
						Chèn {selected.length} ảnh đã chọn
					</button>
					<span role="status" aria-live="polite">
						Đã chọn {selected.length} ảnh.
					</span>
				</div>
			) : null}
		</section>
	);
}
