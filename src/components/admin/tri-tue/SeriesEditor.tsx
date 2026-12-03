"use client";

// Create / edit one series, and inside it the parts: add a post (search), order (Lên / Xuống), remove (Gỡ khỏi bộ).
// Two forms save apart (the details with PUT series/:id, the parts with PUT series/:id/parts); both carry `version`,
// and a 409 shows a block in the page that offers the newest version instead of overwriting.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api, apiList, ApiClientError } from "../api";
import { useAdmin } from "../AdminProvider";
import { useDebounced } from "../media/imageTools";
import { LeaveNotice, useLeaveGuard } from "../useLeaveGuard";
import { ConfirmDelete, Feedback, moved, MoveButtons, PictureField } from "../special/kit";
import { Alert, Badge, Button, EmptyState, errorText, fieldErrors, Loading, PageHeader, SelectField, TextArea, TextField } from "../ui";
import { KIND_LABELS } from "./logic";
import { SERIES_STATUS } from "./SeriesList";

const SECTION = "tri-tue-phat-phap";

/** `fromSeries`: the title of the other series a post searched for is in now (it is taken from there when the list is saved). */
type Part = { id: string; title: string; kind?: string; date?: string; fromSeries?: string };
type Detail = { id: string; slug: string; title: string; description: string; coverMediaId: string | null; coverUrl: string; status: string; version: number; parts: Part[] };
type PostRow = { id: string; title: string; publishedDate: string | null; seriesId?: string | null; seriesTitle?: string | null };

function detailOf(data: unknown): Detail | null {
	if (!data || typeof data !== "object") return null;
	const { posts, ...series } = data as Omit<Detail, "parts"> & { posts: Part[] };
	return { ...series, parts: posts ?? [] };
}

const isConflict = (caught: unknown) => caught instanceof ApiClientError && caught.status === 409;

export function SeriesEditor({ id }: { id?: string }) {
	const [epoch, setEpoch] = useState(0);
	const [detail, setDetail] = useState<Detail | null>(null);
	const [error, setError] = useState("");
	const [loadedFor, setLoadedFor] = useState("");
	const key = `${id ?? "moi"}#${epoch}`;

	const fetchDetail = useCallback(async (): Promise<Detail | null> => (id ? detailOf(await api<unknown>("GET", `series/${encodeURIComponent(id)}`)) : null), [id]);

	useEffect(() => {
		if (!id) return;
		let alive = true;
		fetchDetail()
			.then((data) => {
				if (!alive) return;
				setDetail(data);
				setError("");
				setLoadedFor(key);
			})
			.catch((caught) => alive && (setError(errorText(caught)), setLoadedFor(key)));
		return () => {
			alive = false;
		};
	}, [id, key, fetchDetail]);

	if (id && loadedFor !== key) return <Loading />;
	if (id && (error || !detail)) {
		return (
			<>
				<PageHeader title="Bộ bài" back={<Link href="/quan-tri/bo-bai" className="tq-back">← Về danh sách bộ</Link>} />
				<Alert kind="error">{error || "Không tìm thấy bộ này."}</Alert>
				<Button variant="secondary" onClick={() => setEpoch((n) => n + 1)}>
					Thử lại
				</Button>
			</>
		);
	}
	return <EditorBody key={key} id={id} initial={detail} onReload={() => setEpoch((n) => n + 1)} />;
}

