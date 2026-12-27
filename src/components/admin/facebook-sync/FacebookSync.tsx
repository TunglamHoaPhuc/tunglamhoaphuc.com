"use client";

// /quan-tri/dong-bo-fanpage (RV-20.8): what the sync is doing, whether Facebook still lets it in, the #web posts it met, its runs and its
// settings. It makes drafts only; publishing stays in Bài viết. Built like the screen Đồng bộ YouTube.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Overview } from "@/admin/facebook/service";
import type { RunResult, RunRow } from "@/admin/facebook/sync";
import { api } from "../api";
import { useAdmin } from "../AdminProvider";
import { Alert, Badge, Button, errorText, Loading, PageHeader, when } from "../ui";
import { resizeCovers } from "../youtube-sync/covers";
import { FacebookSettings } from "./FacebookSettings";
import { PostList } from "./PostList";

const POLL_MS = 2000;

const RUN_STATUS: Record<RunRow["status"], { label: string; tone: "neutral" | "ok" | "warn" | "danger" }> = {
	running: { label: "Đang chạy", tone: "warn" },
	ok: { label: "Xong", tone: "ok" },
	partial: { label: "Xong, có lỗi", tone: "warn" },
	error: { label: "Lỗi", tone: "danger" },
	stopped: { label: "Đã dừng", tone: "neutral" },
};

const countsOf = (run: Pick<RunRow, "scanned" | "found" | "created" | "existing" | "failed">) =>
	[`Đọc ${run.scanned} bài`, `${run.found} bài có #web`, `tạo ${run.created} bản nháp`, run.existing ? `${run.existing} bài đã có` : "", run.failed ? `${run.failed} bài lỗi` : ""].filter(Boolean).join(", ");

