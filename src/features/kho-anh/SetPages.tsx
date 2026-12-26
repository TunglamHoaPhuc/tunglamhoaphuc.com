// /kho-anh (các bộ ảnh) và khung của /kho-anh/<bộ>. Dựng ở máy chủ; phần đổi kiểu xem và nhảy năm nằm ở SetView.
import Link from "next/link";
import { DEFAULT_COVER, Hero, Pic } from "@/features/khoa-tu/parts";
import { formatNumber } from "@/lib/format";
import { byYear, KHO_ANH_PATH, KHO_ANH_TEXT, KHO_ANH_TITLE, yearsOfSets, type KhoAnhBo } from "@/lib/kho-anh";
import { DongThoiGian, type CauHinhKhoAnh } from "./DongThoiGian";
import { SetView } from "./SetView";

const COVER_SIZES = "(min-width: 900px) 520px, 100vw";

/** "157 bài, 6.870 ảnh, từ năm 2018 đến năm 2026." Chỉ gồm số đếm từ dữ liệu. */
export function setText(set: KhoAnhBo): string {
	const years = byYear(set.moc);
	const [first, last] = [years[0].year, years[years.length - 1].year];
	return `${formatNumber(set.moc.length)} bài, ${formatNumber(set.count)} ảnh, ${first === last ? `năm ${first}` : `từ năm ${first} đến năm ${last}`}.`;
}

/** Triển lãm đã có trang riêng: chỉ dẫn sang, không chép nội dung. */
const VAN_HOA = {
	href: "/van-hoa-viet-nam",
	title: "Văn Hóa Soi Đường, Đạo Sáng Non Sông",
	text: "Triển lãm số về hành trình Phật giáo đồng hành cùng văn hóa Việt Nam, qua 52 khung hình hiện vật.",
	cover: "/anh-goc/media-tunglamhoaphuc/tunglamhoaphuc2/11-van-hoa-viet-nam/van-hoa-soi-duong-minh-hoa.webp",
};

export function SetListPage({ sets, config }: { sets: KhoAnhBo[]; config?: CauHinhKhoAnh }) {
	return (
		<div className="tt-root kt-root">
			<DongThoiGian years={yearsOfSets(sets)} title={config?.title?.trim() || KHO_ANH_TITLE} text={config?.text?.trim() || KHO_ANH_TEXT} image={config?.image} imagePosition={config?.imagePosition} config={config?.years} />
			<div className="tt-container tt-section">
				<ul className="kt-serieses">
					{sets.map((set) => (
						<li key={set.slug} className="kt-series">
							<Link href={set.path} className="kt-series__media" tabIndex={-1} aria-hidden="true" prefetch={false}>
								<Pic src={set.cover ?? DEFAULT_COVER} width={960} height={600} widths={[360, 640, 960]} sizes={COVER_SIZES} />
							</Link>
							<div className="kt-series__body">
								<h2 className="kt-talk__title"><Link href={set.path} prefetch={false}>{set.title}</Link></h2>
								<p>{setText(set)}</p>
								<ul className="ka-years" aria-label={`${set.title}: xem theo năm`}>
									{byYear(set.moc).map(({ year }) => (
										<li key={year}><a className="ka-chip" href={`${set.path}#nam-${year}`}>{year}</a></li>
									))}
								</ul>
							</div>
						</li>
					))}
					<li className="kt-series">
						<Link href={VAN_HOA.href} className="kt-series__media" tabIndex={-1} aria-hidden="true" prefetch={false}>
							<Pic src={VAN_HOA.cover} width={960} height={600} widths={[360, 640, 960]} sizes={COVER_SIZES} />
						</Link>
						<div className="kt-series__body">
							<h2 className="kt-talk__title"><Link href={VAN_HOA.href} prefetch={false}>{VAN_HOA.title}</Link></h2>
							<p>{VAN_HOA.text}</p>
							<Link href={VAN_HOA.href} className="kt-inline" prefetch={false}>Vào triển lãm</Link>
						</div>
					</li>
				</ul>
			</div>
		</div>
	);
}

export function SetPage({ set }: { set: KhoAnhBo }) {
	return (
		<div className="tt-root kt-root ka-root">
			<Hero
				image={set.cover}
				title={set.title}
				text={`${setText(set)} Năm ghi theo ngày đăng bài.`}
				crumbs={[{ label: "Trang chủ", href: "/" }, { label: KHO_ANH_TITLE, href: KHO_ANH_PATH }, { label: set.title }]}
			/>
			<SetView years={byYear(set.moc)} />
		</div>
	);
}
