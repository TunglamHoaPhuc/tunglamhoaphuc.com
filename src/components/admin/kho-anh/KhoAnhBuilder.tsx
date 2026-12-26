"use client";

// /quan-tri/trang-kho-anh: the header of the Kho Ảnh Tư Liệu page and its mốc, each with its own draft
// (Lưu nháp / Xuất bản / Bỏ nháp). Feedback is a block in the card, never a pop-up.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { KHO_ANH_LIMITS, readKhoAnhHeader, readKhoAnhMoc, type KhoAnhBlock, type KhoAnhHeader } from "@/libs/khoAnhSettings";
import { api } from "../api";
import { useAdmin } from "../AdminProvider";
import { useLoader } from "../media/imageTools";
import { Feedback, PictureField, PositionSelect } from "../special/kit";
import { Alert, Badge, Button, errorText, fieldErrors, Loading, PageHeader, TextArea, TextField } from "../ui";
import { LeaveNotice, useLeaveGuard } from "../useLeaveGuard";
import { newRow, sortRows, toRows, toValue, wordCount, type MocRow } from "./logic";

type BlockState = { block: KhoAnhBlock; key: string; label: string; live: unknown; draft: unknown; hasDraft: boolean };
type PageData = { blocks: BlockState[]; media: Record<string, string>; warnings: { block: KhoAnhBlock; message: string }[] };
type Shared = { data: PageData; reload: () => void; note: string; setNote: (text: string) => void; onDirty: (dirty: boolean) => void };

type PanelProps = { state: BlockState; shared: Shared; value: () => unknown; dirty: boolean; errors: Record<string, string>; onErrors: (fields: Record<string, string>) => void; children: ReactNode };

/** The card of one block: status, warnings, the form (children) and the draft buttons. */
function BlockPanel({ state, shared, value, dirty, errors, onErrors, children }: PanelProps) {
	const { can } = useAdmin();
	const [busy, setBusy] = useState("");
	const [error, setError] = useState("");
	const canEdit = can("pageKhoAnh", "update");
	const canPublish = can("pageKhoAnh", "publish");
	const { onDirty } = shared;
	const card = useRef<HTMLElement>(null);
	// A refused save: go to the first field marked wrong (the list of mốc is long).
	useEffect(() => {
		card.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
	}, [errors]);
	useEffect(() => {
		onDirty(dirty);
		return () => onDirty(false);
	}, [dirty, onDirty]);

	async function run(key: string, action: () => Promise<unknown>, message: string) {
		setBusy(key);
		setError("");
		shared.setNote("");
		onErrors({});
		try {
			await action();
			shared.setNote(message);
			shared.reload();
		} catch (caught) {
			setError(errorText(caught));
			onErrors(fieldErrors(caught));
		} finally {
			setBusy("");
		}
	}
	const send = (publish: boolean) => api("PUT", `kho-anh/${state.block}`, { value: value(), publish });

	return (
		<section ref={card} className="tq-panel tq-ka-card" aria-labelledby={`ka-${state.block}`} data-block={state.block}>
			<h2 className="tq-h2" id={`ka-${state.block}`}>
				{state.label}{" "}
				{state.hasDraft ? <Badge tone="warn">Đang có bản nháp chưa xuất bản</Badge> : state.live ? <Badge tone="ok">Đã xuất bản</Badge> : <Badge>Đang dùng nội dung mặc định của trang</Badge>}
			</h2>
			{shared.data.warnings
				.filter((warning) => warning.block === state.block)
				.map((warning) => (
					<Alert key={warning.message} kind="warning">
						{warning.message}
					</Alert>
				))}
			<fieldset className="tq-ka-fields" disabled={!canEdit || busy !== ""}>
				{children}
			</fieldset>
			{/* Beside the buttons: the list of mốc is long, a message at the top of the card would be off screen. */}
			<Feedback error={error && Object.keys(errors).length ? "Có mục chưa hợp lệ, xem các dòng báo lỗi ở trên." : error} notice={shared.note} />
			<div className="tq-actions">
				{canEdit ? (
					<Button variant="secondary" busy={busy === "draft"} onClick={() => void run("draft", () => send(false), "Đã lưu bản nháp. Trang công khai chưa đổi.")}>
						Lưu nháp
					</Button>
				) : null}
				{canPublish ? (
					<Button busy={busy === "publish"} onClick={() => void run("publish", () => send(true), "Đã xuất bản. Trang Kho Ảnh Tư Liệu sẽ đổi trong vòng vài phút.")}>
						Xuất bản
					</Button>
				) : null}
				{canEdit && state.hasDraft ? (
					<Button variant="secondary" busy={busy === "discard"} onClick={() => void run("discard", () => api("DELETE", `kho-anh/${state.block}/draft`), "Đã bỏ bản nháp. Biểu mẫu trở về bản đang xuất bản.")}>
						Bỏ nháp
					</Button>
				) : null}
			</div>
			{canEdit && !canPublish ? <p className="tq-hint">Bạn lưu được bản nháp; người có quyền xuất bản sẽ đăng lên trang.</p> : null}
			{!canEdit ? <p className="tq-hint">Bạn chỉ có quyền xem khối này.</p> : null}
		</section>
	);
}

