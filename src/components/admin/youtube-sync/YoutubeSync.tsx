"use client";

// /quan-tri/dong-bo-youtube (RV-20.1, RV-20.5, RV-20.6): what the sync is doing, the videos it met, the suggestions to choose from, its
// runs and its settings. It makes drafts only; publishing stays in Bài viết.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Overview } from "@/admin/youtube/service";
import type { RunResult, RunRow } from "@/admin/youtube/sync";
import { api } from "../api";
import { useAdmin } from "../AdminProvider";
import { Alert, Badge, Button, errorText, Loading, PageHeader, when } from "../ui";
import { resizeCovers } from "./covers";
import { SyncSettings } from "./SyncSettings";
import { VideoList } from "./VideoList";

const POLL_MS = 2000;

const RUN_STATUS: Record<RunRow["status"], { label: string; tone: "neutral" | "ok" | "warn" | "danger" }> = {
	running: { label: "Đang chạy", tone: "warn" },
	ok: { label: "Xong", tone: "ok" },
	partial: { label: "Xong, có lỗi", tone: "warn" },
	error: { label: "Lỗi", tone: "danger" },
	stopped: { label: "Đã dừng", tone: "neutral" },
};

const countsOf = (run: Pick<RunRow, "found" | "created" | "existing" | "skipped" | "failed">) =>
	[`Xem ${run.found} video`, `tạo ${run.created} bản nháp`, run.existing ? `${run.existing} video đã có` : "", run.skipped ? `bỏ qua ${run.skipped} video ngắn` : "", run.failed ? `${run.failed} video lỗi` : ""].filter(Boolean).join(", ");

/** The state of the sync. Answers may come back out of order while a run is watched: an older one never takes the place of a newer one. */
function useOverview() {
	const [data, setData] = useState<Overview | null>(null);
	const [failed, setFailed] = useState("");
	const asked = useRef(0);
	const shown = useRef(0);
	const load = useCallback((): Promise<Overview | null> => {
		const turn = ++asked.current;
		return api<Overview>("GET", "youtube-sync").then(
			(next) => {
				if (turn > shown.current) {
					shown.current = turn;
					setData(next);
					setFailed("");
				}
				return next;
			},
			(caught) => {
				if (turn > shown.current) setFailed(errorText(caught));
				return null;
			},
		);
	}, []);
	useEffect(() => {
		void load();
	}, [load]);
	return { data, failed, load };
}

