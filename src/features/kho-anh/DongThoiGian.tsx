"use client";

// Đầu trang /kho-anh: dòng thời gian quỹ đạo, mỗi mốc là một năm có ảnh thật (lib/kho-anh `yearsOfSets`). Máy chủ dựng sẵn mọi năm kèm liên kết:
// không có JavaScript thì đó là một danh sách thường; có JavaScript thì CSS hiện đường cong và chỉ mở năm được chọn (giảm chuyển động chỉ tắt hiệu ứng).
// Năm đang chọn nằm ở `?nam=`, đọc ở trình duyệt để trang vẫn dựng tĩnh (revalidate) và canonical không đổi.
import Link from "next/link";
import { useEffect, useRef, useSyncExternalStore, type CSSProperties, type MouseEvent, type SyntheticEvent } from "react";
import { Pic } from "@/features/khoa-tu/parts";
import { ChevronIcon } from "@/features/tri-tue/icons";
import { formatNumber } from "@/lib/format";
import type { KhoAnhNam } from "@/lib/kho-anh";

/** Cấu hình của một năm (đợt B, admin nhập). Thiếu mục nào thì không hiện nhãn, mô tả; ảnh đại diện lấy ảnh bìa thật của năm. */
export type CauHinhNam = { label?: string; text?: string; image?: string };
/** Cấu hình cả đầu trang; thiếu hay rỗng thì dùng giá trị trong mã. `years` khóa theo năm ("2021"); năm không có ảnh thì bỏ qua. */
export type CauHinhKhoAnh = { title?: string; text?: string; image?: string | null; imagePosition?: string; years?: Readonly<Record<string, CauHinhNam>> };

type Props = {
	years: KhoAnhNam[];
	title: string;
	text: string;
	/** Ảnh nền đầu trang; không có thì nền tối trơn. */
	image?: string | null;
	/** Điểm lấy khung của ảnh nền (`object-position`). */
	imagePosition?: string;
	config?: CauHinhKhoAnh["years"];
};

// Độ cao (% khung) của các mốc, lặp lại theo vòng nên đường cong uốn đều với bất kỳ số năm nào.
const HEIGHTS = [70, 32, 56, 24, 64];
const MAP_W = 1000;
const MAP_H = 320;

/** Chỗ đứng của từng mốc (% ngang, % dọc): chia đều bề ngang; chỉ một mốc thì đứng giữa. */
export function orbitPoints(n: number): { x: number; y: number }[] {
	return Array.from({ length: n }, (_, i) => ({ x: ((i + 0.5) / n) * 100, y: n === 1 ? 50 : HEIGHTS[i % HEIGHTS.length] }));
}

/** Đường cong đi qua mọi mốc, kéo ra hai mép; dưới hai mốc thì không vẽ. */
export function orbitPath(points: readonly { x: number; y: number }[]): string {
	if (points.length < 2) return "";
	const at = points.map((p) => ({ x: (p.x / 100) * MAP_W, y: (p.y / 100) * MAP_H }));
	const all = [{ x: 0, y: at[0].y }, ...at, { x: MAP_W, y: at[at.length - 1].y }];
	const round = (value: number) => Math.round(value * 10) / 10;
	return all.slice(1).reduce((d, p, i) => {
		const mid = round((all[i].x + p.x) / 2);
		return `${d} C ${mid} ${round(all[i].y)}, ${mid} ${round(p.y)}, ${round(p.x)} ${round(p.y)}`;
	}, `M 0 ${round(all[0].y)}`);
}

const CHANGED = "ka:nam";
const subscribe = (notify: () => void) => {
	window.addEventListener("popstate", notify);
	window.addEventListener(CHANGED, notify);
	return () => {
		window.removeEventListener("popstate", notify);
		window.removeEventListener(CHANGED, notify);
	};
};
const readYear = () => new URLSearchParams(window.location.search).get("nam");

const hideBroken = (event: SyntheticEvent) => {
	(event.target as HTMLElement).style.visibility = "hidden";
};

