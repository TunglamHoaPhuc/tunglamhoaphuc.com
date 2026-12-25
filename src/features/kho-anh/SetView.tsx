"use client";

// Phần xem của một bộ ảnh: hai kiểu xem trên cùng một chuỗi mốc, thanh năm dính dưới đầu trang. Ảnh của mốc nào chỉ được hỏi khi cuộn tới
// gần mốc đó; ô chờ có sẵn đúng số và đúng cỡ nên nhảy năm và đổi kiểu xem không bị trôi khi ảnh về.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Album, FIRST_PHOTOS, type AlbumPhoto } from "@/features/khoa-tu/Album";
import { Pic } from "@/features/khoa-tu/parts";
import { formatDate, formatNumber } from "@/lib/format";
import type { byYear, KhoAnhMoc } from "@/lib/kho-anh";

export type View = "ke-chuyen" | "luoi";
const VIEWS: { id: View; label: string }[] = [
	{ id: "ke-chuyen", label: "Kể chuyện" },
	{ id: "luoi", label: "Lưới" },
];
const STRIP = 4;
/** Khoảng hở giữa thanh năm và mốc được đưa lên đầu. */
const GAP = 16;

const Waiting = ({ count }: { count: number }) => (
	<ul className="kt-album" aria-hidden="true">
		{Array.from({ length: count }, (_, i) => <li key={i} className="ka-wait" />)}
	</ul>
);

function Moc({ moc, view, onAll }: { moc: KhoAnhMoc; view: View; onAll: (id: string) => void }) {
	const root = useRef<HTMLElement>(null);
	const [photos, setPhotos] = useState<AlbumPhoto[] | null>(moc.photos ?? null);
	const [failed, setFailed] = useState(false);
	const id = `moc-${moc.slug}`;

	useEffect(() => {
		if (photos || failed || !root.current) return;
		const stop = new AbortController();
		let timer: ReturnType<typeof setTimeout> | undefined;
		const load = async () => {
			try {
				const response = await fetch(`/api/public/kho-anh?moc=${encodeURIComponent(moc.slug)}`, { signal: stop.signal });
				if (!response.ok) throw new Error(String(response.status));
				setPhotos(((await response.json()) as { photos: AlbumPhoto[] }).photos);
			} catch {
				if (!stop.signal.aborted) setFailed(true);
			}
		};
		// Đợi một nhịp: cuộn lướt qua mấy chục mốc thì không hỏi mốc nào trong số đó.
		const near = new IntersectionObserver(
			([entry]) => {
				clearTimeout(timer);
				if (entry.isIntersecting) timer = setTimeout(() => { near.disconnect(); void load(); }, 150);
			},
			{ rootMargin: "500px 0px" },
		);
		near.observe(root.current);
		return () => {
			near.disconnect();
			clearTimeout(timer);
			stop.abort();
		};
	}, [photos, failed, moc.slug]);

	const count = photos?.length ?? moc.count;
	const wanted = view === "luoi" ? Math.min(count, FIRST_PHOTOS) : Math.min(count, STRIP);
	const pictures = failed ? (
		<p className="ka-failed" role="status">
			Chưa tải được ảnh của bài này. <button type="button" className="tt-sub-page-btn" onClick={() => setFailed(false)}>Thử lại</button>
		</p>
	) : !photos ? (
		<Waiting count={wanted} />
	) : view === "luoi" ? (
		<Album photos={photos} />
	) : (
		<Album photos={photos} first={STRIP} more={false} />
	);
	const heading = (
		<>
			<p className="tt-meta"><time dateTime={moc.date}>{formatDate(moc.date)}</time> · {formatNumber(count)} ảnh</p>
			<h3 className="ka-title">{moc.title}</h3>
		</>
	);
	const read = moc.href ? <Link href={moc.href} className="kt-inline" prefetch={false}>Đọc bài<span className="sr-only">: {moc.title}</span></Link> : null;
	const cover = moc.cover ?? photos?.[0]?.src ?? null;

	return (
		<article ref={root} id={id} data-moc className={view === "luoi" ? "ka-grid" : "ka-story"}>
			{view === "luoi" ? (
				<>
					<div className="ka-grid__head"><div>{heading}</div>{read}</div>
					<div className={count > FIRST_PHOTOS && !photos ? "ka-more" : undefined}>{pictures}</div>
				</>
			) : (
				<>
					<div className="ka-lead">{cover ? <Pic src={cover} width={960} height={600} widths={[360, 640, 960, 1280]} sizes="(min-width: 1280px) 700px, (min-width: 992px) 56vw, 100vw" /> : null}</div>
					<div className="ka-text">
						{heading}
						{moc.summary ? <p>{moc.summary}</p> : null}
						<div className="ka-strip">{pictures}</div>
						<div className="ka-actions">
							{count > STRIP ? <button type="button" className="tt-sub-page-btn" onClick={() => onAll(id)}>Xem đủ {formatNumber(count)} ảnh<span className="sr-only"> của {moc.title}</span></button> : null}
							{read}
						</div>
					</div>
				</>
			)}
		</article>
	);
}