// ------------------------------------------------------------------ header

function HeaderBlock({ state, shared }: { state: BlockState; shared: Shared }) {
	const [start] = useState(() => readKhoAnhHeader(state.draft ?? state.live));
	const [header, setHeader] = useState<KhoAnhHeader>(start);
	const [url, setUrl] = useState(start.imageMediaId ? (shared.data.media[start.imageMediaId] ?? "") : "");
	const [errors, setErrors] = useState<Record<string, string>>({});
	const set = (patch: Partial<KhoAnhHeader>) => setHeader((now) => ({ ...now, ...patch }));
	return (
		<BlockPanel state={state} shared={shared} value={() => header} dirty={JSON.stringify(header) !== JSON.stringify(start)} errors={errors} onErrors={setErrors}>
			<TextField label="Tiêu đề trang" value={header.title} onChange={(e) => set({ title: e.target.value })} error={errors.title} maxLength={KHO_ANH_LIMITS.title} />
			<PositionSelect value={header.imagePosition} onChange={(imagePosition) => set({ imagePosition })} />
			<TextArea label="Lời dẫn" value={header.text} onChange={(e) => set({ text: e.target.value })} error={errors.text} maxLength={KHO_ANH_LIMITS.lead} />
			<div className="tq-ka-wide">
				<PictureField label="Ảnh đầu trang" value={header.imageMediaId ? { id: header.imageMediaId, url } : null} onChange={(picture) => { setUrl(picture?.url ?? ""); set({ imageMediaId: picture?.id ?? null }); }} error={errors.imageMediaId} />
			</div>
		</BlockPanel>
	);
}

// ------------------------------------------------------------------ mốc

function MocBlock({ state, shared }: { state: BlockState; shared: Shared }) {
	const { can } = useAdmin();
	const [start] = useState(() => toRows(readKhoAnhMoc(state.draft ?? state.live)));
	const [rows, setRows] = useState<MocRow[]>(start);
	const [urls, setUrls] = useState<Record<string, string>>({});
	const [errors, setErrors] = useState<Record<string, string>>({});
	const added = useRef(0);
	// The mốc taken out last, so a slip can be undone before anything is saved.
	const [removed, setRemoved] = useState<MocRow | null>(null);
	const focusNext = useRef("");
	const addRef = useRef<HTMLDivElement>(null);
	const edit = (uid: string, patch: Partial<MocRow>) => setRows((now) => now.map((row) => (row.uid === uid ? { ...row, ...patch } : row)));

	useEffect(() => {
		if (!focusNext.current) return;
		const selector = focusNext.current === "add" ? "button" : `[data-moc="${focusNext.current}"] input[inputmode="numeric"]`;
		(focusNext.current === "add" ? addRef.current : document)?.querySelector<HTMLElement>(selector)?.focus();
		focusNext.current = "";
	}, [rows]);

	function add() {
		const uid = `new-${++added.current}`;
		focusNext.current = uid;
		setErrors({});
		setRows((now) => [...now, newRow(uid)]);
	}
	function remove(uid: string) {
		focusNext.current = "add";
		setErrors({});
		setRemoved(rows.find((row) => row.uid === uid) ?? null);
		setRows((now) => now.filter((row) => row.uid !== uid));
	}
	function restore() {
		if (!removed) return;
		focusNext.current = removed.uid;
		setErrors({});
		setRows((now) => sortRows([...now, removed]));
		setRemoved(null);
	}
	/** Sorted before it is sent, and shown in that order, so an error of row n is under row n. */
	function value() {
		const sorted = sortRows(rows);
		setRows(sorted);
		return toValue(sorted);
	}

	return (
		<BlockPanel state={state} shared={shared} value={value} dirty={JSON.stringify(rows) !== JSON.stringify(start)} errors={errors} onErrors={setErrors}>
			<p className="tq-hint">
				Năm nào có ảnh trong kho thì trang tự có mốc cho năm đó. Ở đây chỉ thêm nhãn, mô tả và ảnh đại diện cho từng năm; mốc của năm chưa có ảnh chưa hiện trên trang. Tắt một mốc thì trang không dùng nội dung đã nhập cho năm đó.
			</p>
			{errors._ ? <p className="tq-field-error">{errors._}</p> : null}
			{rows.length === 0 ? <p className="tq-muted tq-ka-wide">Chưa có mốc nào.</p> : null}
			{rows.map((row, index) => {
				const name = row.year.trim() ? `mốc ${row.year.trim()}` : `mốc mới ${index + 1}`;
				const url = row.imageMediaId ? (urls[row.uid] ?? shared.data.media[row.imageMediaId] ?? "") : "";
				const words = wordCount(row.text);
				return (
					<div key={row.uid} className="tq-panel tq-ka-moc" role="group" aria-label={`Mốc ${row.year.trim() || "mới"}`} data-moc={row.uid}>
						<div className="tq-ka-moc-head tq-ka-wide">
							<label className="tq-check">
								<input type="checkbox" checked={row.enabled} onChange={(e) => edit(row.uid, { enabled: e.target.checked })} />
								<span>Đang bật</span>
							</label>
							{can("pageKhoAnh", "update") ? (
								<Button variant="secondary" className="tq-btn tq-btn--secondary tq-btn--small" onClick={() => remove(row.uid)} aria-label={`Bỏ ${name}`}>
									Bỏ mốc này
								</Button>
							) : null}
						</div>
						<TextField label="Năm" inputMode="numeric" autoComplete="off" maxLength={4} value={row.year} onChange={(e) => edit(row.uid, { year: e.target.value })} error={errors[`${index}.year`]} />
						<TextField label="Nhãn" value={row.label} onChange={(e) => edit(row.uid, { label: e.target.value })} error={errors[`${index}.label`]} maxLength={KHO_ANH_LIMITS.label} />
						<TextArea label="Mô tả" hint={`Nên viết 40 đến 90 chữ. Đang có ${words} chữ.`} value={row.text} onChange={(e) => edit(row.uid, { text: e.target.value })} error={errors[`${index}.text`]} maxLength={KHO_ANH_LIMITS.text} />
						<div className="tq-ka-wide">
							<PictureField label="Ảnh đại diện" value={row.imageMediaId ? { id: row.imageMediaId, url } : null} onChange={(picture) => { setUrls((now) => ({ ...now, [row.uid]: picture?.url ?? "" })); edit(row.uid, { imageMediaId: picture?.id ?? null }); }} error={errors[`${index}.imageMediaId`]} />
						</div>
					</div>
				);
			})}
			{removed ? (
				<p className="tq-ka-wide" role="status">
					Đã bỏ {removed.year.trim() ? `mốc ${removed.year.trim()}` : "một mốc chưa có năm"} khỏi biểu mẫu.{" "}
					<Button variant="link" onClick={restore}>
						Hoàn tác
					</Button>
				</p>
			) : null}
			{can("pageKhoAnh", "update") ? (
				<div className="tq-ka-wide" ref={addRef}>
					<Button variant="secondary" onClick={add} disabled={rows.length >= KHO_ANH_LIMITS.rows}>
						Thêm mốc
					</Button>
				</div>
			) : null}
		</BlockPanel>
	);
}