export function YoutubeSync() {
	const { can } = useAdmin();
	const { data, failed: loadError, load } = useOverview();
	const [starting, setStarting] = useState(false);
	const [typing, setTyping] = useState(false);
	const [switching, setSwitching] = useState(false);
	const [notice, setNotice] = useState("");
	const [error, setError] = useState("");
	const [savedVersion, setSavedVersion] = useState(0);
	/** Goes up when the list of videos may have changed. */
	const [round, setRound] = useState(0);
	const [covers, setCovers] = useState<{ done: number; all: number } | null>(null);
	const running = starting || !!data?.running;

	// While a run is on its way, by this page or by another person, its counts are asked for again.
	useEffect(() => {
		if (!running) return;
		// The next question waits for the answer to the last: with a slow server they would pile up and hold back everything else.
		let timer = 0;
		let alive = true;
		const ask = () => {
			timer = window.setTimeout(() => void load().then(() => alive && ask()), POLL_MS);
		};
		ask();
		return () => {
			alive = false;
			window.clearTimeout(timer);
		};
	}, [running, load]);
	const wasRunning = useRef(false);
	useEffect(() => {
		if (wasRunning.current && !running) setRound((n) => n + 1);
		wasRunning.current = running;
	}, [running]);

	async function makeSmallCovers(list: Overview["covers"]) {
		if (!list.length || !can("media", "update")) return;
		setCovers({ done: 0, all: list.length });
		const failed = await resizeCovers(list, (done) => setCovers({ done, all: list.length }));
		setCovers(null);
		if (failed) setError(`${failed} ảnh bìa chưa tạo được cỡ nhỏ. Ảnh vẫn hiện bình thường, có thể bấm “Tạo cỡ ảnh nhỏ” để thử lại.`);
		await load();
		setRound((n) => n + 1);
	}

	async function start() {
		setStarting(true);
		setNotice("");
		setError("");
		try {
			const run = await api<RunResult>("POST", "youtube-sync/run", { start: true });
			// The state first, then what is said about it: the two never tell different things.
			const now = await load();
			if (run.status === "error") setError(run.message);
			else setNotice(`${run.status === "stopped" ? run.message : "Đã đồng bộ xong."} ${countsOf(run)}.${run.status === "partial" ? ` ${run.message}` : ""}`);
			if (run.created && now) await makeSmallCovers(now.covers);
		} catch (caught) {
			await load();
			setError(errorText(caught));
		} finally {
			setStarting(false);
		}
	}

	// The switch changes the version, which rebuilds the settings form: with something typed there it waits.
	async function toggle() {
		if (!data) return;
		setSwitching(true);
		setNotice("");
		setError("");
		try {
			await api("PUT", "youtube-sync/config", { version: data.config.version, enabled: !data.config.enabled });
			await load();
			setNotice(data.config.enabled ? "Đã tắt đồng bộ. Không lượt nào chạy cho tới khi bật lại." : "Đã bật lại đồng bộ.");
		} catch (caught) {
			await load();
			setError(errorText(caught));
		} finally {
			setSwitching(false);
		}
	}

	if (!data) {
		return (
			<>
				<PageHeader title="Đồng bộ YouTube" />
				{loadError ? (
					<>
						<Alert kind="error">{loadError}</Alert>
						<Button variant="secondary" onClick={load}>
							Thử lại
						</Button>
					</>
				) : (
					<Loading />
				)}
			</>
		);
	}

	const { config, runs } = data;
	const last = runs[0];
	return (
		<div className="tq-yt">
			<PageHeader title="Đồng bộ YouTube" />
			<p className="tq-muted">Lấy video mới từ kênh YouTube của chùa về thành bản nháp trong Trí Tuệ Phật Pháp, mục Video Phật Pháp. Không bài nào tự đăng, và bài đã có không bị thay đổi.</p>

			<section className="tq-panel" aria-labelledby="yt-trang-thai">
				<h2 className="tq-h2" id="yt-trang-thai">
					Trạng thái
				</h2>
				<p className="tq-yt-state">
					{running ? <Badge tone="warn">Đang chạy</Badge> : config.enabled ? <Badge tone="ok">Đang bật</Badge> : <Badge tone="danger">Đang tắt</Badge>}{" "}
					<span>
						{running
							? last?.status === "running" && last.found
								? `${countsOf(last)}.`
								: "Đang đọc kênh YouTube."
							: !config.enabled
								? "Đồng bộ đang tắt: không chạy tự động, cũng không chạy khi bấm nút."
								: config.auto
									? `Tự động chạy mỗi giờ${data.autoByName ? `, bản nháp ghi tên ${data.autoByName}` : ""}.`
									: "Chỉ chạy khi bấm “Đồng bộ ngay”. Chế độ tự động đang tắt."}
					</span>
				</p>
				{last && !running ? (
					<p className="tq-muted">
						Lần chạy gần nhất: {when(last.startedAt)}. {countsOf(last)}.
					</p>
				) : null}
				{error ? <Alert kind="error">{error}</Alert> : null}
				{notice ? <Alert kind="success">{notice}</Alert> : null}
				{/* What went wrong last time stays in sight after a reload, until a run goes well. */}
				{!error && !notice && !running && last?.status === "error" ? <Alert kind="error">{last.message}</Alert> : null}
				{covers ? (
					<Alert>
						Đang tạo cỡ ảnh nhỏ: {covers.done}/{covers.all} ảnh bìa. Xin giữ trang này mở.
					</Alert>
				) : null}
				<div className="tq-actions">
					{can("youtubeSync", "create") ? (
						<Button busy={running} disabled={!config.enabled} onClick={start}>
							Đồng bộ ngay
						</Button>
					) : null}
					{can("youtubeSync", "update") ? (
						<Button variant="secondary" busy={switching} disabled={typing} onClick={toggle}>
							{config.enabled ? "Tắt đồng bộ" : "Bật lại đồng bộ"}
						</Button>
					) : null}
					{data.covers.length && !running && !covers && can("media", "update") ? (
						<Button variant="secondary" onClick={() => makeSmallCovers(data.covers)}>
							Tạo cỡ ảnh nhỏ cho {data.covers.length} ảnh bìa
						</Button>
					) : null}
				</div>
				{typing ? <p className="tq-hint">Phần Cấu hình bên dưới còn thay đổi chưa lưu. Lưu xong mới bật hoặc tắt được đồng bộ.</p> : null}
			</section>

			<VideoList counts={data.counts} topicsReady={data.topicsReady} round={round} onChanged={load} />

			<section className="tq-panel" aria-labelledby="yt-lan-chay">
				<h2 className="tq-h2" id="yt-lan-chay">
					Các lần chạy gần đây
				</h2>
				{runs.length ? (
					<ul className="tq-yt-list">
						{runs.map((run) => (
							<li key={run.id} className="tq-yt-run">
								<Badge tone={RUN_STATUS[run.status].tone}>{RUN_STATUS[run.status].label}</Badge>
								<span className="tq-yt-text">
									<span>
										{when(run.startedAt)}, {run.mode === "auto" ? "tự động" : run.userName ? `${run.userName} bấm chạy` : "bấm chạy"}
									</span>
									<span className="tq-muted">{countsOf(run)}</span>
									{run.message ? <span className={run.status === "error" ? "tq-field-error" : "tq-muted"}>{run.message}</span> : null}
								</span>
							</li>
						))}
					</ul>
				) : (
					<p className="tq-muted">Chưa chạy lần nào.</p>
				)}
			</section>

			{/* Rebuilt when somebody else's change arrives, so the form never sends an old version over it. */}
			<SyncSettings key={config.version} config={config} autoByName={data.autoByName} canEdit={can("youtubeSync", "update")} onChanged={setTyping} saved={savedVersion === config.version} onSaved={async () => setSavedVersion((await load())?.config.version ?? 0)} />
		</div>
	);
}