export function SetView({ years }: { years: ReturnType<typeof byYear> }) {
	const bar = useRef<HTMLDivElement>(null);
	const list = useRef<HTMLDivElement>(null);
	const [view, setView] = useState<View>("ke-chuyen");
	const [year, setYear] = useState(years[0].year);

	/** Đổi kiểu xem mà mốc đang xem (hoặc `id`) đứng nguyên chỗ; địa chỉ nhớ kiểu xem và mốc để gửi hay tải lại vẫn đúng. */
	const show = (next: View, id?: string) => {
		const line = (bar.current?.getBoundingClientRect().bottom ?? 0) + GAP;
		const all = [...(list.current?.querySelectorAll<HTMLElement>("[data-moc]") ?? [])];
		const at = all.find((el) => (id ? el.id === id : el.getBoundingClientRect().bottom > line));
		const before = at?.getBoundingClientRect().top ?? 0;
		flushSync(() => setView(next));
		if (!at) return;
		window.scrollBy({ top: at.getBoundingClientRect().top - Math.max(before, line), behavior: "instant" });
		const url = new URL(window.location.href);
		if (next === "luoi") url.searchParams.set("xem", next);
		else url.searchParams.delete("xem");
		url.hash = at.id;
		window.history.replaceState(window.history.state, "", url);
		// Nút vừa bấm trong mốc biến mất cùng kiểu xem cũ: đưa tiêu điểm về chính mốc đó.
		if (id) {
			at.tabIndex = -1;
			at.focus({ preventScroll: true });
		}
	};

	// Địa chỉ có sẵn ?xem=luoi: mở đúng kiểu xem, rồi về đúng mốc hay năm ghi sau dấu #.
	useEffect(() => {
		if (new URLSearchParams(window.location.search).get("xem") !== "luoi") return;
		const frame = requestAnimationFrame(() => {
			flushSync(() => setView("luoi"));
			const target = window.location.hash && document.getElementById(decodeURIComponent(window.location.hash.slice(1)));
			if (target) target.scrollIntoView({ behavior: "instant" });
		});
		return () => cancelAnimationFrame(frame);
	}, []);

	// Năm đang xem: năm cuối cùng có tiêu đề đã lên tới dưới thanh.
	useEffect(() => {
		let frame = 0;
		const measure = () => {
			frame = 0;
			const line = (bar.current?.getBoundingClientRect().bottom ?? 0) + 120;
			const passed = [...(list.current?.querySelectorAll<HTMLElement>("[data-nam]") ?? [])].filter((el) => el.getBoundingClientRect().top <= line);
			setYear(passed.at(-1)?.dataset.nam ?? years[0].year);
		};
		const onScroll = () => {
			frame ||= requestAnimationFrame(measure);
		};
		onScroll();
		window.addEventListener("scroll", onScroll, { passive: true });
		return () => {
			cancelAnimationFrame(frame);
			window.removeEventListener("scroll", onScroll);
		};
	}, [years]);

	// Trên điện thoại dải năm cuộn ngang: giữ năm đang xem nằm trong dải.
	useEffect(() => {
		const strip = bar.current?.querySelector<HTMLElement>(".ka-years");
		const chip = strip?.querySelector<HTMLElement>("[aria-current]");
		if (strip && chip) strip.scrollTo({ left: chip.offsetLeft - (strip.clientWidth - chip.clientWidth) / 2, behavior: "instant" });
	}, [year]);

	return (
		<>
			<div ref={bar} className="ka-bar">
				<div className="tt-container ka-bar__in">
					<nav aria-label="Nhảy theo năm" className="ka-bar__nav">
						<ul className="ka-years">
							{years.map((item) => (
								<li key={item.year}><a className="ka-chip" href={`#nam-${item.year}`} aria-current={item.year === year ? "true" : undefined}>{item.year}</a></li>
							))}
						</ul>
					</nav>
					<div className="ka-switch" role="group" aria-label="Kiểu xem">
						{VIEWS.map((item) => (
							<button key={item.id} type="button" aria-pressed={view === item.id} onClick={() => view !== item.id && show(item.id)}>{item.label}</button>
						))}
					</div>
				</div>
			</div>
			<div ref={list} className="tt-container ka-list">
				{years.map((item) => (
					<section key={item.year} id={`nam-${item.year}`} data-nam={item.year} className="ka-year" aria-labelledby={`tieu-de-${item.year}`}>
						<div className="ka-year__head">
							<h2 id={`tieu-de-${item.year}`}>{item.year}</h2>
							<p>{formatNumber(item.moc.length)} bài, {formatNumber(item.count)} ảnh</p>
						</div>
						{item.moc.map((moc) => <Moc key={moc.slug} moc={moc} view={view} onAll={(id) => show("luoi", id)} />)}
					</section>
				))}
			</div>
		</>
	);
}
