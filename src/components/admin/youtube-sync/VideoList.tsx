"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Overview, VideoRow } from "@/admin/youtube/service";
import { api, apiList } from "../api";
import { useAdmin } from "../AdminProvider";
import { useLoader, usePage } from "../media/imageTools";
import { Alert, Badge, Button, EmptyState, errorText, Loading, Pager, when } from "../ui";

const STATUS: Record<VideoRow["status"], { label: string; tone: "neutral" | "ok" | "danger" }> = {
	draft: { label: "Đã tạo bản nháp", tone: "ok" },
	existing: { label: "Đã có bài từ trước", tone: "neutral" },
	short: { label: "Video ngắn, bỏ qua", tone: "neutral" },
	error: { label: "Lỗi", tone: "danger" },
};
const POST_STATUS: Record<NonNullable<VideoRow["post"]>["status"], string> = { draft: "Bản nháp", pending: "Chờ duyệt", scheduled: "Đã hẹn giờ", published: "Đã xuất bản", hidden: "Tạm ẩn" };

export function VideoList({ counts, topicsReady, round, onChanged }: { counts: Overview["counts"]; topicsReady: boolean; round: number; onChanged: () => void }) {
	const [filter, setFilter] = useState("");
	const [page, setPage] = usePage(filter);
	const list = useLoader(() => apiList<VideoRow>(`youtube-sync/videos?filter=${filter}&page=${page}`), `${filter}|${page}|${round}`);
	const [notice, setNotice] = useState("");
	const said = useRef<HTMLDivElement>(null);
	// The row's form is gone after a choice: the focus goes to what was said about it.
	useEffect(() => {
		if (notice) said.current?.focus();
	}, [notice]);

	const filters: [string, string, number][] = [
		["", "Tất cả", counts.all],
		["waiting", "Gợi ý chờ duyệt", counts.waiting],
		["draft", "Bản nháp đã tạo", counts.draft],
		["error", "Có lỗi", counts.error],
	];
	const changed = (text: string) => {
		setNotice(text);
		list.reload();
		onChanged();
	};
	const rows = list.data?.rows ?? [];
	return (
		<section className="tq-panel" aria-labelledby="yt-video">
			<h2 className="tq-h2" id="yt-video">
				Video đã gặp
			</h2>
			<div className="tq-actions tq-yt-filters" role="group" aria-label="Lọc danh sách video">
				{filters.map(([key, label, count]) => (
					<button key={key || "all"} type="button" className={`tq-btn tq-btn--small ${filter === key ? "tq-btn--primary" : "tq-btn--secondary"}`} aria-pressed={filter === key} onClick={() => (setNotice(""), setFilter(key))}>
						{label} ({count})
					</button>
				))}
			</div>
			<div ref={said} tabIndex={-1} className="tq-yt-said">
				{notice ? <Alert kind="success">{notice}</Alert> : null}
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
				<ul className="tq-yt-list" aria-label="Video">
					{rows.map((row) => (
						<Video key={row.id} row={row} topicsReady={topicsReady} onChanged={changed} />
					))}
				</ul>
			) : (
				<EmptyState>{filter ? "Không có video nào trong mục này." : "Chưa có video nào. Bấm “Đồng bộ ngay” để lấy video từ kênh."}</EmptyState>
			)}
			{list.data ? <Pager page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} /> : null}
		</section>
	);
}

function Video({ row, topicsReady, onChanged }: { row: VideoRow; topicsReady: boolean; onChanged: (text: string) => void }) {
	const { can } = useAdmin();
	const status = STATUS[row.status];
	const { post, suggestions } = row;
	const publicHref = `https://www.youtube.com/watch?v=${row.id}`;
	const some = suggestions && (suggestions.series.length || suggestions.topics.length || suggestions.hashtags.length);
	return (
		<li className="tq-yt-video">
			{row.coverUrl ? <img className="tq-yt-cover" src={row.coverUrl} alt="" width={128} height={72} loading="lazy" /> : null}
			<div className="tq-yt-text">
				<h3 className="tq-yt-title">{row.title}</h3>
				<p className="tq-yt-meta">
					<Badge tone={status.tone}>{status.label}</Badge> <span className="tq-muted">Đăng trên YouTube {when(row.publishedAt)}</span>
				</p>
				{row.error ? <p className="tq-field-error">{row.error}</p> : null}
				{row.coverError ? <p className="tq-field-error">Ảnh bìa: {row.coverError} Hãy mở bản nháp để chọn ảnh khác.</p> : null}
				{row.series || row.topics.length ? (
					<p className="tq-muted">
						{row.series ? `Bộ bài: ${row.series.title}${row.series.part ? `, phần ${row.series.part}` : ""}. ` : ""}
						{row.topics.length ? `Chủ đề: ${row.topics.join(", ")}.` : ""}
					</p>
				) : null}
				<p className="tq-yt-links">
					{post && !post.gone && can("posts", "view") ? (
						<Link href={`/quan-tri/bai-viet/${encodeURIComponent(post.id)}`} aria-label={`Mở bài “${post.title}”`}>
							Mở bài ({POST_STATUS[post.status]})
						</Link>
					) : post?.gone ? (
						<span className="tq-muted">Bài đã bị xóa. Đồng bộ không tạo lại.</span>
					) : null}
					<a href={publicHref} target="_blank" rel="noopener noreferrer" aria-label={`Xem “${row.title}” trên YouTube (mở thẻ mới)`}>
						Xem trên YouTube
					</a>
				</p>
				{some && post ? (
					// A new version of the draft makes a new form: its choices are for the text that was read.
					<Suggestions key={post.version} row={row} post={post} suggestions={suggestions} topicsReady={topicsReady} canEdit={can("youtubeSync", "update")} onChanged={onChanged} />
				) : null}
			</div>
		</li>
	);
}

