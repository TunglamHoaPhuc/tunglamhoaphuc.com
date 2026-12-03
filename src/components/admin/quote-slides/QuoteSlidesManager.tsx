"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "../api";
import { useAdmin } from "../AdminProvider";
import { MediaPicker } from "../media/MediaPicker";
import { useLoader, type MediaItem } from "../media/imageTools";
import { Feedback, moved } from "../special/kit";
import { Alert, Badge, Button, EmptyState, errorText, Loading, PageHeader, Pager, TextField } from "../ui";

type Slide = { id: string; title: string; mediaId: string; url: string; filename: string; missing: boolean; position: number };
type Listing = { images: Slide[]; max: number };

const PAGE_SIZE = 24;

export function QuoteSlidesManager() {
	const { can } = useAdmin();
	const canCreate = can("quoteImages", "create");
	const canUpdate = can("quoteImages", "update");
	const canDelete = can("quoteImages", "delete");
	const loaded = useLoader(() => api<Listing>("GET", "quote-images"), "quote-images");
	const [override, setOverride] = useState<Slide[] | null>(null);
	const [page, setPage] = useState(1);
	const [titles, setTitles] = useState<Record<string, string>>({});
	const [asking, setAsking] = useState<string | null>(null);
	const [picking, setPicking] = useState(false);
	const [replacing, setReplacing] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [notice, setNotice] = useState("");

	const images = override ?? loaded.data?.images ?? [];
	const max = loaded.data?.max ?? 60;
	const pages = Math.max(1, Math.ceil(images.length / PAGE_SIZE));
	const current = Math.min(page, pages);
	const shown = images.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

	async function run(task: () => Promise<string>) {
		setBusy(true);
		setError("");
		setNotice("");
		try {
			setNotice(await task());
		} catch (caught) {
			setError(errorText(caught));
		} finally {
			setBusy(false);
		}
	}

	const reorder = (from: number, to: number) =>
		run(async () => {
			const next = moved(images, from, to);
			const result = await api<{ images: Slide[] }>("PUT", "quote-images", { ids: next.map((item) => item.id) });
			setOverride(result.images);
			return "Đã đổi thứ tự ảnh.";
		});

	const saveTitle = (slide: Slide) =>
		run(async () => {
			const saved = await api<Slide>("PATCH", `quote-images/${encodeURIComponent(slide.id)}`, { title: titles[slide.id] ?? slide.title });
			setOverride(images.map((item) => (item.id === saved.id ? saved : item)));
			setTitles((old) => Object.fromEntries(Object.entries(old).filter(([key]) => key !== slide.id)));
			return "Đã lưu tiêu đề.";
		});

	const remove = (slide: Slide) =>
		run(async () => {
			await api("DELETE", `quote-images/${encodeURIComponent(slide.id)}`);
			setOverride(images.filter((item) => item.id !== slide.id));
			setAsking(null);
			return "Đã xóa ảnh khỏi slide.";
		});

	const replace = (item: MediaItem) => {
		const id = replacing;
		setReplacing(null);
		if (!id) return Promise.resolve();
		return run(async () => {
			const saved = await api<Slide>("PATCH", `quote-images/${encodeURIComponent(id)}`, { mediaId: item.id });
			setOverride(images.map((slide) => (slide.id === saved.id ? saved : slide)));
			return "Đã thay ảnh, vị trí và tiêu đề giữ nguyên.";
		});
	};

	const add = (item: MediaItem) => {
		setPicking(false);
		return run(async () => {
			const created = await api<Slide>("POST", "quote-images", { mediaId: item.id, title: item.title || "" });
			const next = [...images, created];
			setOverride(next);
			setPage(Math.max(1, Math.ceil(next.length / PAGE_SIZE)));
			return "Đã thêm ảnh vào cuối slide.";
		});
	};

	return (
		<>
			<PageHeader
				title="Slide ảnh Lịch tu học"
				back={
					<Link href="/quan-tri/lich-tu-hoc" className="tq-back">
						← Lịch tu học
					</Link>
				}
			>
				{canCreate ? (
					<Button disabled={busy || images.length >= max} onClick={() => setPicking((open) => !open)}>
						Thêm ảnh
					</Button>
				) : null}
			</PageHeader>

			<p className="tq-muted" data-qs-note>
				Trang đầu của slide là tranh của chủ đề tháng đang xem (sửa ở <Link href="/quan-tri/lich-tu-hoc/chu-de">Chủ đề tháng</Link>); các ảnh dưới đây đứng sau; ảnh trùng sẽ chỉ hiện một lần. Thay đổi hiện trên trang ngay khi lưu.
			</p>
			{!canUpdate && !canCreate && !canDelete ? <Alert kind="info">Bạn chỉ xem được danh sách này.</Alert> : null}
			<Feedback error={error} notice={notice} />
			{picking ? <MediaPicker onPick={add} onCancel={() => setPicking(false)} /> : null}
			{replacing ? <MediaPicker onPick={replace} onCancel={() => setReplacing(null)} /> : null}

			{loaded.error && !loaded.data ? (
				<>
					<Alert kind="error">{loaded.error}</Alert>
					<Button variant="secondary" onClick={loaded.reload}>
						Thử lại
					</Button>
				</>
			) : !loaded.data ? (
				<Loading />
			) : images.length === 0 ? (
				<EmptyState>Chưa có ảnh nào trong slide. Slide vẫn hiện tranh của chủ đề tháng.</EmptyState>
			) : (
				<>
					<p className="tq-muted" aria-live="polite">
						{images.length}/{max} ảnh
					</p>
					<ol className="tq-qs-grid" aria-label="Các ảnh của slide, theo thứ tự">
						{shown.map((slide, i) => {
							const index = (current - 1) * PAGE_SIZE + i;
							const label = `ảnh ${index + 1}`;
							const draft = titles[slide.id] ?? slide.title;
							return (
								<li key={slide.id} className="tq-qs-card" data-qs-id={slide.id}>
									<span className="tq-qs-no">{index + 1}</span>
									<div className="tq-qs-thumb">
										{slide.url ? <img src={slide.url} alt={draft || slide.filename || label} loading="lazy" decoding="async" /> : null}
									</div>
									{slide.missing ? <Badge tone="danger">Ảnh đã bị xóa khỏi thư viện</Badge> : null}
									<TextField label={`Tiêu đề ${label}`} value={draft} maxLength={200} disabled={!canUpdate || busy} onChange={(e) => setTitles((old) => ({ ...old, [slide.id]: e.target.value }))} />
									{canUpdate ? (
										<div className="tq-actions">
											{draft !== slide.title ? (
												<Button variant="secondary" disabled={busy} onClick={() => saveTitle(slide)} aria-label={`Lưu tiêu đề ${label}`}>
													Lưu tiêu đề
												</Button>
											) : null}
											<Button variant="secondary" disabled={busy} onClick={() => { setPicking(false); setReplacing(slide.id); }} aria-label={`Thay ${label} bằng ảnh khác`}>
												Thay ảnh
											</Button>
											<Button variant="secondary" disabled={busy || index <= 0} onClick={() => reorder(index, 0)} aria-label={`Đưa ${label} lên đầu`}>
												Đầu
											</Button>
											<Button variant="secondary" disabled={busy || index <= 0} onClick={() => reorder(index, index - 1)} aria-label={`Đưa ${label} lên`}>
												Lên
											</Button>
											<Button variant="secondary" disabled={busy || index >= images.length - 1} onClick={() => reorder(index, index + 1)} aria-label={`Đưa ${label} xuống`}>
												Xuống
											</Button>
										</div>
									) : null}
									{canDelete ? (
										asking === slide.id ? (
											<div className="tq-alert tq-alert--warning" role="alert">
												<p style={{ margin: "0 0 8px" }}>Xóa {label} khỏi slide? Ảnh vẫn còn trong thư viện, nhưng việc xóa này không hoàn lại được.</p>
												<span className="tq-actions">
													<Button variant="danger" busy={busy} onClick={() => remove(slide)}>
														Xóa khỏi slide
													</Button>
													<Button variant="secondary" disabled={busy} onClick={() => setAsking(null)}>
														Không xóa
													</Button>
												</span>
											</div>
										) : (
											<Button variant="danger" disabled={busy} onClick={() => setAsking(slide.id)} aria-label={`Xóa ${label}`}>
												Xóa
											</Button>
										)
									) : null}
								</li>
							);
						})}
					</ol>
					<Pager page={current} pageSize={PAGE_SIZE} total={images.length} onPage={setPage} />
				</>
			)}
		</>
	);
}
