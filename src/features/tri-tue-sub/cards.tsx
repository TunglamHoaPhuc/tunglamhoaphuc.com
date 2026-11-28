// Thẻ của danh sách, đúng kiểu từng loại: sách là kệ, pháp âm hàng ngang, video khung 16:9, bài viết là thẻ.
// Không có trạng thái: vẽ được cả ở máy chủ (trang 1) lẫn trình duyệt (các trang sau). Mọi ảnh có width/height.
import Link from "next/link";
import { BookOpen, Calendar, ChevronRight, Clock, Eye, FileText, Layers, Play, Video as VideoIcon, Volume2 } from "lucide-react";
import { IMAGE_BOX } from "./image-box";
import type { SubItem, SubKind } from "./types";

const ICONS = { audio: Volume2, video: VideoIcon, book: BookOpen, article: FileText } as const;

function Picture({ item, eager }: { item: SubItem; eager?: boolean }) {
	const Icon = ICONS[item.kind];
	if (!item.image) {
		return (
			<span className="tt-sub-ph" aria-hidden="true">
				<Icon />
			</span>
		);
	}
	const box = IMAGE_BOX[item.kind];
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

function Info({ item }: { item: SubItem }) {
	return (
		<div className="tt-sub-info">
			{item.date && (
				<span>
					<Calendar aria-hidden="true" />
					{item.date}
				</span>
			)}
			{item.duration ? (
				<span>
					<Clock aria-hidden="true" />
					{item.duration}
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
				<span className="tt-sub-row-body">
					<h3 className="tt-sub-name">{item.title}</h3>
					{item.excerpt ? <p className="tt-sub-excerpt">{item.excerpt}</p> : null}
					<Info item={item} />
				</span>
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
				<span className="tt-sub-card-body">
					<h3 className="tt-sub-name">{item.title}</h3>
					{item.excerpt ? <p className="tt-sub-excerpt">{item.excerpt}</p> : null}
					<Info item={item} />
				</span>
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