export function DongThoiGian({ years, title, text, image, imagePosition, config }: Props) {
	const wanted = useSyncExternalStore(subscribe, readYear, () => null);
	const open = years.some((y) => y.year === wanted) ? wanted : null;
	const map = useRef<HTMLDivElement>(null);
	const points = orbitPoints(years.length);
	// Người xem vừa bấm một mốc thì đưa tiêu điểm vào tiêu đề khối; mở bằng địa chỉ hay nút Quay lại thì chỉ cuộn.
	const focusNext = useRef(false);

	// Dải năm cuộn ngang trên điện thoại: đưa năm đang chọn vào giữa, không làm trang cuộn dọc.
	useEffect(() => {
		const box = map.current;
		const mark = box?.querySelector<HTMLElement>("[aria-current]");
		if (box && mark) box.scrollLeft += mark.getBoundingClientRect().left - box.getBoundingClientRect().left - (box.clientWidth - mark.offsetWidth) / 2;
	}, [open]);

	useEffect(() => {
		const focus = focusNext.current;
		focusNext.current = false;
		const heading = open ? document.getElementById(`ka-nam-${open}-ten`) : null;
		if (!heading) return;
		if (focus) heading.focus({ preventScroll: true });
		const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		heading.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" });
	}, [open]);

	const choose = (event: MouseEvent, year: string) => {
		if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
		event.preventDefault();
		const url = year === open ? window.location.pathname : `?nam=${year}`;
		focusNext.current = year !== open;
		// Lần mở đầu thêm một bước lịch sử; đổi năm hay đóng thì thay tại chỗ để không phải Quay lại nhiều lần.
		if (open) window.history.replaceState(null, "", url);
		else window.history.pushState(null, "", url);
		window.dispatchEvent(new Event(CHANGED));
	};

	return (
		<section className="ka-orbit" aria-labelledby="kt-title" style={imagePosition ? ({ "--ka-pos": imagePosition } as CSSProperties) : undefined}>
			{image ? <Pic src={image} width={1280} height={720} widths={[640, 960, 1280, 1920]} sizes="100vw" className="ka-orbit__bg" priority /> : null}
			<div className="tt-container">
				<h1 id="kt-title" className="tt-hero__title">{title}</h1>
				<p className="tt-hero__text">{text}</p>
				<nav className="tt-crumbs" aria-label="Đường dẫn">
					<Link href="/" prefetch={false}>Trang chủ</Link>
					<ChevronIcon />
					<span aria-current="page">{title}</span>
				</nav>
				{years.length ? (
					<div className="ka-time">
						<div className="ka-map" ref={map}>
							<div className="ka-map__in" style={{ "--n": years.length } as CSSProperties}>
								{years.length > 1 ? (
									<svg className="ka-map__curve" viewBox={`0 0 ${MAP_W} ${MAP_H}`} preserveAspectRatio="none" aria-hidden="true">
										<path d={orbitPath(points)} />
									</svg>
								) : null}
								<ol className="ka-marks" aria-label="Các năm có ảnh">
									{years.map(({ year, covers }, i) => {
										const cover = config?.[year]?.image || covers[0]?.src;
										return (
											<li key={year} className="ka-mark" style={{ "--x": `${points[i].x}%`, "--y": `${points[i].y}%`, "--i": i } as CSSProperties}>
												<a href={`?nam=${year}`} aria-current={year === open ? "true" : undefined} aria-expanded={year === open} aria-controls={`ka-nam-${year}`} onClick={(event) => choose(event, year)}>
													<span className="ka-mark__dot" onErrorCapture={hideBroken}>
														{cover ? <Pic src={cover} width={160} height={160} widths={[160, 360]} sizes="72px" /> : null}
													</span>
													<span className="ka-mark__year">{year}</span>
												</a>
											</li>
										);
									})}
								</ol>
							</div>
						</div>
						<p className="ka-hint">{open ? null : <span className="ka-hint__pick">Chọn một năm để xem ảnh. </span>}Năm ghi theo ngày đăng bài.</p>
						{years.map(({ year, posts, count, covers, sets }) => {
							const own = config?.[year];
							return (
								<section key={year} id={`ka-nam-${year}`} className="ka-nam" aria-labelledby={`ka-nam-${year}-ten`} data-open={year === open ? "" : undefined}>
									<div className="ka-nam__head">
										<h2 id={`ka-nam-${year}-ten`} tabIndex={-1}>{year}</h2>
										{own?.label ? <p className="ka-nam__label">{own.label}</p> : null}
										<p className="ka-nam__count">{formatNumber(posts)} bài, {formatNumber(count)} ảnh</p>
									</div>
									{own?.text ? <p className="ka-nam__text">{own.text}</p> : null}
									{covers.length ? (
										<ul className="ka-covers">
											{covers.map((cover) => (
												<li key={cover.src} onErrorCapture={hideBroken}>
													<Pic src={cover.src} width={480} height={360} widths={[360, 640]} sizes="(min-width: 700px) 240px, 45vw" alt={cover.title} />
												</li>
											))}
										</ul>
									) : null}
									<ul className="ka-nam__sets">
										{sets.map((set) => (
											<li key={set.slug}>
												<a className="ka-chip" href={`${set.path}#nam-${year}`}>Xem đủ ảnh năm {year} của {set.title}</a>
											</li>
										))}
									</ul>
								</section>
							);
						})}
					</div>
				) : null}
			</div>
		</section>
	);
}
