"use client";

// /quan-tri/bo-bai: the series (bộ bài) of Trí Tuệ Phật Pháp: name, number of parts, state.
import Link from "next/link";
import { api } from "../api";
import { useAdmin } from "../AdminProvider";
import { useLoader } from "../media/imageTools";
import { Alert, Badge, Button, EmptyState, Loading, PageHeader } from "../ui";
import { rowsOf } from "./logic";

export type SeriesRow = { id: string; slug: string; title: string; status: string; partCount: number; coverUrl?: string | null };

export const SERIES_STATUS: Record<string, string> = { published: "Đang hiện", draft: "Đang ẩn" };

export function SeriesList() {
	const { can } = useAdmin();
	const list = useLoader(() => api<unknown>("GET", "series"), "series-list");
	const rows = rowsOf<SeriesRow>(list.data, "series");
	return (
		<>
			<PageHeader title="Bộ bài">
				{can("series", "create") ? (
					<Link href="/quan-tri/bo-bai/moi" className="tq-btn tq-btn--primary">
						Tạo bộ mới
					</Link>
				) : null}
			</PageHeader>
			<p className="tq-muted">Một bộ gom nhiều bài của Trí Tuệ Phật Pháp thành các phần, trang công khai hiện cả bộ như một mục.</p>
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
				<EmptyState>Chưa có bộ bài nào.</EmptyState>
			) : (
				<div className="tq-table-wrap">
					<table className="tq-table">
						<caption className="tq-h2" style={{ textAlign: "left" }}>
							Danh sách bộ ({rows.length})
						</caption>
						<thead>
							<tr>
								<th scope="col">Tên bộ</th>
								<th scope="col">Số phần</th>
								<th scope="col">Trạng thái</th>
							</tr>
						</thead>
						<tbody>
							{rows.map((row) => (
								<tr key={row.id}>
									<td>
										<Link href={`/quan-tri/bo-bai/${encodeURIComponent(row.id)}`}>{row.title}</Link>
										<div className="tq-muted">/{row.slug}</div>
									</td>
									<td>{row.partCount}</td>
									<td>
										<Badge tone={row.status === "published" ? "ok" : "neutral"}>{SERIES_STATUS[row.status] ?? row.status}</Badge>
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
		</>
	);
}
