// Các trang dựng ở máy chủ: trang con của chuyên mục, trang bộ, khối "Các phần khác trong bộ" ở trang bài.
// Không đọc searchParams nên cache được; trang sau/sắp xếp/tìm của trang con đi qua /api/public/tri-tue.
import Link from "next/link";
import { ArrowLeft, ArrowRight, Layers, Play } from "lucide-react";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/v3-seo";
import { SubItems } from "./cards";
import { IMAGE_BOX } from "./image-box";
import { postToItem, subPage, type SubCategory } from "./query";
import SubList from "./SubList";
import type { ContentRepository, SeriesDetail } from "@/lib/tlhp-content/types";
import type { SubItem, SubKind } from "./types";
import { imageSrcSet } from "@/lib/tlhp-content/media";
import { fitImage, getImageUrl } from "@/utils/image";
import { dmy } from "@/lib/wisdom";
import { kindOfPost } from "./kind";
import "@/features/tri-tue/tri-tue.css";
import "./tri-tue-sub.css";

const LEAD: Record<SubKind, string> = {
	audio: "Các thời pháp âm để nghe mọi lúc, mọi nơi.",
	video: "Các buổi giảng và video Phật pháp của Tùng Lâm Hòa Phúc.",
	book: "Ấn phẩm và sách do chùa biên soạn, lưu thông pháp bảo.",
	article: "Bài viết và câu chuyện lưu thông pháp bảo.",
};

const CRUMB = (current: string) => (
	<nav className="tt-sub-crumb" aria-label="Đường dẫn">
		<Link href="/">Trang chủ</Link>
		<span aria-hidden="true">/</span>
		<Link href="/tri-tue-phat-phap">Trí Tuệ Phật Pháp</Link>
		<span aria-hidden="true">/</span>
		<span aria-current="page">{current}</span>
	</nav>
);

export function subCategoryMetadata(cat: Pick<SubCategory, "slug" | "name" | "kind">): Metadata {
	return pageMetadata({ title: `${cat.name} · Trí Tuệ Phật Pháp`, description: LEAD[cat.kind], path: `/tri-tue-phat-phap/${cat.slug}` });
}

export async function SubCategoryPage({ cat, repo }: { cat: SubCategory; repo: ContentRepository }) {
	const initial = await subPage({ kind: cat.kind, muc: cat.muc }, repo);
	return (
		<div className="tt-root tt-sub">
			<header className="tt-sub-head">
				<div className="tt-sub-wrap">
					{CRUMB(cat.name)}
					<h1 className="tt-sub-title">{cat.name}</h1>
					<p className="tt-sub-lead">{LEAD[cat.kind]}</p>
				</div>
			</header>
			<SubList initial={initial} kind={cat.kind} muc={cat.muc} />
		</div>
	);
}

// ── Trang bộ ────────────────────────────────────────────────────────────────

export function seriesMetadata(series: Pick<SeriesDetail, "slug" | "title" | "description" | "coverUrl">): Metadata {
	return pageMetadata({ title: `${series.title} · Trí Tuệ Phật Pháp`, description: series.description || `Bộ bài ${series.title} của Tùng Lâm Hòa Phúc.`, path: `/tri-tue-phat-phap/bo/${series.slug}`, image: series.coverUrl ? getImageUrl(series.coverUrl) : null });
}

const partItems = (series: SeriesDetail): SubItem[] => series.parts.map((p, i) => postToItem(p, p.kind ?? kindOfPost(p.category.slug, p.title), i + 1));