function EditorBody({ id, initial, onReload }: { id?: string; initial: Detail | null; onReload: () => void }) {
	const router = useRouter();
	const { can } = useAdmin();
	const canUpdate = id ? can("series", "update") : can("series", "create");
	const [version, setVersion] = useState(initial?.version ?? 0);
	const [info, setInfo] = useState({ title: initial?.title ?? "", slug: initial?.slug ?? "", description: initial?.description ?? "", status: initial?.status ?? "published" });
	const [cover, setCover] = useState<{ id: string; url: string } | null>(initial?.coverMediaId ? { id: initial.coverMediaId, url: initial.coverUrl } : null);
	const [parts, setParts] = useState<Part[]>(initial?.parts ?? []);
	const [savedIds, setSavedIds] = useState<string[]>((initial?.parts ?? []).map((part) => part.id));
	const [busy, setBusy] = useState("");
	const [error, setError] = useState("");
	const [notice, setNotice] = useState("");
	const [fields, setFields] = useState<Record<string, string>>({});
	const [conflict, setConflict] = useState(false);
	const [partsError, setPartsError] = useState("");
	const [partsNotice, setPartsNotice] = useState("");

	// The order or the list of parts changed and not saved yet: leaving the page asks first.
	const partsDirty = !!id && can("series", "update") && JSON.stringify(parts.map((part) => part.id)) !== JSON.stringify(savedIds);
	const guard = useLeaveGuard(partsDirty);

	async function saveInfo() {
		setBusy("info");
		setError("");
		setNotice("");
		setFields({});
		try {
			const body = { title: info.title, slug: info.slug || undefined, description: info.description, coverMediaId: cover?.id ?? null, status: info.status };
			if (!id) {
				const created = await api<unknown>("POST", "series", body);
				const made = detailOf(created);
				if (made?.id) router.replace(`/quan-tri/bo-bai/${encodeURIComponent(made.id)}`);
				else router.replace("/quan-tri/bo-bai");
				return;
			}
			// The answer is the saved series: take its version from it (and nothing else, so what is still being typed stays); no second request.
			const saved = detailOf(await api<unknown>("PUT", `series/${encodeURIComponent(id)}`, { ...body, slug: info.slug, version }));
			if (saved) setVersion(saved.version);
			setNotice("Đã lưu thông tin bộ.");
		} catch (caught) {
			if (isConflict(caught)) setConflict(true);
			else {
				setError(errorText(caught));
				setFields(fieldErrors(caught));
			}
		} finally {
			setBusy("");
		}
	}

	async function saveParts(next: Part[], message: string) {
		if (!id) return;
		setBusy("parts");
		setPartsError("");
		setPartsNotice("");
		try {
			const saved = detailOf(await api<unknown>("PUT", `series/${encodeURIComponent(id)}/parts`, { version, postIds: next.map((part) => part.id) }));
			// What the server answers is what is stored: the list shows it, and its version is the one the next save carries.
			const stored = saved?.parts ?? next;
			setParts(stored);
			setSavedIds(stored.map((part) => part.id));
			if (saved) setVersion(saved.version);
			setPartsNotice(message);
		} catch (caught) {
			if (isConflict(caught)) setConflict(true);
			else setPartsError(errorText(caught));
		} finally {
			setBusy("");
		}
	}

	async function remove() {
		if (!id) return;
		setBusy("delete");
		try {
			await api("DELETE", `series/${encodeURIComponent(id)}`);
			router.replace("/quan-tri/bo-bai");
		} catch (caught) {
			if (isConflict(caught)) setConflict(true);
			else setError(errorText(caught));
			setBusy("");
		}
	}

	return (
		<>
			<PageHeader title={id ? "Sửa bộ bài" : "Tạo bộ bài"} back={<Link href="/quan-tri/bo-bai" className="tq-back">← Về danh sách bộ</Link>} />
			<LeaveNotice guard={guard} />
			{conflict ? (
				<div className="tq-alert tq-alert--warning" role="alert" data-testid="series-conflict">
					<p style={{ margin: "0 0 8px" }}>Bộ này vừa được người khác sửa nên lần lưu của bạn chưa được ghi. Hãy tải bản mới nhất rồi làm lại; những gì bạn đang gõ sẽ mất.</p>
					<span className="tq-actions">
						<Button variant="secondary" onClick={onReload}>
							Tải bản mới nhất
						</Button>
						<Button variant="link" onClick={() => setConflict(false)}>
							Đóng thông báo này
						</Button>
					</span>
				</div>
			) : null}

			<section className="tq-panel" aria-labelledby="bb-info">
				<h2 className="tq-h2" id="bb-info">
					Thông tin bộ {id ? <Badge tone={info.status === "published" ? "ok" : "neutral"}>{SERIES_STATUS[info.status] ?? info.status}</Badge> : null}
				</h2>
				<Feedback error={error} notice={notice} />
				<fieldset className="tq-tt-fields" disabled={!canUpdate}>
					<TextField label="Tên bộ" value={info.title} onChange={(e) => setInfo({ ...info, title: e.target.value })} error={fields.title} maxLength={200} />
					<TextField label="Đường dẫn (slug)" value={info.slug} onChange={(e) => setInfo({ ...info, slug: e.target.value })} error={fields.slug} hint={id ? "Đổi đường dẫn thì địa chỉ cũ của bộ không còn dùng được." : "Để trống thì tự sinh từ tên bộ."} maxLength={120} />
					<TextArea label="Mô tả" value={info.description} onChange={(e) => setInfo({ ...info, description: e.target.value })} error={fields.description} rows={4} />
					<PictureField label="Ảnh bìa" value={cover} onChange={setCover} error={fields.coverMediaId} />
					<SelectField label="Trạng thái" value={info.status} onChange={(e) => setInfo({ ...info, status: e.target.value })} error={fields.status}>
						<option value="published">Hiện trên trang</option>
						<option value="draft">Ẩn</option>
					</SelectField>
				</fieldset>
				<div className="tq-actions">
					{canUpdate ? (
						<Button busy={busy === "info"} onClick={() => void saveInfo()}>
							{id ? "Lưu thông tin" : "Tạo bộ"}
						</Button>
					) : (
						<p className="tq-hint">Bạn chỉ có quyền xem bộ này.</p>
					)}
				</div>
			</section>

			{id ? (
				<PartsPanel seriesId={id} parts={parts} onChange={setParts} onSave={(next, message) => void saveParts(next, message)} busy={busy === "parts"} canUpdate={can("series", "update")} error={partsError} notice={partsNotice} />
			) : (
				<p className="tq-hint">Lưu bộ trước, rồi thêm bài vào bộ.</p>
			)}

			{id && can("series", "delete") ? (
				<section className="tq-panel" aria-labelledby="bb-xoa">
					<h2 className="tq-h2" id="bb-xoa">
						Xóa bộ
					</h2>
					<p className="tq-hint">Bộ vào thùng rác. Các bài trong bộ không bị xóa, chỉ trở về không thuộc bộ nào.</p>
					<ConfirmDelete what="bộ bài" busy={busy === "delete"} onConfirm={() => void remove()} />
				</section>
			) : null}
		</>
	);
}

