// Các mảnh dùng chung của ba trang /khoa-tu: ảnh, đầu trang, nút. Lớp tt-* là của tri-tue.css, kt-* của khoa-tu.css (nạp ở các page.tsx).
import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { ChevronIcon } from "@/features/tri-tue/icons";
import { imageSources } from "@/lib/image-sources";

export const DEFAULT_COVER = "/images/hero/toan-canh-chua-1280.webp";

type PicProps = { src: string; width: number; height: number; widths: readonly number[]; sizes: string; /** Bề rộng thật của tệp, khi biết. */ originalWidth?: number | null; alt?: string; className?: string; priority?: boolean };

export const Pic = ({ src, width, height, widths, sizes, originalWidth, alt = "", className, priority }: PicProps) => (
	// eslint-disable-next-line @next/next/no-img-element -- srcset và kích thước do imageSources tính sẵn
	<img {...imageSources(src, width, widths, sizes, originalWidth)} width={width} height={height} alt={alt} className={className} loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : "auto"} decoding="async" />
);

/** Không có `href`: trang đang xem, hoặc trang chưa mở cho người đọc. */
export type Crumb = { label: string; href?: string };

export function Hero({ image, imageWidth, title, meta, text, crumbs, children }: { image: string | null; imageWidth?: number | null; title: string; meta?: ReactNode; text?: string; crumbs: Crumb[]; children?: ReactNode }) {
	return (
		<section className="tt-hero kt-hero" aria-labelledby="kt-title">
			<div className="tt-container">
				<div className="tt-hero__box">
					<Pic src={image ?? DEFAULT_COVER} width={1280} height={720} widths={[640, 960, 1280, 1920]} sizes="(min-width: 1280px) 1240px, 100vw" originalWidth={imageWidth} className="tt-hero__bg" priority />
					<div className="tt-hero__shade" />
					<div className="tt-hero__content">
						<h1 id="kt-title" className="tt-hero__title">{title}</h1>
						{meta}
						{text ? <p className="tt-hero__text">{text}</p> : null}
						{children}
						<nav className="tt-crumbs" aria-label="Đường dẫn">
							{crumbs.map((crumb, i) => (
								<Fragment key={crumb.label}>
									{crumb.href ? <Link href={crumb.href} prefetch={false}>{crumb.label}</Link> : <span aria-current={i === crumbs.length - 1 ? "page" : undefined}>{crumb.label}</span>}
									{i < crumbs.length - 1 ? <ChevronIcon /> : null}
								</Fragment>
							))}
						</nav>
					</div>
				</div>
			</div>
		</section>
	);
}

/** Nút viên thuốc của tri-tue.css, dùng cho liên kết trong trang và tệp lịch nên là thẻ <a> thường. */
export const Pill = ({ href, icon, children, tone = "solid" }: { href: string; icon: ReactNode; children: string; tone?: "solid" | "ghost" }) => (
	<a href={href} className={`tt-btn tt-btn--${tone}`}>
		<span className="tt-btn__text"><span>{children}</span></span>
		<span className="tt-btn__icon kt-btn-icon">{icon}</span>
	</a>
);
