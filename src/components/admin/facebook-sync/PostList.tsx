"use client";

import Link from "next/link";
import { useState } from "react";
import type { Overview, PostRow } from "@/admin/facebook/service";
import { apiList } from "../api";
import { useAdmin } from "../AdminProvider";
import { useLoader, usePage } from "../media/imageTools";
import { Alert, Badge, Button, EmptyState, Loading, Pager, when } from "../ui";

const STATUS: Record<PostRow["status"], { label: string; tone: "neutral" | "ok" | "danger" }> = {
	draft: { label: "Đã tạo bản nháp", tone: "ok" },
	existing: { label: "Đã có bài từ trước", tone: "neutral" },
	error: { label: "Lỗi", tone: "danger" },
};
const POST_STATUS: Record<NonNullable<PostRow["post"]>["status"], string> = { draft: "Bản nháp", pending: "Chờ duyệt", scheduled: "Đã hẹn giờ", published: "Đã xuất bản", hidden: "Tạm ẩn" };

export function PostList({ counts, round }: { counts: Overview["counts"]; round: number }) {
	const [filter, setFilter] = useState("");
	const [page, setPage] = usePage(filter);
	const list = useLoader(() => apiList<PostRow>(`facebook-sync/posts?filter=${filter}&page=${page}`), `${filter}|${page}|${round}`);
	const filters: [string, string, number][] = [
		["", "Tất cả", counts.all],
		["draft", "Bản nháp đã tạo", counts.draft],
		["error", "Có lỗi", counts.error],
	];
	const rows = list.data?.rows ?? [];
	return (
		<section className="tq-panel" aria-labelledby="fb-bai">
			<h2 className="tq-h2" id="fb-bai">
				Bài #web đã gặp
			</h2>
			<div className="tq-actions tq-fb-filters" role="group" aria-label="Lọc danh sách bài">
				{filters.map(([key, label, count]) => (
					<button key={key || "all"} type="button" className={`tq-btn tq-btn--small ${filter === key ? "tq-btn--primary" : "tq-btn--secondary"}`} aria-pressed={filter === key} onClick={() => setFilter(key)}>
						{label} ({count})
					</button>
				))}
			</div>
			{list.error ? (
				<>
					<Alert kind="error">{list.error}</Alert>
					<Button variant="secondary" onClick={list.reload}>
						Thử lại
					</Button>
				</>
			) : !list.data || (list.loading && !rows.length) ? (
				<Loading />
			) : rows.length ? (
				<ul className="tq-fb-list" aria-label="Bài trên Fanpage">
					{rows.map((row) => (
						<Post key={row.id} row={row} />
					))}
				</ul>
			) : (
				<EmptyState>{filter ? "Không có bài nào trong mục này." : "Chưa có bài nào. Bài trên Fanpage có hashtag #web sẽ hiện ở đây sau khi đồng bộ."}</EmptyState>
			)}
			{list.data ? <Pager page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} /> : null}
		</section>
	);
}

function Post({ row }: { row: PostRow }) {
	const { can } = useAdmin();
	const status = STATUS[row.status];
	const { post } = row;
	/** Always https and Facebook's own: parsePosts keeps no other address. */
	const publicHref = row.permalink;
	return (
		<li className="tq-fb-row">
			{row.coverUrl ? <img className="tq-fb-cover" src={row.coverUrl} alt="" width={128} height={72} loading="lazy" /> : null}
			<div className="tq-fb-text">
				<h3 className="tq-fb-title">{row.title}</h3>
				<p>
					<Badge tone={status.tone}>{status.label}</Badge>{" "}
					<span className="tq-muted">
						Đăng trên Fanpage {when(row.publishedAt)}
						{row.imageCount ? `, ${row.imageCount} ảnh` : ""}
					</span>
				</p>
				{row.error ? <p className="tq-field-error">{row.error}</p> : null}
				{row.imageError ? <p className="tq-field-error">Ảnh: {row.imageError}</p> : null}
				<p className="tq-fb-links">
					{post && !post.gone && can("posts", "view") ? (
						<Link href={`/quan-tri/bai-viet/${encodeURIComponent(post.id)}`} aria-label={`Mở bài “${post.title}”`}>
							Mở bài ({POST_STATUS[post.status]})
						</Link>
					) : post?.gone ? (
						<span className="tq-muted">Bài đã bị xóa. Đồng bộ không tạo lại.</span>
					) : null}
					{publicHref ? (
						<a href={publicHref} target="_blank" rel="noopener noreferrer" aria-label={`Xem “${row.title}” trên Facebook (mở thẻ mới)`}>
							Xem trên Facebook
						</a>
					) : null}
				</p>
			</div>
		</li>
	);
}
