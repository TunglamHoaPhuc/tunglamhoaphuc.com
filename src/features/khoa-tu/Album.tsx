"use client";

// Album của một kỳ: lưới ảnh là nút bấm thật (dùng được bằng bàn phím), ảnh lớn mở trong <dialog> của trình duyệt (tự giữ tiêu điểm, Esc để đóng).
import { useRef, useState, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { imageSrcSet } from "@/lib/tlhp-content/media";
import { fitImage, getImageUrl } from "@/utils/image";
import { Pic } from "./parts";

export type AlbumPhoto = { src: string; width: number | null; height: number | null; alt: string; title: string; caption: string };
export const FIRST_PHOTOS = 12;

/** Ảnh lớn: chỉ chào các bậc không vượt bề rộng thật của tệp. Không biết bề rộng thì không có srcset, để trình duyệt không tính sai cỡ ảnh. */
export function largeSources({ src, width }: Pick<AlbumPhoto, "src" | "width">): { src: string; srcSet?: string; sizes?: string } {
	const address = getImageUrl(src);
	const srcSet = width ? imageSrcSet(address, [640, 960, 1280, 1920], width) : undefined;
	return { src: fitImage(address, 1280), ...(srcSet ? { srcSet, sizes: `min(100vw, ${width}px)` } : {}) };
}

/** `first`: số ảnh hiện lúc đầu; `more={false}`: không có nút xem thêm (nơi gọi tự dẫn tới chỗ xem đủ), hộp xem ảnh vẫn đi hết album. */
export function Album({ photos, first = FIRST_PHOTOS, more = true }: { photos: AlbumPhoto[]; first?: number; more?: boolean }) {
	const grid = useRef<HTMLUListElement>(null);
	const dialog = useRef<HTMLDialogElement>(null);
	const [all, setAll] = useState(false);
	const [at, setAt] = useState<number | null>(null);
	/** Ảnh lớn đã tải xong (hoặc lỗi, khi đó trình duyệt hiện chữ thay ảnh). */
	const [settled, setSettled] = useState("");
	const shown = all ? photos : photos.slice(0, first);
	const photo = at === null ? null : photos[at];

	const showAll = () => {
		// Nút vừa bấm biến mất: tiêu điểm sang ảnh đầu tiên mới hiện, không rơi về đầu trang.
		flushSync(() => setAll(true));
		grid.current?.querySelectorAll("button")[first]?.focus();
	};
	const step = (by: number) => setAt((now) => (now === null ? now : (now + by + photos.length) % photos.length));
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
		event.preventDefault();
		step(event.key === "ArrowLeft" ? -1 : 1);
	};

	return (
		<>
			<ul ref={grid} className="kt-album">
				{shown.map((item, i) => (
					<li key={item.src}>
						<button
							type="button"
							aria-label={`Xem ảnh ${i + 1}: ${item.alt}`}
							onClick={() => {
								setAt(i);
								dialog.current?.showModal();
							}}
						>
							<Pic src={item.src} width={640} height={480} widths={[360, 640, 960]} sizes="(min-width: 1024px) 300px, (min-width: 640px) 33vw, 50vw" />
						</button>
					</li>
				))}
			</ul>
			{more && shown.length < photos.length ? (
				<p className="kt-album__more">
					<button type="button" className="tt-sub-page-btn" onClick={showAll}>Xem thêm {photos.length - shown.length} ảnh</button>
				</p>
			) : null}

			{/* Phím mũi tên đổi ảnh, bấm nền để đóng; mọi việc đó vẫn có nút bấm riêng. */}
			<dialog ref={dialog} className="kt-dialog" aria-label="Xem ảnh" onClose={() => setAt(null)} onKeyDown={onKeyDown} onClick={(event) => event.target === event.currentTarget && dialog.current?.close()}>
				{photo ? (
					<>
						<div className="kt-dialog__stage" aria-busy={settled !== photo.src}>
							{settled !== photo.src ? <p className="kt-dialog__wait">Đang tải ảnh…</p> : null}
							{/* eslint-disable-next-line @next/next/no-img-element -- srcset do largeSources tính sẵn */}
							<img key={photo.src} {...largeSources(photo)} width={photo.width ?? undefined} height={photo.height ?? undefined} alt={photo.alt} onLoad={() => setSettled(photo.src)} onError={() => setSettled(photo.src)} />
						</div>
						<div className="kt-dialog__bar">
							<button type="button" onClick={() => step(-1)} aria-label="Ảnh trước" disabled={photos.length < 2}><ChevronLeft aria-hidden="true" /></button>
							<div className="kt-dialog__text" aria-live="polite" aria-atomic="true">
								<p className="sr-only">Ảnh {(at ?? 0) + 1} trên {photos.length}: {photo.alt}</p>
								<span aria-hidden="true">{(at ?? 0) + 1}/{photos.length}</span>
								{photo.title ? <strong aria-hidden="true">{photo.title}</strong> : null}
								{photo.caption ? <p>{photo.caption}</p> : null}
							</div>
							<button type="button" onClick={() => step(1)} aria-label="Ảnh sau" disabled={photos.length < 2}><ChevronRight aria-hidden="true" /></button>
						</div>
						<button type="button" className="kt-dialog__close" onClick={() => dialog.current?.close()} aria-label="Đóng"><X aria-hidden="true" /></button>
					</>
				) : null}
			</dialog>
		</>
	);
}