export function SeriesPage({ series }: { series: SeriesDetail }) {
	const items = partItems(series);
	const cover = series.coverUrl ? getImageUrl(series.coverUrl) : "";
	const box = IMAGE_BOX[series.kind];
	const wide = series.kind === "video" || series.kind === "article";
	const verb = series.kind === "audio" ? "Nghe từ phần 1" : series.kind === "video" ? "Xem từ phần 1" : "Đọc từ phần 1";
	return (
		<div className="tt-root tt-sub">
			<header className="tt-sub-head">
				<div className="tt-sub-wrap">
					{CRUMB(series.title)}
					<div className="tt-sub-series-head">
						{cover && (
							<div className={`tt-sub-series-cover${wide ? " is-wide" : series.kind === "audio" ? " is-square" : ""}`}>
								{/* eslint-disable-next-line @next/next/no-img-element */}
								<img className="tt-sub-img" src={fitImage(cover, box.width)} srcSet={imageSrcSet(cover, box.widths)} sizes="(min-width: 768px) 220px, 90vw" width={box.width} height={box.height} alt="" fetchPriority="high" decoding="async" />
							</div>
						)}
						<div>
							<h1 className="tt-sub-title">{series.title}</h1>
							{series.description && <p className="tt-sub-lead">{series.description}</p>}
							<div className="tt-sub-meta">
								<span>{series.partCount} phần</span>
								{series.latestDate && <span>Cập nhật {dmy(series.latestDate)}</span>}
							</div>
							{items[0] && (
								<Link href={items[0].href} className="tt-sub-btn">
									<Play aria-hidden="true" />
									{verb}
								</Link>
							)}
						</div>
					</div>
				</div>
			</header>
			<div className="tt-sub-wrap tt-sub-series-body">
				{/* Các phần theo đúng thứ tự, để nghe hoặc xem liên tiếp: luôn là hàng ngang có số thứ tự. */}
				<SubItems items={items} kind="audio" />
			</div>
		</div>
	);
}

// ── Khối ở trang bài ────────────────────────────────────────────────────────

/** "Các phần khác trong bộ" và nút phần trước, phần sau. Bài không nằm trong danh sách phần của bộ (đã ẩn) thì không vẽ gì. */
export function SeriesNav({ series, currentId }: { series: SeriesDetail; currentId: string }) {
	const index = series.parts.findIndex((p) => p.id === currentId);
	if (index < 0) return null;
	const prev = series.parts[index - 1];
	const next = series.parts[index + 1];
	return (
		<section className="tt-sub-nav" aria-labelledby="tt-sub-nav-title">
			<h2 id="tt-sub-nav-title">
				<Layers aria-hidden="true" size={18} style={{ display: "inline", marginRight: 8, verticalAlign: "-3px" }} />
				Các phần khác trong bộ
			</h2>
			<p className="tt-sub-nav-sub">
				Bạn đang ở phần {index + 1}/{series.parts.length} của bộ <Link href={`/tri-tue-phat-phap/bo/${series.slug}`} style={{ textDecoration: "underline" }}>{series.title}</Link>.
			</p>
			<ol className="tt-sub-nav-list">
				{series.parts.map((p, i) => (
					<li key={p.id}>
						<Link href={`/tri-tue-phat-phap/${p.slug}`} className="tt-sub-nav-item" aria-current={p.id === currentId ? "true" : undefined} prefetch={false}>
							<b>{i + 1}</b>
							<span>{p.title}</span>
						</Link>
					</li>
				))}
			</ol>
			{(prev || next) && (
				<div className="tt-sub-nav-steps">
					{prev ? (
						<Link href={`/tri-tue-phat-phap/${prev.slug}`} className="tt-sub-step is-prev" rel="prev" prefetch={false}>
							<small>
								<ArrowLeft aria-hidden="true" size={12} style={{ display: "inline" }} /> Phần trước
							</small>
							<strong>{prev.title}</strong>
						</Link>
					) : (
						<span />
					)}
					{next && (
						<Link href={`/tri-tue-phat-phap/${next.slug}`} className="tt-sub-step is-next" rel="next" prefetch={false}>
							<small>
								Phần sau <ArrowRight aria-hidden="true" size={12} style={{ display: "inline" }} />
							</small>
							<strong>{next.title}</strong>
						</Link>
					)}
				</div>
			)}
		</section>
	);
}