type SuggestionsProps = { row: VideoRow; post: NonNullable<VideoRow["post"]>; suggestions: NonNullable<VideoRow["suggestions"]>; topicsReady: boolean; canEdit: boolean; onChanged: (text: string) => void };

function Suggestions({ row, post, suggestions, topicsReady, canEdit, onChanged }: SuggestionsProps) {
	const { can } = useAdmin();
	const [seriesId, setSeriesId] = useState("");
	const [part, setPart] = useState("");
	const [topics, setTopics] = useState<string[]>([]);
	const [busy, setBusy] = useState("");
	const [error, setError] = useState("");
	const base = `youtube-sync/videos/${encodeURIComponent(row.id)}`;
	const choosable = suggestions.series.length + suggestions.topics.length > 0;
	const canSeries = canEdit && can("series", "update");

	async function send(what: "apply" | "dismiss") {
		setBusy(what);
		setError("");
		try {
			await api("POST", `${base}/${what}`, what === "apply" ? { postVersion: post.version, seriesId: seriesId || null, seriesPosition: Number(part) || 0, topicIds: topics } : {});
			onChanged(what === "apply" ? `Đã gắn vào bài “${post.title}”.` : `Đã bỏ qua gợi ý của “${post.title}”.`);
		} catch (caught) {
			setError(errorText(caught));
			setBusy("");
		}
	}

	return (
		<div className="tq-yt-suggest" role="group" aria-label={`Gợi ý cho ${row.title}`}>
			<p className="tq-yt-suggest-head">Gợi ý chờ duyệt</p>
			{suggestions.series.length ? (
				<fieldset className="tq-yt-choices" disabled={!canSeries || !!busy}>
					<legend className="tq-label">Bộ bài</legend>
					{suggestions.series.map((series) => (
						<label key={series.id} className="tq-check">
							{/* A checkbox that lets one be ticked: it can be taken off again, which a radio button cannot. */}
							<input type="checkbox" checked={seriesId === series.id} onChange={(event) => (setSeriesId(event.target.checked ? series.id : ""), setPart(event.target.checked ? String(series.part) : ""))} />
							<span>
								{series.title} <span className="tq-hint">{series.reason}</span>
							</span>
						</label>
					))}
					{seriesId ? (
						<label className="tq-yt-part">
							<span className="tq-label">Phần số</span>
							<input className="tq-input" type="number" inputMode="numeric" min={0} max={9999} value={part} onChange={(event) => setPart(event.target.value)} />
						</label>
					) : null}
				</fieldset>
			) : null}
			{suggestions.topics.length ? (
				<fieldset className="tq-yt-choices" disabled={!canEdit || !!busy}>
					<legend className="tq-label">Chủ đề</legend>
					{suggestions.topics.map((topic) => (
						<label key={topic.id} className="tq-check">
							<input type="checkbox" checked={topics.includes(topic.id)} onChange={(event) => setTopics(event.target.checked ? [...topics, topic.id] : topics.filter((id) => id !== topic.id))} />
							<span>
								{topic.title}
								{topic.draft ? " (chủ đề chưa đăng)" : ""} <span className="tq-hint">{topic.reason}</span>
							</span>
						</label>
					))}
				</fieldset>
			) : null}
			{suggestions.hashtags.length ? (
				<p className="tq-muted">
					{topicsReady ? "Hashtag chưa có chủ đề tương ứng: " : "Hashtag trong mô tả (hệ thống chưa có phần Chủ đề nên chưa gắn được): "}
					{suggestions.hashtags.map((tag) => `#${tag}`).join(" ")}
				</p>
			) : null}
			{suggestions.series.length && canEdit && !canSeries ? <p className="tq-muted">Bạn chưa có quyền sửa Bộ bài nên chỉ xem được gợi ý này.</p> : null}
			{error ? <Alert kind="error">{error}</Alert> : null}
			{canEdit ? (
				<div className="tq-actions">
					{choosable ? (
						<Button className="tq-btn tq-btn--primary tq-btn--small" busy={busy === "apply"} disabled={!!busy || (!seriesId && !topics.length)} onClick={() => send("apply")}>
							Gắn mục đã chọn
						</Button>
					) : null}
					<Button className="tq-btn tq-btn--secondary tq-btn--small" busy={busy === "dismiss"} disabled={!!busy} onClick={() => send("dismiss")}>
						Bỏ qua gợi ý
					</Button>
				</div>
			) : null}
		</div>
	);
}
