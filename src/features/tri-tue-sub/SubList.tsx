"use client";

// Danh sách của một trang con: trang 1 do máy chủ dựng (initial); đổi trang, sắp xếp, tìm kiếm hỏi /api/public/tri-tue.
import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { SubItems } from "./cards";
import type { SubKind, SubPageData } from "./types";

type Sort = "moi-nhat" | "xem-nhieu";

const noun: Record<SubKind | "all", string> = { audio: "thời pháp âm", video: "video", book: "ấn phẩm", article: "bài viết", all: "mục" };

function pageWindow(page: number, count: number): (number | "…")[] {
	if (count <= 7) return Array.from({ length: count }, (_, i) => i + 1);
	const set = new Set([1, count, page - 1, page, page + 1].filter((n) => n >= 1 && n <= count));
	const sorted = [...set].sort((a, b) => a - b);
	const out: (number | "…")[] = [];
	sorted.forEach((n, i) => {
		if (i && n - sorted[i - 1] > 1) out.push("…");
		out.push(n);
	});
	return out;
}

export default function SubList({ initial, kind, muc, groups = [] }: { initial: SubPageData; kind: SubKind | "all"; muc: string; /** Nhóm độc giả có sách; rỗng thì không hiện bộ lọc. */ groups?: { key: string; name: string }[] }) {
	const [sort, setSort] = useState<Sort>("moi-nhat");
	const [typed, setTyped] = useState("");
	const [q, setQ] = useState("");
	const [group, setGroup] = useState("");
	const [page, setPage] = useState(1);
	const [retry, setRetry] = useState(0);
	// Kết quả của lần hỏi gần nhất, kèm khóa của lần hỏi đó: khóa khác khóa hiện tại nghĩa là đang chờ.
	const [got, setGot] = useState<{ key: string; error?: boolean }>({ key: "" });
	const top = useRef<HTMLDivElement>(null);
	// Danh sách đang hiện khi không ở trang 1 mặc định: giữ bản trước cho tới khi bản mới về, khỏi nháy trống.
	const [shown, setShown] = useState<SubPageData | null>(null);

	// Gõ xong 350 ms mới tìm; tìm lại thì về trang 1.
	useEffect(() => {
		if (typed.trim() === q) return;
		const t = setTimeout(() => {
			setQ(typed.trim());
			setPage(1);
		}, 350);
		return () => clearTimeout(t);
	}, [typed, q]);

	// Trang 1, mới nhất, không tìm: đúng thứ máy chủ đã dựng, khỏi hỏi API.
	const isInitial = sort === "moi-nhat" && !q && !group && page === 1;
	const key = `${sort}|${q}|${group}|${page}|${retry}`;

	useEffect(() => {
		if (isInitial) return;
		const ctrl = new AbortController();
		const params = new URLSearchParams({ kind, "sap-xep": sort, trang: String(page) });
		if (q) params.set("q", q);
		if (muc) params.set("muc", muc);
		if (group) params.set("nhom", group);
		fetch(`/api/public/tri-tue?${params}`, { signal: ctrl.signal })
			.then((r) => (r.ok ? (r.json() as Promise<SubPageData>) : Promise.reject(new Error(String(r.status)))))
			.then((d) => {
				setShown(d);
				setGot({ key });
			})
			.catch((e) => {
				if (e?.name !== "AbortError") setGot({ key, error: true });
			});
		return () => ctrl.abort();
	}, [isInitial, key, sort, q, group, page, kind, muc]);

	const answered = got.key === key;
	const failed = !isInitial && answered && got.error === true;
	const busy = !isInitial && !answered;
	const data = isInitial ? initial : (shown ?? initial);

	const goTo = (n: number) => {
		setPage(n);
		top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
	};
	const cur = data.page;

	return (
		<div className="tt-sub-wrap" ref={top} style={{ scrollMarginTop: 96 }}>
			{/* Tiêu đề h2 ẩn (chỉ đọc màn hình): trang đi h1 → h2 → h3 (tên từng mục), không nhảy cấp. */}
			<h2 className="tt-sub-vh">Danh sách</h2>
			<div className="tt-sub-tools" role="search">
				<div className="tt-sub-search">
					<Search aria-hidden="true" />
					<label className="tt-sub-vh" htmlFor="tt-sub-q">
						Tìm trong danh sách
					</label>
					<input id="tt-sub-q" className="tt-sub-input" type="search" inputMode="search" maxLength={80} placeholder="Tìm theo tên, chủ đề…" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
				</div>
				<label className="tt-sub-vh" htmlFor="tt-sub-sort">
					Sắp xếp
				</label>
				<select
					id="tt-sub-sort"
					className="tt-sub-select"
					value={sort}
					onChange={(e) => {
						setSort(e.target.value as Sort);
						setPage(1);
					}}
				>
					<option value="moi-nhat">Mới nhất</option>
					<option value="xem-nhieu">Xem nhiều nhất</option>
				</select>
			</div>
			{groups.length > 0 && (
				<div className="tt-sub-groups" role="group" aria-label="Chọn sách theo nhóm độc giả">
					{[{ key: "", name: "Tất cả" }, ...groups].map((item) => (
						<button
							key={item.key}
							type="button"
							className="tt-sub-group"
							aria-pressed={group === item.key}
							onClick={() => {
								setGroup(item.key);
								setPage(1);
							}}
						>
							{item.name}
						</button>
					))}
				</div>
			)}
			<p className="tt-sub-count" role="status" aria-live="polite">
				{failed ? "" : data.total ? `${data.total.toLocaleString("vi-VN")} ${noun[kind]}${q ? ` khớp “${q}”` : ""}` : ""}
			</p>

			<div className="tt-sub-list" aria-busy={busy}>
				{failed ? (
					<div className="tt-sub-error" role="alert">
						<p>Chưa tải được danh sách. Mời bạn thử lại sau ít phút.</p>
						<button type="button" className="tt-sub-page-btn" onClick={() => setRetry((n) => n + 1)}>
							Thử lại
						</button>
					</div>
				) : data.items.length === 0 ? (
					<div className="tt-sub-empty">{q ? "Không có mục nào khớp với từ khóa. Mời bạn thử từ khác." : "Chưa có mục nào ở đây."}</div>
				) : (
					<SubItems items={data.items} kind={kind} />
				)}

				{!failed && data.pageCount > 1 && (
					<nav aria-label="Phân trang">
						<ul className="tt-sub-pager">
							<li>
								<button type="button" className="tt-sub-page-btn" disabled={cur <= 1} onClick={() => goTo(cur - 1)} aria-label="Trang trước">
									‹
								</button>
							</li>
							{pageWindow(cur, data.pageCount).map((n, i) => (
								<li key={`${n}-${i}`}>
									{n === "…" ? (
										<span className="tt-sub-page-btn" aria-hidden="true" style={{ border: 0, background: "none", cursor: "default" }}>
											…
										</span>
									) : (
										<button type="button" className="tt-sub-page-btn" aria-current={n === cur ? "page" : undefined} aria-label={`Trang ${n}`} onClick={() => goTo(n)}>
											{n}
										</button>
									)}
								</li>
							))}
							<li>
								<button type="button" className="tt-sub-page-btn" disabled={cur >= data.pageCount} onClick={() => goTo(cur + 1)} aria-label="Trang sau">
									›
								</button>
							</li>
						</ul>
					</nav>
				)}
			</div>
		</div>
	);
}
