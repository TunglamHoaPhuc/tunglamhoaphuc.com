"use client";

import { useId, useState, type FormEvent } from "react";
import { api } from "../api";
import { Alert, errorText, fieldErrors } from "../ui";
import { flattenFolders, type Folder } from "./imageTools";

/** As many pictures as the server changes in one go (MAX_BATCH in src/admin/media/batch.ts). */
export const MAX_SELECTED = 100;
const NEW = "__new";

/** What to do with the ticked pictures: into a folder (made here if need be), ★ on or off. */
export function BatchBar({
	ids,
	folders,
	canCreateFolder,
	onDone,
	onClear,
	onSelectPage,
}: {
	ids: string[];
	folders: Folder[];
	canCreateFolder: boolean;
	onDone: () => void;
	onClear: () => void;
	onSelectPage: () => void;
}) {
	const id = useId();
	const [moving, setMoving] = useState(false);
	const [target, setTarget] = useState("");
	const [name, setName] = useState("");
	const [parentId, setParentId] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [done, setDone] = useState("");
	const [nameError, setNameError] = useState("");
	const options = flattenFolders(folders);
	const none = ids.length === 0;

	async function send(change: Record<string, unknown>, message: string) {
		setBusy(true);
		setDone("");
		setError("");
		setNameError("");
		try {
			await api("POST", "media/batch", { ids, ...change });
			setMoving(false);
			setName("");
			setTarget("");
			setDone(message);
			onDone();
		} catch (caught) {
			const fields = fieldErrors(caught);
			setError(fields.ids || fields._ || errorText(caught));
			setNameError(fields.name || fields["newFolder.name"] || "");
		} finally {
			setBusy(false);
		}
	}

	function move(event: FormEvent) {
		event.preventDefault();
		if (target === NEW) void send({ newFolder: { name: name.trim(), parentId: parentId || null } }, `Đã tạo thư mục “${name.trim()}” và chuyển ${ids.length} ảnh vào đó.`);
		else if (target === "none") void send({ folderId: null }, `Đã đưa ${ids.length} ảnh ra khỏi thư mục.`);
		else void send({ folderId: target }, `Đã chuyển ${ids.length} ảnh vào “${folders.find((folder) => folder.id === target)?.name ?? "thư mục"}”.`);
	}

	return (
		<section className="tq-kho-batch" aria-label="Thao tác với ảnh đã chọn">
			{error ? <Alert kind="error">{error}</Alert> : null}
			{done && none ? <Alert kind="success">{done}</Alert> : null}
			{moving ? (
				<form onSubmit={move} noValidate className="tq-kho-move">
					<div className="tq-field">
						<label htmlFor={`${id}-target`} className="tq-label">Chuyển vào</label>
						<select id={`${id}-target`} className="tq-input" value={target} onChange={(e) => setTarget(e.target.value)}>
							<option value="">Chọn thư mục</option>
							{canCreateFolder ? <option value={NEW}>+ Tạo thư mục mới</option> : null}
							<option value="none">Chưa phân thư mục</option>
							{options.map((folder) => (
								<option key={folder.id} value={folder.id}>
									{folder.label}
								</option>
							))}
						</select>
					</div>
					{target === NEW ? (
						<>
							<div className="tq-field">
								<label htmlFor={`${id}-name`} className="tq-label">Tên thư mục mới</label>
								<input id={`${id}-name`} className="tq-input" value={name} maxLength={60} autoComplete="off" placeholder="Ví dụ: Vu Lan 2026…" onChange={(e) => setName(e.target.value)} aria-invalid={nameError ? true : undefined} aria-describedby={nameError ? `${id}-name-error` : undefined} />
								{nameError ? <p id={`${id}-name-error`} className="tq-field-error">{nameError}</p> : null}
							</div>
							<div className="tq-field">
								<label htmlFor={`${id}-parent`} className="tq-label">Nằm trong</label>
								<select id={`${id}-parent`} className="tq-input" value={parentId} onChange={(e) => setParentId(e.target.value)}>
									<option value="">Cấp cao nhất</option>
									{options.filter((folder) => folder.depth < 2).map((folder) => (
										<option key={folder.id} value={folder.id}>
											{folder.label}
										</option>
									))}
								</select>
							</div>
						</>
					) : null}
					<div className="tq-actions tq-kho-wide">
						<button type="submit" className="tq-btn" disabled={busy || none || !target || (target === NEW && !name.trim())}>
							{busy ? "Đang chuyển…" : `Chuyển ${ids.length} ảnh`}
						</button>
						<button type="button" className="tq-btn tq-btn--secondary" disabled={busy} onClick={() => { setMoving(false); setError(""); setNameError(""); }}>
							Hủy
						</button>
					</div>
				</form>
			) : null}
			<div className="tq-actions">
				<span className="tq-kho-count" role="status">
					Đã chọn {ids.length}/{MAX_SELECTED} ảnh
				</span>
				{!moving ? (
					<button type="button" className="tq-btn tq-btn--small" disabled={busy || none} onClick={() => setMoving(true)}>
						Chuyển vào thư mục
					</button>
				) : null}
				<button type="button" className="tq-btn tq-btn--secondary tq-btn--small" disabled={busy || none} onClick={() => void send({ starred: true }, `Đã gắn ★ cho ${ids.length} ảnh.`)}>
					Gắn ★
				</button>
				<button type="button" className="tq-btn tq-btn--secondary tq-btn--small" disabled={busy || none} onClick={() => void send({ starred: false }, `Đã bỏ ★ của ${ids.length} ảnh.`)}>
					Bỏ ★
				</button>
				<button type="button" className="tq-btn tq-btn--secondary tq-btn--small" disabled={busy} onClick={onSelectPage}>
					Chọn cả trang này
				</button>
				<button type="button" className="tq-btn tq-btn--link tq-btn--small" disabled={busy || none} onClick={onClear}>
					Bỏ chọn hết
				</button>
			</div>
		</section>
	);
}