/** The state of the sync. Answers may come back out of order while a run is watched: an older one never takes the place of a newer one. */
function useOverview() {
	const [data, setData] = useState<Overview | null>(null);
	const [failed, setFailed] = useState("");
	const asked = useRef(0);
	const shown = useRef(0);
	const load = useCallback((): Promise<Overview | null> => {
		const turn = ++asked.current;
		return api<Overview>("GET", "facebook-sync").then(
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

export function FacebookSync() {
	const { can } = useAdmin();
	const { data, failed: loadError, load } = useOverview();
	const [starting, setStarting] = useState(false);
	const [typing, setTyping] = useState(false);
	const [switching, setSwitching] = useState(false);
	const [notice, setNotice] = useState("");
	const [error, setError] = useState("");
	/** The version this page saved; null until it saves one (the settings nobody has saved are version 0). */
	const [savedVersion, setSavedVersion] = useState<number | null>(null);
	/** Goes up when the list of posts may have changed. */
	const [round, setRound] = useState(0);
	const [pictures, setPictures] = useState<{ done: number; all: number } | null>(null);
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

	async function compress(list: Overview["pictures"]) {
		if (!list.length || !can("media", "update")) return;
		setPictures({ done: 0, all: list.length });
		const failed = await resizeCovers(list, (done) => setPictures({ done, all: list.length }));
		setPictures(null);
		if (failed) setError(`${failed} ảnh chưa nén được sang WebP. Ảnh vẫn hiện bình thường, có thể bấm “Nén ảnh” để thử lại.`);
		await load();
		setRound((n) => n + 1);
	}

	async function start() {
		setStarting(true);
		setNotice("");
		setError("");
		try {
			const run = await api<RunResult>("POST", "facebook-sync/run", { start: true });
			// The state first, then what is said about it: the two never tell different things.
			const now = await load();
			// A refused token is said by the warning on top, not twice.
			if (run.status === "error") setError(now?.alert ? "" : run.message);
			else setNotice([run.status === "stopped" ? run.message : "Đã đồng bộ xong.", `${countsOf(run)}.`, run.status === "stopped" ? "" : run.message].filter(Boolean).join(" "));
			if (run.created && now) await compress(now.pictures);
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
			await api("PUT", "facebook-sync/config", { version: data.config.version, enabled: !data.config.enabled });
			await load();
			setNotice(data.config.enabled ? "Đã tắt đồng bộ. Không lượt nào chạy cho tới khi bật lại." : "Đã bật đồng bộ.");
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
				<PageHeader title="Đồng bộ Fanpage" />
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

	const { config, runs, alert } = data;
	const last = runs[0];
	const badge = running ? (
		<Badge tone="warn">Đang chạy</Badge>
	) : !config.ready ? (
		<Badge tone="danger">{config.tokenSet ? "Chưa có mã Trang" : "Chưa có mã truy cập"}</Badge>
	) : !config.enabled ? (
		<Badge tone="danger">Đang tắt</Badge>
	) : alert ? (
		<Badge tone="danger">Mất quyền đọc Trang</Badge>
	) : (
		<Badge tone="ok">Đang bật</Badge>
	);
	const state = running
		? last?.status === "running" && last.scanned
			? `${countsOf(last)}.`
			: "Đang đọc Fanpage."
		: !config.ready
			? "Đồng bộ đang tắt. Nhập mã Trang và mã truy cập ở phần Cấu hình, rồi bật đồng bộ."
			: !config.enabled
				? "Đồng bộ đang tắt: không chạy tự động, cũng không chạy khi bấm nút."
				: !config.auto
					? "Chỉ chạy khi bấm “Đồng bộ ngay”. Chế độ tự động đang tắt."
					: alert
						? "Chế độ tự động tạm ngừng cho tới khi có mã mới hoặc bấm chạy lại thành công."
						: `Tự động chạy mỗi giờ${data.autoByName ? `, bản nháp ghi tên ${data.autoByName}` : ""}.`;
	return (
		<div className="tq-fb">
			<PageHeader title="Đồng bộ Fanpage" />
			<p className="tq-muted">Lấy các bài có hashtag #web trên Fanpage của chùa về thành bản nháp trong Dòng Chảy Hoằng Pháp, ảnh đưa vào Thư viện Media. Không bài nào tự đăng, và bài đã có không bị thay đổi.</p>

			<section className="tq-panel" aria-labelledby="fb-trang-thai">
				<h2 className="tq-h2" id="fb-trang-thai">
					Trạng thái
				</h2>
				<p className="tq-fb-state">
					{badge} <span>{state}</span>
				</p>
				{last && !running ? (
					<p className="tq-muted">
						Lần chạy gần nhất: {when(last.startedAt)}. {countsOf(last)}.
					</p>
				) : null}
				{/* Stays through reloads until a run goes well or a new token is in. */}
				{alert && !running ? (
					<Alert kind="error">
						{alert.message} Cấu hình và các bản nháp đã tạo vẫn còn nguyên. (Phát hiện lúc {when(alert.at)})
					</Alert>
				) : null}
				{error ? <Alert kind="error">{error}</Alert> : null}
				{notice ? <Alert kind="success">{notice}</Alert> : null}
				{!alert && !error && !notice && !running && last?.status === "error" ? <Alert kind="error">{last.message}</Alert> : null}
				{pictures ? (
					<Alert>
						Đang nén ảnh sang WebP: {pictures.done}/{pictures.all} ảnh. Xin giữ trang này mở.
					</Alert>
				) : null}
				<div className="tq-actions">
					{can("facebookSync", "create") ? (
						<Button busy={running} disabled={!config.enabled || !config.ready} onClick={start}>
							Đồng bộ ngay
						</Button>
					) : null}
					{can("facebookSync", "update") && (config.ready || config.enabled) ? (
						<Button variant="secondary" busy={switching} disabled={typing} onClick={toggle}>
							{config.enabled ? "Tắt đồng bộ" : "Bật đồng bộ"}
						</Button>
					) : null}
					{data.pictures.length && !running && !pictures && can("media", "update") ? (
						<Button variant="secondary" onClick={() => compress(data.pictures)}>
							Nén {data.pictures.length} ảnh sang WebP
						</Button>
					) : null}
				</div>
				{typing ? <p className="tq-hint">Phần Cấu hình bên dưới còn thay đổi chưa lưu. Lưu xong mới bật hoặc tắt được đồng bộ.</p> : null}
			</section>

			<PostList counts={data.counts} round={round} />

			<section className="tq-panel" aria-labelledby="fb-lan-chay">
				<h2 className="tq-h2" id="fb-lan-chay">
					Các lần chạy gần đây
				</h2>
				{runs.length ? (
					<ul className="tq-fb-list">
						{runs.map((run) => (
							<li key={run.id} className="tq-fb-row">
								<Badge tone={RUN_STATUS[run.status].tone}>{RUN_STATUS[run.status].label}</Badge>
								<span className="tq-fb-text">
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
			<FacebookSettings key={config.version} config={config} autoByName={data.autoByName} canEdit={can("facebookSync", "update")} onChanged={setTyping} saved={savedVersion === config.version} onSaved={async () => setSavedVersion((await load())?.config.version ?? null)} />
		</div>
	);
}
