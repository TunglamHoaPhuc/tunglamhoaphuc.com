// Trang /tri-tue-phat-phap dựng theo các khối của theme Bexon (CSS giới hạn trong .tt-root, tri-tue.css, nạp ở page.tsx). Toàn bộ là máy chủ:
// không có JavaScript phía trình duyệt, nút "Nghe" là liên kết tới trang bài (nơi có trình phát).
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowIcon, ChevronIcon, KIND_ICON, LayersIcon, PlayIcon, SearchIcon } from "./icons";
import { itemImage, SLOTS, type Slot, type TtImage, type TtItem, type TtPage, type TtSection } from "./model";
import type { Kind } from "@/lib/tlhp-site/triTueSettings";
import { fill, type T } from "@/lib/ngon-ngu/chu";
import { hrefIn, LANG_INFO } from "@/lib/ngon-ngu/dia-chi";
import type { Lang } from "@/lib/ngon-ngu/giao-dien";

const kindLabel = (t: T, kind: Kind) => ({ book: t("Sách"), article: t("Bài viết"), audio: t("Pháp âm"), video: t("Video") })[kind];

type KindSection = Extract<TtSection, { id: Kind }>;

const Img = ({ image, priority = false, className, sizes }: { image: TtImage | null; priority?: boolean; className?: string; sizes?: string }) =>
	image ? (
		// eslint-disable-next-line @next/next/no-img-element -- srcset và kích thước do fitImage/imageSrcSet tính sẵn
		<img
			className={className}
			src={image.src}
			srcSet={image.srcSet}
			sizes={sizes ?? image.sizes}
			width={image.width}
			height={image.height}
			alt=""
			loading={priority ? "eager" : "lazy"}
			fetchPriority={priority ? "high" : "auto"}
			decoding="async"
			style={{ objectPosition: image.position }}
		/>
	) : null;

const Thumb = ({ item, slot, priority, sizes }: { item: TtItem; slot: Slot; priority?: boolean; sizes?: string }) => <Img image={itemImage(item, slot)} priority={priority} sizes={sizes} />;

/** Liên kết nội bộ qua Link, địa chỉ https:// mở như liên kết thường. */
function Anchor({ href, className, children, ariaLabel }: { href: string; className?: string; children: ReactNode; ariaLabel?: string }) {
	if (href.startsWith("/")) return <Link href={href} className={className} aria-label={ariaLabel}>{children}</Link>;
	return <a href={href} className={className} aria-label={ariaLabel} rel="noopener noreferrer">{children}</a>;
}

/** Nút của Bexon: viên thuốc, chữ trượt lên khi rê chuột, vòng tròn mũi tên. */
const Pill = ({ href, children, tone = "solid", ariaLabel }: { href: string; children: ReactNode; tone?: "solid" | "dark" | "ghost"; ariaLabel?: string }) => (
	<Anchor href={href} className={`tt-btn tt-btn--${tone}`} ariaLabel={ariaLabel}>
		<span className="tt-btn__text"><span data-label={String(children)}>{children}</span></span>
		<span className="tt-btn__icon"><ArrowIcon /></span>
	</Anchor>
);

const TextLink = ({ href, children }: { href: string; children: ReactNode }) => (
	<Anchor href={href} className="tt-more">
		<span>{children}</span>
		<span className="tt-more__icon"><ArrowIcon /></span>
	</Anchor>
);

const SeriesBadge = ({ count, t }: { count: number; t: T }) => (
	<span className="tt-badge"><LayersIcon />{t("Bộ {n} phần", { n: count })}</span>
);

function Meta({ item, t }: { item: TtItem; t: T }) {
	const parts = [item.date, item.duration && t("Thời lượng {time}", { time: item.duration }), item.author].filter(Boolean);
	if (!parts.length) return null;
	return <p className="tt-meta">{parts.join(" · ")}</p>;
}

/** Tiêu đề của mục: liên kết duy nhất của thẻ, kéo giãn phủ cả thẻ (::after). */
const Title = ({ item, level = 3 }: { item: TtItem; level?: 3 | 4 }) => {
	const Tag = `h${level}` as "h3" | "h4";
	return (
		<Tag className="tt-title" lang={item.lang}>
			<Anchor href={item.href}>{item.title}</Anchor>
		</Tag>
	);
};

function SectionHead({ id, eyebrow, title, lead, more }: { id: string; eyebrow: string; title: string; lead?: string; more?: { href: string; label: string } }) {
	return (
		<header className="tt-head">
			<div className="tt-head__text">
				<span className="tt-eyebrow">{eyebrow}</span>
				<h2 id={id} className="tt-h2">{title}</h2>
				{lead ? <p className="tt-lead">{lead}</p> : null}
			</div>
			{more?.label ? <TextLink href={more.href}>{more.label}</TextLink> : null}
		</header>
	);
}