// ------------------------------------------------------------------ the page

export function KhoAnhBuilder() {
	const loaded = useLoader(() => api<PageData>("GET", "kho-anh"), "kho-anh-builder");
	const [notes, setNotes] = useState<Partial<Record<KhoAnhBlock, string>>>({});
	const [dirty, setDirty] = useState<Partial<Record<KhoAnhBlock, boolean>>>({});
	const guard = useLeaveGuard(Object.values(dirty).some(Boolean));
	// One steady function per block: the card's effect must not run again on every render.
	const [onDirty] = useState(() => ({
		header: (value: boolean) => setDirty((now) => (!!now.header === value ? now : { ...now, header: value })),
		moc: (value: boolean) => setDirty((now) => (!!now.moc === value ? now : { ...now, moc: value })),
	}));
	const data = loaded.data;
	const card = (block: KhoAnhBlock) => {
		const state = data?.blocks.find((item) => item.block === block);
		if (!data || !state) return null;
		const shared: Shared = { data, reload: loaded.reload, note: notes[block] ?? "", setNote: (text) => setNotes((now) => ({ ...now, [block]: text })), onDirty: onDirty[block] };
		// Remade only when what the server holds for THIS block changes: saving one card keeps what was typed in the other.
		const key = JSON.stringify([block, state.draft, state.live]);
		return block === "header" ? <HeaderBlock key={key} state={state} shared={shared} /> : <MocBlock key={key} state={state} shared={shared} />;
	};
	return (
		<>
			<PageHeader title="Trang Kho Ảnh Tư Liệu" />
			<p className="tq-muted">Mỗi khối có bản nháp riêng; chỉ khi bấm “Xuất bản” thì trang công khai mới đổi.</p>
			<LeaveNotice guard={guard} />
			{loaded.error ? (
				<>
					<Alert kind="error">{loaded.error}</Alert>
					<Button variant="secondary" onClick={loaded.reload}>
						Thử lại
					</Button>
				</>
			) : null}
			{data ? (
				<>
					{card("header")}
					{card("moc")}
				</>
			) : loaded.error ? null : (
				<Loading label="Đang tải các khối của trang…" />
			)}
		</>
	);
}