function PartsPanel({ seriesId, parts, onChange, onSave, busy, canUpdate, error, notice }: { seriesId: string; parts: Part[]; onChange: (parts: Part[]) => void; onSave: (parts: Part[], message: string) => void; busy: boolean; canUpdate: boolean; error: string; notice: string }) {
	const [q, setQ] = useState("");
	const search = useDebounced(q.trim(), 300);
	const [found, setFound] = useState<{ key: string; rows: PostRow[]; error: string } | null>(null);
	const key = search;
	useEffect(() => {
		if (!canUpdate) return;
		let alive = true;
		apiList<PostRow>(`posts?${new URLSearchParams({ section: SECTION, q: search, sort: "newest", pageSize: "10" })}`)
			.then((result) => alive && setFound({ key, rows: result.rows, error: "" }))
			.catch((caught) => alive && setFound({ key, rows: [], error: errorText(caught) }));
		return () => {
			alive = false;
		};
	}, [key, search, canUpdate]);
	const current = found?.key === key ? found : null;
	return (
		<section className="tq-panel" aria-labelledby="bb-phan">
			<h2 className="tq-h2" id="bb-phan">
				Các phần trong bộ ({parts.length})
			</h2>
			<Feedback error={error} notice={notice} />
			{parts.length === 0 ? <EmptyState>Bộ chưa có bài nào.</EmptyState> : null}
			{parts
				.filter((part) => part.fromSeries)
				.map((part) => (
					<Alert key={part.id} kind="warning">
						Bài “{part.title}” đang thuộc bộ “{part.fromSeries}”. Khi bạn lưu danh sách phần, bài sẽ được chuyển sang bộ này.
					</Alert>
				))}
			<ol className="tq-tt-list">
				{parts.map((part, index) => (
					<li key={part.id} className="tq-tt-row">
						<span className="tq-tt-row-text">
							<Badge>Phần {index + 1}</Badge> {part.title}
							{part.kind ? <span className="tq-muted"> · {KIND_LABELS[part.kind] ?? part.kind}</span> : null}
						</span>
						{canUpdate ? (
							<span className="tq-actions" style={{ flexWrap: "nowrap" }}>
								<MoveButtons index={index} length={parts.length} label={`phần ${index + 1}`} onMove={(to) => onChange(moved(parts, index, to))} />
								<Button variant="secondary" onClick={() => onChange(parts.filter((_, at) => at !== index))} aria-label={`Gỡ ${part.title} khỏi bộ`}>
									Gỡ khỏi bộ
								</Button>
							</span>
						) : null}
					</li>
				))}
			</ol>
			{canUpdate ? (
				<>
					<div className="tq-actions">
						<Button busy={busy} onClick={() => onSave(parts, "Đã lưu danh sách phần.")}>
							Lưu danh sách phần
						</Button>
					</div>
					<div className="tq-tt-search" role="search" aria-label="Tìm bài để thêm vào bộ">
						<TextField label="Thêm bài: tìm theo tên" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Gõ một phần tên bài" hint="Chỉ tìm trong Trí Tuệ Phật Pháp. Thêm xong, bấm “Lưu danh sách phần”." />
						{current?.error ? <p className="tq-field-error">{current.error}</p> : null}
						{!current ? <p className="tq-hint" role="status">Đang tìm…</p> : null}
						{current && !current.error && current.rows.length === 0 ? <p className="tq-hint">Không có bài nào khớp.</p> : null}
						<ul className="tq-tt-list" aria-label="Kết quả tìm bài">
							{(current?.rows ?? []).map((row) => {
								const already = parts.some((part) => part.id === row.id);
								const elsewhere = row.seriesId && row.seriesId !== seriesId ? (row.seriesTitle ?? "một bộ khác") : null;
								return (
									<li key={row.id} className="tq-tt-row">
										<span className="tq-tt-row-text">
											{row.title}
											{row.publishedDate ? <span className="tq-muted"> · {row.publishedDate.slice(0, 10)}</span> : null}
											{elsewhere ? <span className="tq-muted"> · Đang thuộc bộ “{elsewhere}”</span> : null}
										</span>
										<Button variant="secondary" disabled={already} aria-label={`Thêm ${row.title} vào bộ`} onClick={() => onChange([...parts, { id: row.id, title: row.title, date: row.publishedDate ?? undefined, fromSeries: elsewhere ?? undefined }])}>
											{already ? "Đã trong bộ" : "Thêm vào bộ"}
										</Button>
									</li>
								);
							})}
						</ul>
					</div>
				</>
			) : null}
		</section>
	);
}