// ------------------------------------------------------------------ đầu trang và thanh bốn loại

function Hero({ header, t, home }: { header: TtPage["header"]; t: T; home: string }) {
	return (
		<section className="tt-hero" aria-labelledby="tt-title">
			<div className="tt-container">
				<div className="tt-hero__box">
					<Img image={header.image} priority className="tt-hero__bg" />
					<div className="tt-hero__shade" />
					<div className="tt-hero__content">
						<h1 id="tt-title" className="tt-hero__title">{header.title}</h1>
						{header.text ? <p className="tt-hero__text">{header.text}</p> : null}
						<nav className="tt-crumbs" aria-label={t("Đường dẫn")}>
							<Link href={home}>{t("Trang chủ")}</Link>
							<ChevronIcon />
							<span aria-current="page">{header.title}</span>
						</nav>
					</div>
				</div>
			</div>
		</section>
	);
}

function KindBar({ kinds, t, locale }: { kinds: TtPage["kinds"]; t: T; locale: string }) {
	return (
		<nav className="tt-kinds tt-container" aria-label={t("Bốn loại pháp bảo")}>
			<ul>
				{kinds.map((entry) => {
					const Icon = KIND_ICON[entry.kind];
					return (
						<li key={entry.kind}>
							<Anchor href={entry.href} className="tt-kind">
								<span className="tt-kind__icon"><Icon /></span>
								<span className="tt-kind__label">{entry.label}</span>
								<span className="tt-kind__count"><b>{entry.count.toLocaleString(locale)}</b>{` ${t("bài")}`}</span>
							</Anchor>
						</li>
					);
				})}
			</ul>
		</nav>
	);
}

// ------------------------------------------------------------------ các khối

/** Thẻ đứng (ảnh trên, chữ dưới) dùng cho mục lớn của Nổi bật và Bài viết. */
function BigCard({ item, slot = "large", priority, t }: { item: TtItem; slot?: Slot; priority?: boolean; t: T }) {
	const KindIcon = KIND_ICON[item.kind];
	return (
		<article className="tt-card tt-card--big">
			<div className="tt-card__thumb" style={{ aspectRatio: `${SLOTS[slot].w} / ${SLOTS[slot].h}` }}>
				<Thumb item={item} slot={slot} priority={priority} />
				<span className="tt-chip"><KindIcon />{item.isSeries ? t("Bộ {n} phần", { n: item.partCount }) : kindLabel(t, item.kind)}</span>
			</div>
			<div className="tt-card__body">
				<Meta item={item} t={t} />
				<Title item={item} />
				{item.excerpt ? <p className="tt-excerpt" lang={item.lang}>{item.excerpt}</p> : null}
			</div>
		</article>
	);
}

/** Thẻ ngang nhỏ: ảnh trái, chữ phải. */
function RowCard({ item, slot = "small", t }: { item: TtItem; slot?: Slot; t: T }) {
	return (
		<article className="tt-card tt-card--row">
			<div className="tt-card__thumb" style={{ aspectRatio: `${SLOTS[slot].w} / ${SLOTS[slot].h}` }}>
				<Thumb item={item} slot={slot} />
			</div>
			<div className="tt-card__body">
				{item.isSeries ? <SeriesBadge count={item.partCount} t={t} /> : null}
				<Title item={item} level={4} />
				<Meta item={item} t={t} />
			</div>
		</article>
	);
}

function Featured({ items, t }: { items: TtItem[]; t: T }) {
	const [first, ...rest] = items;
	return (
		<section className="tt-section" aria-labelledby="tt-featured">
			<div className="tt-container">
				<SectionHead id="tt-featured" eyebrow={t("Nổi bật")} title={t("Đáng đọc, đáng nghe hôm nay")} />
				<div className="tt-featured">
					<BigCard item={first} priority={false} t={t} />
					<div className="tt-featured__side">
						{rest.map((item) => (
							<RowCard key={item.key} item={item} t={t} />
						))}
					</div>
				</div>
			</div>
		</section>
	);
}

// Kệ sách tự thích ứng: 1 cuốn = thẻ ngang rộng, 2 cuốn = hai thẻ ngang chia đôi, từ 3 cuốn = lưới bìa dọc (xem .tt-shelf--* trong tri-tue.css).
// Bìa gốc chỉ có bậc 240/360px nên khung bìa không bao giờ rộng hơn 240px (max-width) và sizes khai đúng bề ngang hiển thị.
const SHELF_SIZES_ROW = "(min-width: 768px) 140px, 112px";
const SHELF_SIZES_GRID = "(min-width: 1200px) 240px, (min-width: 992px) 22vw, (min-width: 576px) 30vw, 44vw";

