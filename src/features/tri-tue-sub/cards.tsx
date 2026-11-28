// Thẻ của danh sách, đúng kiểu từng loại: sách là kệ, pháp âm hàng ngang, video khung 16:9, bài viết là thẻ.
// Không có trạng thái: vẽ được cả ở máy chủ (trang 1) lẫn trình duyệt (các trang sau). Mọi ảnh có width/height.
import Link from "next/link";
import { BookOpen, Calendar, ChevronRight, Clock, Eye, FileText, Layers, Play, Video as VideoIcon, Volume2 } from "lucide-react";
import { IMAGE_BOX } from "./image-box";
import type { SubItem, SubKind } from "./types";

const ICONS = { audio: Volume2, video: VideoIcon, book: BookOpen, article: FileText } as const;

// Mục không có ảnh dùng ảnh toàn cảnh chùa (public/images/hero), đúng cỡ từng loại để không phải kéo giãn ảnh nhỏ.
const DEFAULT_IMAGE: Record<SubKind, { src: string; w: number; h: number }> = {
	book: { src: "/images/hero/toan-canh-chua-doc-760.webp", w: 760, h: 1080 },
	audio: { src: "/images/hero/toan-canh-chua-nho.webp", w: 160, h: 160 },
	video: { src: "/images/hero/toan-canh-chua-1280.webp", w: 1280, h: 720 },
	article: { src: "/images/hero/toan-canh-chua-1280.webp", w: 1280, h: 720 },
};

function Picture({ item, eager }: { item: SubItem; eager?: boolean }) {
	const box = IMAGE_BOX[item.kind];
	if (!item.image) {
		const d = DEFAULT_IMAGE[item.kind];
		return (
			// eslint-disable-next-line @next/next/no-img-element
			<img className="tt-sub-img is-default" src={d.src} width={d.w} height={d.h} alt="" loading={eager ? "eager" : "lazy"} decoding="async" />
		);
	}
	return (
		// eslint-disable-next-line @next/next/no-img-element
		<img
			className="tt-sub-img"
			src={item.image.src}
			srcSet={item.image.srcSet}
			sizes={box.sizes}
			width={box.width}
			height={box.height}
			alt=""
			loading={eager ? "eager" : "lazy"}
			decoding="async"
			style={{ objectPosition: item.image.position }}
		/>
	);
}

function Info({ item, hideDuration }: { item: SubItem; hideDuration?: boolean }) {
	const duration = hideDuration ? "" : item.duration;
	// Không có gì để hiện thì không vẽ khối rỗng (khỏi để khoảng trống).
	if (!item.date && !duration && !(item.isSeries && item.partCount) && !(item.views > 0)) return null;
	return (
		<div className="tt-sub-info">
			{item.date && (
				<span>
					<Calendar aria-hidden="true" />
					{item.date}
				</span>
			)}
			{duration ? (
				<span>
					<Clock aria-hidden="true" />
					{duration}
				</span>
			) : null}
			{item.isSeries && item.partCount ? (
				<span>
					<Layers aria-hidden="true" />
					{item.partCount} phần
				</span>
			) : null}
			{item.views > 0 && (
				<span>
					<Eye aria-hidden="true" />
					{item.views.toLocaleString("vi-VN")} lượt xem
				</span>
			)}
		</div>
	);
}

const SeriesTag = () => (
	<span className="tt-sub-chip tt-sub-series-tag">
		<Layers aria-hidden="true" size={12} />
		Bộ
	</span>
);

function Book({ item, i }: { item: SubItem; i: number }) {
	return (
		<li>
			<Link href={item.href} className="tt-sub-book tt-sub-card-link" prefetch={false}>
				<span className="tt-sub-book-cover">
					{item.isSeries && <SeriesTag />}
					<Picture item={item} eager={i < 3} />
				</span>
				<h3 className="tt-sub-name">{item.title}</h3>
				{item.author ? <p className="tt-sub-author">{item.author}</p> : null}
				<Info item={item} />
			</Link>
		</li>
	);
}

function Row({ item, i }: { item: SubItem; i: number }) {
	return (
		<li>
			<Link href={item.href} className="tt-sub-row" prefetch={false}>
				{item.order ? <span className="tt-sub-row-num">{item.order}</span> : null}
				<span className="tt-sub-row-media">
					<Picture item={item} eager={i < 3} />
				</span>
				<div className="tt-sub-row-body">
					<h3 className="tt-sub-name">{item.title}</h3>
					{item.excerpt ? <p className="tt-sub-excerpt">{item.excerpt}</p> : null}
					<Info item={item} hideDuration />
				</div>
				{item.duration ? (
					<span className="tt-sub-dur">
						<Clock aria-hidden="true" />
						{item.duration}
					</span>
				) : null}
				<span className="tt-sub-row-go" aria-hidden="true">
					{item.kind === "audio" ? <Play /> : <ChevronRight />}
				</span>
			</Link>
		</li>
	);
}

function Card({ item, i, kind }: { item: SubItem; i: number; kind: SubKind }) {
	const Icon = ICONS[item.kind];
	return (
		<li className={kind === "video" ? "tt-sub-video" : undefined}>
			<Link href={item.href} className="tt-sub-card" prefetch={false}>
				<span className="tt-sub-card-media">
					{item.isSeries && <SeriesTag />}
					<Picture item={item} eager={i < 2} />
					{kind === "video" && (
						<span className="tt-sub-play" aria-hidden="true">
							<span>
								<Play />
							</span>
						</span>
					)}
					{kind !== "video" && !item.isSeries && (
						<span className="tt-sub-chip" style={{ position: "absolute", right: 10, top: 10 }}>
							<Icon aria-hidden="true" size={12} />
							{item.tag}
						</span>
					)}
				</span>
				<div className="tt-sub-card-body">
					<h3 className="tt-sub-name">{item.title}</h3>
					{item.excerpt ? <p className="tt-sub-excerpt">{item.excerpt}</p> : null}
					<Info item={item} />
				</div>
			</Link>
		</li>
	);
}

/** Danh sách theo kiểu của `kind` (mọi mục cùng một kiểu). */
export function SubItems({ items, kind }: { items: SubItem[]; kind: SubKind | "all" }) {
	if (kind === "book")
		return (
			<ul className="tt-sub-shelf">
				{items.map((it, i) => (
					<Book key={it.key} item={it} i={i} />
				))}
			</ul>
		);
	if (kind === "audio")
		return (
			<ul className="tt-sub-rows">
				{items.map((it, i) => (
					<Row key={it.key} item={it} i={i} />
				))}
			</ul>
		);
	const k: SubKind = kind === "all" ? "article" : kind;
	return (
		<ul className="tt-sub-cards">
			{items.map((it, i) => (
				<Card key={it.key} item={it} i={i} kind={k} />
			))}
		</ul>
	);
}
