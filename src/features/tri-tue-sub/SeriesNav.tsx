// "Các phần khác trong bộ" ở trang bài kiểu cũ. Tệp riêng với CSS riêng nhỏ (series-nav.css): trang bài thường chỉ nạp phần này,
// không nạp tri-tue.css và tri-tue-sub.css của các trang con.
import Link from "next/link";
import { ArrowLeft, ArrowRight, Layers } from "lucide-react";
import type { SeriesDetail } from "@/lib/tlhp-content/types";
import "./series-nav.css";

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