function Shelf({ section, t }: { section: KindSection; t: T }) {
	const count = section.items.length;
	const mode = count <= 1 ? "1" : count === 2 ? "2" : "grid";
	const sizes = mode === "grid" ? SHELF_SIZES_GRID : SHELF_SIZES_ROW;
	return (
		<section className="tt-section tt-section--tint" id={section.anchor} aria-labelledby={`tt-h-${section.id}`}>
			<div className="tt-container">
				<SectionHead id={`tt-h-${section.id}`} eyebrow={t("Kệ sách")} title={section.block.title} lead={section.block.lead} more={{ href: section.moreHref, label: section.block.moreLabel }} />
				<ul className={`tt-shelf tt-shelf--${mode}`}>
					{section.items.map((item) => (
						<li key={item.key} className="tt-book">
							<div className="tt-book__cover" style={{ aspectRatio: `${SLOTS.cover.w} / ${SLOTS.cover.h}` }}>
								<Thumb item={item} slot="cover" sizes={sizes} />
								{item.isSeries ? <SeriesBadge count={item.partCount} t={t} /> : null}
							</div>
							<div className="tt-book__text">
								<h3 className="tt-title tt-title--book" lang={item.lang}><Anchor href={item.href}>{item.title}</Anchor></h3>
								{item.author ? <p className="tt-meta">{item.author}</p> : null}
								<span className="tt-book__read">{`${t("Đọc")} `}<ArrowIcon /></span>
							</div>
						</li>
					))}
				</ul>
			</div>
		</section>
	);
}

function Articles({ section, t }: { section: KindSection; t: T }) {
	const [first, ...rest] = section.items;
	const side = rest.slice(0, 4);
	const extra = rest.slice(4);
	return (
		<section className="tt-section" id={section.anchor} aria-labelledby={`tt-h-${section.id}`}>
			<div className="tt-container">
				<SectionHead id={`tt-h-${section.id}`} eyebrow={t("Bài viết")} title={section.block.title} lead={section.block.lead} more={{ href: section.moreHref, label: section.block.moreLabel }} />
				<div className="tt-articles">
					<BigCard item={first} t={t} />
					<div className="tt-articles__side">
						{side.map((item) => (
							<RowCard key={item.key} item={item} t={t} />
						))}
					</div>
				</div>
				{extra.length ? (
					<div className="tt-grid">
						{extra.map((item) => (
							<RowCard key={item.key} item={item} t={t} />
						))}
					</div>
				) : null}
			</div>
		</section>
	);
}

function Audios({ section, t }: { section: KindSection; t: T }) {
	return (
		<section className="tt-section tt-section--tint" id={section.anchor} aria-labelledby={`tt-h-${section.id}`}>
			<div className="tt-container">
				<SectionHead id={`tt-h-${section.id}`} eyebrow={t("Pháp âm")} title={section.block.title} lead={section.block.lead} more={{ href: section.moreHref, label: section.block.moreLabel }} />
				<ul className="tt-audios">
					{section.items.map((item) => (
						<li key={item.key} className="tt-audio">
							<div className="tt-audio__thumb">
								<Thumb item={item} slot="thumb" />
							</div>
							<div className="tt-audio__body">
								{item.isSeries ? <SeriesBadge count={item.partCount} t={t} /> : null}
								<h3 className="tt-title tt-title--audio" lang={item.lang}><Anchor href={item.href}>{item.title}</Anchor></h3>
								<Meta item={item} t={t} />
							</div>
							{item.duration ? <span className="tt-audio__time">{item.duration}</span> : null}
							<Anchor href={item.href} className="tt-listen" ariaLabel={`${item.isSeries ? t("Nghe bộ") : t("Nghe")}: ${item.title}`}>
								<PlayIcon />
								<span>{item.isSeries ? t("Nghe bộ") : t("Nghe")}</span>
							</Anchor>
						</li>
					))}
				</ul>
			</div>
		</section>
	);
}

function VideoCard({ item, big, t }: { item: TtItem; big?: boolean; t: T }) {
	const slot: Slot = big ? "wide" : "small";
	return (
		<article className={`tt-card tt-video${big ? " tt-video--big" : ""}`}>
			<div className="tt-card__thumb tt-video__frame" style={{ aspectRatio: "16 / 9" }}>
				<Thumb item={item} slot={slot} />
				<span className="tt-play" aria-hidden="true"><PlayIcon /></span>
				{item.isSeries ? <SeriesBadge count={item.partCount} t={t} /> : null}
			</div>
			<div className="tt-card__body">
				<Title item={item} level={big ? 3 : 4} />
				<Meta item={item} t={t} />
				{big && item.excerpt ? <p className="tt-excerpt" lang={item.lang}>{item.excerpt}</p> : null}
			</div>
		</article>
	);
}

