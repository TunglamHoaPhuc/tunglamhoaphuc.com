"use client";

import { useEffect, useRef, useState } from "react";
import { apiList } from "../api";
import { Alert, errorText } from "../ui";
import { formatBytes, formatNumber, type MediaItem } from "./imageTools";
import { fetchPictures, MAX_ZIP_BYTES, MAX_ZIP_PICTURES, type Fetched, type ZipItem } from "./zipFetch";
import { fileNameOf, uniqueNames, zipBlob, type ZipEntry } from "./zip";

type State =
	| { step: "idle"; message?: string; error?: string }
	| { step: "running"; finished: number; total: number; bytes: number }
	| { step: "partial"; items: ZipItem[]; got: Fetched };

function save(entries: ZipEntry[]) {
	const address = URL.createObjectURL(zipBlob(entries));
	const link = document.createElement("a");
	link.href = address;
	link.download = `anh-dep-${new Date().toLocaleDateString("en-CA")}.zip`;
	link.click();
	setTimeout(() => URL.revokeObjectURL(address), 60_000);
}

/** Downloads the originals of every ★ picture the filters give, on all pages, as one ZIP. `query`: those filters, without a page. */
export function ZipDownload({ active, query, total }: { active: boolean; query: string; total: number }) {
	const [state, setState] = useState<State>({ step: "idle" });
	const control = useRef<AbortController | null>(null);
	useEffect(() => () => control.current?.abort(), []);

	async function run(earlier?: { items: ZipItem[]; done: Map<string, ZipEntry> }) {
		const abort = new AbortController();
		control.current = abort;
		setState({ step: "running", finished: earlier?.done.size ?? 0, total: earlier?.items.length ?? total, bytes: 0 });
		try {
			let items = earlier?.items ?? [];
			if (!earlier) {
				const rows: MediaItem[] = [];
				for (let page = 1; page <= Math.ceil(MAX_ZIP_PICTURES / 100); page++) {
					const part = await apiList<MediaItem>(`media?${query}&page=${page}&pageSize=100`);
					abort.signal.throwIfAborted();
					rows.push(...part.rows);
					if (part.total > MAX_ZIP_PICTURES) throw new Error(`Đang lọc ra ${formatNumber(part.total)} ảnh, mỗi lần tải tối đa ${MAX_ZIP_PICTURES}. Hãy lọc thêm theo năm hoặc tháng.`);
					if (rows.length >= part.total) break;
				}
				const names = uniqueNames(rows.map(fileNameOf));
				items = rows.map((row, i) => ({ id: row.id, url: row.url, name: names[i] }));
			}
			const got = await fetchPictures(items, {
				signal: abort.signal,
				done: earlier?.done,
				onProgress: (finished, bytes) => setState({ step: "running", finished, total: items.length, bytes }),
			});
			if (got.failed.length || got.left.length) return setState({ step: "partial", items, got });
			save([...got.done.values()]);
			setState({ step: "idle", message: `Đã tải ZIP gồm ${got.done.size} ảnh gốc.` });
		} catch (caught) {
			if (abort.signal.aborted) setState({ step: "idle", message: "Đã hủy, chưa tải tệp nào." });
			else setState({ step: "idle", error: errorText(caught) });
		}
	}

	if (state.step === "running") {
		return (
			<div className="tq-kho-zip">
				<label>
					<span>
						Đang lấy ảnh gốc: {state.finished}/{state.total}, {formatBytes(state.bytes)}
					</span>
					<progress max={state.total} value={state.finished} />
				</label>
				<button type="button" className="tq-btn tq-btn--secondary tq-btn--small" onClick={() => control.current?.abort()}>
					Hủy tải
				</button>
			</div>
		);
	}
	if (state.step === "partial") {
		const { items, got } = state;
		return (
			<div className="tq-kho-zip tq-kho-zip--partial">
				<Alert kind="warning">
					{got.failed.length ? (
						<>
							<p>{got.failed.length} ảnh không lấy được:</p>
							<ul>
								{got.failed.map(({ item, reason }) => (
									<li key={item.id}>
										{item.name}: {reason}
									</li>
								))}
							</ul>
						</>
					) : null}
					{got.left.length ? (
						<>
							<p>Đủ {formatBytes(MAX_ZIP_BYTES)} cho một tệp ZIP nên {got.left.length} ảnh chưa được lấy. Hãy lọc hẹp hơn để tải tiếp những ảnh này:</p>
							<ul>
								{got.left.map((item) => (
									<li key={item.id}>{item.name}</li>
								))}
							</ul>
						</>
					) : null}
				</Alert>
				<div className="tq-actions">
					{got.done.size ? (
						<button type="button" className="tq-btn tq-btn--small" onClick={() => { save([...got.done.values()]); setState({ step: "idle", message: `Đã tải ZIP gồm ${got.done.size} ảnh gốc, thiếu ${items.length - got.done.size} ảnh.` }); }}>
							Tải ZIP gồm {got.done.size} ảnh đã lấy
						</button>
					) : null}
					{got.failed.length ? (
						<button type="button" className="tq-btn tq-btn--secondary tq-btn--small" onClick={() => void run({ items, done: got.done })}>
							Thử lại ảnh lỗi
						</button>
					) : null}
					<button type="button" className="tq-btn tq-btn--link tq-btn--small" onClick={() => setState({ step: "idle" })}>
						Đóng
					</button>
				</div>
			</div>
		);
	}
	if (!active) return null;
	const tooMany = total > MAX_ZIP_PICTURES;
	return (
		<div className="tq-kho-zip">
			<button type="button" className="tq-btn tq-btn--small" disabled={total === 0 || tooMany} onClick={() => void run()}>
				Tải ZIP {formatNumber(total)} ảnh ★
			</button>
			<span className="tq-muted">{tooMany ? `Mỗi lần tải tối đa ${MAX_ZIP_PICTURES} ảnh. Hãy lọc thêm theo năm hoặc tháng.` : `Ảnh gốc, tối đa ${formatBytes(MAX_ZIP_BYTES)} mỗi tệp ZIP.`}</span>
			{state.message ? <Alert kind="success">{state.message}</Alert> : null}
			{state.error ? <Alert kind="error">{state.error}</Alert> : null}
		</div>
	);
}
