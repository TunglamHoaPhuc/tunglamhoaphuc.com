// /khoa-tu (các dòng sự kiện) và /khoa-tu/<dòng> (các kỳ theo năm, mới nhất trước). Dựng ở máy chủ, không có JavaScript.
import Link from "next/link";
import { ROOT_PATH, type HoldingSummary, type SeriesHoldings } from "@/lib/event-series/read";
import { ROOT_LEAD, ROOT_TITLE } from "@/lib/event-series/seo";
import { DEFAULT_COVER, Hero, Pic } from "./parts";

const LATEST = 4;

export function RootPage({ all }: { all: SeriesHoldings[] }) {
	return (
		<div className="tt-root kt-root">
			<Hero image={null} title={ROOT_TITLE} text={ROOT_LEAD} crumbs={[{ label: "Trang chủ", href: "/" }, { label: ROOT_TITLE }]} />
			<div className="tt-container tt-section">
				<ul className="kt-serieses">
					{all.map((series) => (
						<li key={series.slug} className="kt-series">
							<Link href={series.path} className="kt-series__media" tabIndex={-1} aria-hidden="true" prefetch={false}>
								<Pic src={series.cover ?? series.holdings[0].cover ?? DEFAULT_COVER} width={960} height={600} widths={[360, 640, 960]} sizes="(min-width: 900px) 520px, 100vw" />
							</Link>
							<div className="kt-series__body">
								<h2 className="kt-talk__title"><Link href={series.path} prefetch={false}>{series.title}</Link></h2>
								{series.description ? <p>{series.description}</p> : null}
								<ul className="kt-years">
									{series.holdings.slice(0, LATEST).map((holding) => (
										<li key={holding.slug}><Link href={holding.path} prefetch={false}><span>{holding.title}</span><small>{holding.dates}</small></Link></li>
									))}
								</ul>
								{series.holdings.length > LATEST ? <Link href={series.path} className="kt-inline" prefetch={false}>Xem đủ {series.holdings.length} kỳ</Link> : null}
							</div>
						</li>
					))}
				</ul>
			</div>
		</div>
	);
}

/** Các kỳ gom theo năm bắt đầu; danh sách vào đã xếp mới nhất trước. */
function byYear(holdings: HoldingSummary[]): [string, HoldingSummary[]][] {
	const years = new Map<string, HoldingSummary[]>();
	for (const holding of holdings) years.set(holding.startDate.slice(0, 4), [...(years.get(holding.startDate.slice(0, 4)) ?? []), holding]);
	// Khóa dạng số của Map giữ thứ tự thêm vào, nên năm mới vẫn đứng trước.
	return [...years];
}

const inside = (h: HoldingSummary) => [h.talks && `${h.talks} bài pháp thoại`, h.photos && `${h.photos} ảnh`, h.hasNews && "Tin sau khóa tu"].filter(Boolean).join(" · ");

export function SeriesPage({ series }: { series: SeriesHoldings }) {
	return (
		<div className="tt-root kt-root">
			<Hero image={series.cover ?? series.holdings[0].cover} title={series.title} text={series.description} crumbs={[{ label: "Trang chủ", href: "/" }, { label: ROOT_TITLE, href: ROOT_PATH }, { label: series.title }]} />
			<div className="tt-container tt-section kt-timeline">
				{byYear(series.holdings).map(([year, holdings]) => (
					<section key={year} aria-labelledby={`nam-${year}`}>
						<h2 id={`nam-${year}`} className="kt-year">{year}</h2>
						<ol>
							{holdings.map((holding) => (
								<li key={holding.slug} className="kt-holding">
									<div className="kt-holding__media">
										<Pic src={holding.cover ?? DEFAULT_COVER} width={640} height={400} widths={[360, 640]} sizes="(min-width: 768px) 320px, 100vw" />
									</div>
									<div className="kt-holding__body">
										<p className="tt-meta">{[holding.dates, holding.location].filter(Boolean).join(" · ")}</p>
										<h3 className="kt-talk__title"><Link href={holding.path} prefetch={false}>{holding.title}</Link></h3>
										{holding.description ? <p className="tt-excerpt">{holding.description}</p> : null}
										{inside(holding) ? <p className="kt-inside">{inside(holding)}</p> : null}
									</div>
								</li>
							))}
						</ol>
					</section>
				))}
			</div>
		</div>
	);
}