function Videos({ section, t }: { section: KindSection; t: T }) {
	const [first, ...rest] = section.items;
	const side = rest.slice(0, 3);
	const extra = rest.slice(3);
	return (
		<section className="tt-section" id={section.anchor} aria-labelledby={`tt-h-${section.id}`}>
			<div className="tt-container">
				<SectionHead id={`tt-h-${section.id}`} eyebrow={t("Video")} title={section.block.title} lead={section.block.lead} more={{ href: section.moreHref, label: section.block.moreLabel }} />
				<div className="tt-videos">
					<VideoCard item={first} big t={t} />
					<div className="tt-videos__side">
						{side.map((item) => (
							<VideoCard key={item.key} item={item} t={t} />
						))}
					</div>
				</div>
				{extra.length ? (
					<div className="tt-grid tt-grid--video">
						{extra.map((item) => (
							<VideoCard key={item.key} item={item} t={t} />
						))}
					</div>
				) : null}
			</div>
		</section>
	);
}

function Reading({ cards, t }: { cards: Extract<TtSection, { id: "reading" }>["cards"]; t: T }) {
	return (
		<section className="tt-section tt-section--tint" aria-labelledby="tt-reading">
			<div className="tt-container">
				<SectionHead id="tt-reading" eyebrow={t("Phòng đọc")} title={t("Đọc và học trực tiếp trên trang")} />
				<div className="tt-reading">
					{cards.map((card) => (
						<article key={card.id} className="tt-reading__card">
							{card.image ? <Img image={card.image} className="tt-reading__bg" /> : <span className="tt-reading__mark" aria-hidden="true">{card.id === "hoc-tieng-tang" ? "ཨ" : "卍"}</span>}
							<div className="tt-reading__body">
								<h3 className="tt-title tt-title--reading" lang={card.lang}>{card.title}</h3>
								<p className="tt-excerpt" lang={card.lang}>{card.text}</p>
								{card.ctaLabel && card.ctaHref ? <Pill href={card.ctaHref} tone="dark">{card.ctaLabel}</Pill> : null}
							</div>
						</article>
					))}
				</div>
			</div>
		</section>
	);
}

function Invite({ invite, t, search }: { invite: Extract<TtSection, { id: "invite" }>["invite"]; t: T; search: string }) {
	return (
		<section className="tt-section tt-section--cta" aria-labelledby="tt-invite">
			<div className="tt-container">
				<div className="tt-cta">
					<h2 id="tt-invite" className="tt-cta__title">{invite.title}</h2>
					{invite.text ? <p className="tt-cta__text">{invite.text}</p> : null}
					<form className="tt-search" action={search} method="get" role="search">
						<label className="tt-search__label" htmlFor="tt-q">{t("Tìm trong kho Trí Tuệ Phật Pháp")}</label>
						<SearchIcon />
						<input id="tt-q" name="q" type="search" placeholder={t("Tên bài, tên bộ…")} autoComplete="off" maxLength={120} />
						<button type="submit">{t("Tìm")}</button>
					</form>
					{invite.ctaLabel && invite.ctaHref ? (
						<div className="tt-cta__more">
							<Pill href={invite.ctaHref} tone="solid">{invite.ctaLabel}</Pill>
						</div>
					) : null}
				</div>
			</div>
		</section>
	);
}

// ------------------------------------------------------------------ cả trang

function Section({ section, t, search }: { section: TtSection; t: T; search: string }) {
	switch (section.id) {
		case "featured":
			return <Featured items={section.items} t={t} />;
		case "book":
			return <Shelf section={section} t={t} />;
		case "article":
			return <Articles section={section} t={t} />;
		case "audio":
			return <Audios section={section} t={t} />;
		case "video":
			return <Videos section={section} t={t} />;
		case "reading":
			return <Reading cards={section.cards} t={t} />;
		case "invite":
			return <Invite invite={section.invite} t={t} search={search} />;
	}
}

/** `t` và `lang` chỉ có ở bản dịch (app/[lang]); trang tiếng Việt giữ đúng chữ viết ở đây. */
export function TriTuePage({ page, preview = false, t = fill, lang = null }: { page: TtPage; preview?: boolean; t?: T; lang?: Lang | null }) {
	return (
		<div className="tt-root">
			{preview ? <p className="tt-preview" role="status">Đang xem thử bản nháp: chỉ người có mã xem thử thấy trang này.</p> : null}
			<Hero header={page.header} t={t} home={hrefIn(lang, "/")} />
			<KindBar kinds={page.kinds} t={t} locale={lang ? LANG_INFO[lang].code : "vi-VN"} />
			{page.sections.map((section) => (
				<Section key={section.id} section={section} t={t} search={hrefIn(lang, "/tim-kiem")} />
			))}
		</div>
	);
}

