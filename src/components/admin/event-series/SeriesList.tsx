"use client";

// /quan-tri/khoa-tu: the yearly occasions (Vu Lan, Phật Đản…). A new one needs a name only.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { SeriesDetail, SeriesItem } from "@/admin/eventSeries/types";
import { api } from "../api";
import { useAdmin } from "../AdminProvider";
import { useLoader } from "../media/imageTools";
import { Alert, Badge, Button, EmptyState, errorText, fieldErrors, Loading, PageHeader, TextArea, TextField } from "../ui";
import { at, atPath, must, useLanding } from "./kit";

export function SeriesList() {
	const { can } = useAdmin();
	const list = useLoader(() => api<{ series: SeriesItem[] }>("GET", "event-series"), "event-series");
	const [creating, setCreating] = useState(false);
	const land = useLanding();
	const rows = list.data?.series ?? [];
	return (
		<div className="tq-kt">
			<PageHeader title="Dòng sự kiện và khóa tu">
				{can("eventSeries", "create") ? (
					<Button data-focus="tao-dong" aria-expanded={creating} onClick={() => setCreating(!creating)}>
						Tạo dòng sự kiện
					</Button>
				) : null}
			</PageHeader>
			<p className="tq-muted">Mỗi dòng là một dịp có hằng năm, như Vu Lan hay Phật Đản. Mỗi năm là một kỳ: nhập thông báo, pháp thoại, bài tin và ảnh ở một màn, rồi xuất bản một lần.</p>
			{creating ? <NewSeries onCancel={() => (setCreating(false), land([at("tao-dong")]))} /> : null}
			{list.error ? (
				<>
					<Alert kind="error">{list.error}</Alert>
					<Button variant="secondary" onClick={list.reload}>
						Thử lại
					</Button>
				</>
			) : !list.data ? (
				<Loading />
			) : rows.length === 0 ? (
				<EmptyState>Chưa có dòng sự kiện nào.{can("eventSeries", "create") ? " Bấm “Tạo dòng sự kiện” để bắt đầu, ví dụ Vu Lan." : ""}</EmptyState>
			) : (
				<ul className="tq-kt-list" aria-label="Các dòng sự kiện">
					{rows.map((row) => (
						<li key={row.id} className="tq-kt-row tq-kt-row--big">
							{row.coverUrl ? <img className="tq-kt-cover" src={row.coverUrl} alt="" width={96} height={64} loading="lazy" /> : null}
							<span className="tq-kt-row-text">
								<Link className="tq-kt-row-link" href={`/quan-tri/khoa-tu/${encodeURIComponent(row.id)}`}>
									{row.title}
								</Link>
								<span className="tq-muted">{row.instanceCount ? `${row.instanceCount} kỳ, ${row.liveCount} kỳ đang hiện trên trang` : "Chưa có kỳ nào"}</span>
							</span>
							{row.status === "published" ? null : <Badge>Đang ẩn</Badge>}
						</li>
					))}
				</ul>
			)}
		</div>
	);
}

function NewSeries({ onCancel }: { onCancel: () => void }) {
	const router = useRouter();
	const box = useRef<HTMLFormElement>(null);
	const [title, setTitle] = useState("");
	const [description, setDescription] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [fields, setFields] = useState<Record<string, string>>({});
	const land = useLanding();
	useEffect(() => box.current?.querySelector("input")?.focus(), []);

	async function create(event: FormEvent) {
		event.preventDefault();
		if (!title.trim()) {
			setFields({ title: "Nhập tên dòng sự kiện." });
			return land([atPath("title")]);
		}
		setBusy(true);
		setError("");
		setFields({});
		try {
			const made = await api<SeriesDetail | SeriesItem>("POST", "event-series", { title: title.trim(), ...(description.trim() ? { description: description.trim() } : {}) });
			router.push(`/quan-tri/khoa-tu/${encodeURIComponent(made.id)}`);
		} catch (caught) {
			setError(errorText(caught));
			const wrong = fieldErrors(caught);
			setFields(wrong);
			setBusy(false);
			land([...["title", "description"].filter((key) => wrong[key]).map(atPath), at("luu-dong-moi")]);
		}
	}
	return (
		<form ref={box} className="tq-panel" onSubmit={create} noValidate aria-labelledby="kt-dong-moi">
			<h2 className="tq-h2" id="kt-dong-moi">
				Dòng sự kiện mới
			</h2>
			{error ? <Alert kind="error">{error}</Alert> : null}
			<TextField {...must("Tên dòng")} data-path="title" value={title} onChange={(e) => setTitle(e.target.value)} error={fields.title} maxLength={160} placeholder="Vu Lan" hint="Không ghi năm ở đây. Năm nằm ở tên từng kỳ." />
			<TextArea label="Giới thiệu (không bắt buộc)" data-path="description" value={description} onChange={(e) => setDescription(e.target.value)} error={fields.description} rows={3} maxLength={2000} hint="Hiện ở đầu trang dòng thời gian qua các năm." />
			<div className="tq-actions">
				<Button type="submit" data-focus="luu-dong-moi" busy={busy}>
					Tạo dòng
				</Button>
				<Button variant="secondary" onClick={onCancel}>
					Đóng
				</Button>
			</div>
		</form>
	);
}
