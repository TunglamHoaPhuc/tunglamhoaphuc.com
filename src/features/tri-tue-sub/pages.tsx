// Các trang dựng ở máy chủ: trang con của chuyên mục, trang bộ, khối "Các phần khác trong bộ" ở trang bài.
// CSS (tri-tue.css, tri-tue-sub.css) chỉ nạp ở đây: trang bài thường không import tệp này (xem [slug]/page.tsx).
// Không đọc searchParams nên cache được; trang sau/sắp xếp/tìm của trang con đi qua /api/public/tri-tue.
import Link from "next/link";
import { Play } from "lucide-react";
import { LEAD, seriesMetadata, subCategoryMetadata } from "./meta";
import { SubItems } from "./cards";
import { IMAGE_BOX } from "./image-box";
import { postToItem, subGroups, subPage, type SubCategory } from "./query";
import SubList from "./SubList";
import type { ContentRepository, SeriesDetail } from "@/lib/tlhp-content/types";
import type { SubItem } from "./types";
import { imageSrcSet } from "@/lib/tlhp-content/media";
import { fitImage, getImageUrl } from "@/utils/image";
import { dmy } from "@/lib/wisdom";
import { kindOfPost } from "./kind";
import "@/features/tri-tue/tri-tue.css";
import "./tri-tue-sub.css";

const CRUMB = (current: string) => (
	<nav className="tt-sub-crumb" aria-label="Đường dẫn">
		<Link href="/">Trang chủ</Link>
		<span aria-hidden="true">/</span>
		<Link href="/tri-tue-phat-phap">Trí Tuệ Phật Pháp</Link>
		<span aria-hidden="true">/</span>
		<span aria-current="page">{current}</span>
	</nav>
);

export async function SubCategoryPage({ cat, repo }: { cat: SubCategory; repo: ContentRepository }) {
	const [initial, groups] = await Promise.all([subPage({ kind: cat.kind, muc: cat.muc }, repo), cat.kind === "book" ? subGroups(repo) : []]);
	return (
		<div className="tt-root tt-sub">
			<header className="tt-sub-head">
				<div className="tt-sub-wrap">
					{CRUMB(cat.name)}
					<h1 className="tt-sub-title">{cat.name}</h1>
					<p className="tt-sub-lead">{LEAD[cat.kind]}</p>
				</div>
			</header>
			<SubList initial={initial} kind={cat.kind} muc={cat.muc} groups={groups} />
		</div>
	);
}

// ── Trang bộ ────────────────────────────────────────────────────────────────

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
					<div className={`tt-sub-series-head${cover ? " has-cover" : ""}`}>
						{cover && (
							<div className={`tt-sub-series-cover${wide ? " is-wide" : series.kind === "audio" ? " is-square" : ""}`}>
								{/* eslint-disable-next-line @next/next/no-img-element */}
								<img className="tt-sub-img" src={fitImage(cover, box.width)} srcSet={imageSrcSet(cover, box.widths)} sizes="(min-width: 768px) 220px, 90vw" width={box.width} height={box.height} alt="" fetchPriority="high" decoding="async" />
							</div>
						)}
						<div className="tt-sub-series-text">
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
				<h2 className="tt-sub-vh">Các phần của bộ</h2>
				{/* Các phần theo đúng thứ tự, để nghe hoặc xem liên tiếp: luôn là hàng ngang có số thứ tự. */}
				<SubItems items={items} kind="audio" />
			</div>
		</div>
	);
}

export { seriesMetadata, subCategoryMetadata };
