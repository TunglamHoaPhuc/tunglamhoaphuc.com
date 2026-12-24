// Trang một kỳ (RV-33): đầu trang, ba chặng Trước, Trong, Sau, bài liên quan, kỳ trước và kỳ sau. Dựng ở máy chủ; chỉ trình phát và album
// có JavaScript. Chặng nào chưa có nội dung thì không vẽ. Cùng một trang cho bản đã xuất bản và bản xem thử.
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowDown, CalendarDays, CalendarPlus, MapPin } from "lucide-react";
import { RichHtmlBody } from "@/components/article/RichHtmlBody";
import { dateRange, secondsOf, transcriptParts, type EventDoc, type EventSession, type EventTalk } from "@/lib/event-series/document";
import { hasHtml } from "@/lib/event-series/html";
import { ROOT_PATH, type Holding, type LinkedItem } from "@/lib/event-series/read";
import { coverOf, ROOT_TITLE } from "@/lib/event-series/seo";
import { tagsOf } from "@/lib/event-series/tags";
import { Album, type AlbumPhoto } from "./Album";
import { DEFAULT_COVER, Hero, Pic, Pill } from "./parts";
import { TalkPlayer, type TalkView } from "./TalkPlayer";

/** Bản chép lời dài hơn số ký tự này thì lúc đầu thu gọn. */
const LONG_TRANSCRIPT = 1200;

const dmy = (day: string) => day.split("-").reverse().join("/");
const WEEKDAYS = ["Chủ nhật", "Thứ hai", "Thứ ba", "Thứ tư", "Thứ năm", "Thứ sáu", "Thứ bảy"];
const weekday = (day: string) => WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()];

const hasContent = (talk: EventTalk) => Boolean(talk.title.trim() || talk.audioUrl || talk.videoId || talk.transcript.trim() || talk.points.length || talk.quotes.length || talk.clips.length);

function talkView(talk: EventTalk, name: string, poster: string, posterWidth: number | null): TalkView {
	const transcript = transcriptParts(talk.transcript);
	return {
		name, poster, posterWidth, audioUrl: talk.audioUrl, videoId: talk.videoId, points: talk.points, clips: talk.clips, transcript,
		quotes: talk.quotes.map((quote) => ({ text: quote.text, mark: quote.time, seconds: secondsOf(quote.time) })),
		long: talk.transcript.length > LONG_TRANSCRIPT,
	};
}

function photosOf({ doc, media }: Holding): AlbumPhoto[] {
	return doc.gallery.flatMap((item, i) => {
		const file = media[item.mediaId];
		return file ? [{ src: file.src, width: file.width, height: file.height, title: item.title, caption: item.caption, alt: item.title || file.alt || `Ảnh ${i + 1} của ${doc.title}` }] : [];
	});
}

type Stage = { id: string; when: string; title: string; content: ReactNode };

type HoldingPageProps = {
	holding: Holding;
	/** YYYY-MM-DD theo giờ Việt Nam. */
	today: string;
	preview?: boolean;
	/** Bản xem thử: trang /khoa-tu và trang của dòng đã mở chưa. Chưa có kỳ nào xuất bản thì hai trang đó là 404, nên không gắn liên kết. */
	open?: { root: boolean; series: boolean };
};

export function HoldingPage({ holding, today, preview = false, open = { root: true, series: true } }: HoldingPageProps) {
	const { doc, series } = holding;
	const coverFile = coverOf(holding);
	const cover = coverFile?.src ?? null;
	const coverWidth = coverFile?.width ?? null;
	const talks = doc.talks.filter(hasContent);
	const photos = photosOf(holding);
	const intro = hasHtml(doc.introHtml);
	const news = hasHtml(doc.newsHtml);
	const talkAction = talks.some((talk) => talk.audioUrl) ? "Nghe pháp thoại" : talks.some((talk) => talk.videoId) ? "Xem pháp thoại" : null;
	const tags = tagsOf(doc.tags);

	const stages: Stage[] = [];
	if (intro || doc.sessions.length) stages.push({ id: "truoc", when: "Trước khóa tu", title: intro && doc.sessions.length ? "Lời mời và chương trình" : intro ? "Lời mời" : "Chương trình", content: <Before doc={doc} intro={intro} /> });
	if (talks.length) stages.push({ id: "trong", when: "Trong khóa tu", title: "Pháp thoại", content: <Talks talks={talks} title={doc.title} poster={cover ?? DEFAULT_COVER} posterWidth={coverWidth} /> });
	if (photos.length || news) stages.push({ id: "sau", when: "Sau khóa tu", title: photos.length && news ? "Hình ảnh và tin" : photos.length ? "Hình ảnh" : "Tin khóa tu", content: <After doc={doc} photos={photos} news={news} /> });

	return (
		<div className="tt-root kt-root">
			{preview ? <p className="tt-preview" role="status">Bản xem thử: nội dung nháp, chưa xuất bản. Chỉ mở được bằng link có hạn.</p> : null}
			<Hero
				image={cover}
				imageWidth={coverWidth}
				title={doc.title}
				text={doc.description}
				crumbs={[{ label: "Trang chủ", href: "/" }, { label: ROOT_TITLE, href: open.root ? ROOT_PATH : undefined }, { label: series.title, href: open.series ? series.path : undefined }, { label: doc.title }]}
				meta={
					<p className="kt-when">
						<span><CalendarDays aria-hidden="true" />{dateRange(doc)}</span>
						{doc.location ? <span><MapPin aria-hidden="true" />{doc.location}</span> : null}
					</p>
				}
			>
				<div className="kt-actions">
					{talkAction ? <Pill href="#trong" icon={<ArrowDown aria-hidden="true" />}>{talkAction}</Pill> : null}
					{!preview && doc.endDate >= today ? <Pill href={`${holding.path}/lich.ics`} icon={<CalendarPlus aria-hidden="true" />} tone={talkAction ? "ghost" : "solid"}>Thêm vào lịch</Pill> : null}
				</div>
			</Hero>

			{stages.length > 1 ? (
				<nav className="kt-stages tt-container" aria-label="Các phần của trang">
					<ul>{stages.map((stage) => <li key={stage.id}><a href={`#${stage.id}`}><small>{stage.when}</small><span>{stage.title}</span></a></li>)}</ul>
				</nav>
			) : null}

			{stages.map((stage, i) => (
				<section key={stage.id} id={stage.id} className={`tt-section kt-stage${i % 2 ? " tt-section--tint" : ""}`} aria-labelledby={`kt-${stage.id}`}>
					<div className="tt-container">
						<header className="kt-head">
							<span className="tt-eyebrow">{stage.when}</span>
							<h2 id={`kt-${stage.id}`} className="tt-h2">{stage.title}</h2>
						</header>
						{stage.content}
					</div>
				</section>
			))}

			{tags.length ? <Tags tags={tags} /> : null}
			{holding.linked.length ? <Linked items={holding.linked} /> : null}
			<Neighbours holding={holding} />
		</div>
	);
}

/** Mã xem thử sai, hết hạn hay đã đổi. Người mở link thường là người được gửi, không phải người soạn. */
export function PreviewUnavailable() {
	return (
		<div className="tt-root kt-root">
			<div className="tt-container kt-message">
				<div>
					<h1 className="kt-talk__title">Link xem thử không mở được</h1>
					<p>Link này đã hết hạn hoặc bị thiếu ký tự. Xin nhắn người gửi để nhận link mới.</p>
					<p><Link href="/" className="kt-inline" prefetch={false}>Về trang chủ</Link></p>
				</div>
			</div>
		</div>
	);
}

// ------------------------------------------------------------------ Trước

function byDay(sessions: EventSession[]): [string, EventSession[]][] {
	const days = new Map<string, EventSession[]>();
	for (const session of [...sessions].sort((a, b) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`))) days.set(session.date, [...(days.get(session.date) ?? []), session]);
	return [...days];
}

function Before({ doc, intro }: { doc: EventDoc; intro: boolean }) {
	return (
		<div className={`kt-before${intro && doc.sessions.length ? " is-split" : ""}`}>
			{intro ? <div className="kt-prose"><RichHtmlBody html={doc.introHtml} /></div> : null}
			{doc.sessions.length ? (
				<div className="kt-program">
					{byDay(doc.sessions).map(([day, sessions]) => (
						<div key={day}>
							<h3 className="kt-h3">{weekday(day)}, {dmy(day)}</h3>
							<ul>
								{sessions.map((session, i) => (
									<li key={i}>
										<span className="kt-clock">{session.end ? `${session.start} – ${session.end}` : session.start}</span>
										<span>{session.label || doc.title}</span>
									</li>
								))}
							</ul>
						</div>
					))}
				</div>
			) : null}
		</div>
	);
}

// ------------------------------------------------------------------ Trong

function Talks({ talks, title, poster, posterWidth }: { talks: EventTalk[]; title: string; poster: string; posterWidth: number | null }) {
	return (
		<div className="kt-talks">
			{talks.map((talk, i) => {
				const name = talk.title || (talks.length > 1 ? `Bài pháp thoại ${i + 1}` : title);
				const meta = [talk.speaker, talk.duration && `Thời lượng ${talk.duration}`].filter(Boolean).join(" · ");
				return (
					<article key={talk.key} className="kt-talk" aria-labelledby={`kt-talk-${talk.key}`}>
						<header>
							<h3 id={`kt-talk-${talk.key}`} className="kt-talk__title">{name}</h3>
							{meta ? <p className="tt-meta">{meta}</p> : null}
						</header>
						<TalkPlayer talk={talkView(talk, name, poster, posterWidth)} />
					</article>
				);
			})}
		</div>
	);
}

// ------------------------------------------------------------------ Sau

function After({ doc, photos, news }: { doc: EventDoc; photos: AlbumPhoto[]; news: boolean }) {
	return (
		<div className="kt-after">
			{photos.length ? <Album photos={photos} /> : null}
			{news ? (
				<article className="kt-prose">
					{doc.newsTitle ? <h3 className="kt-talk__title">{doc.newsTitle}</h3> : null}
					<RichHtmlBody html={doc.newsHtml} />
				</article>
			) : null}
		</div>
	);
}

// ------------------------------------------------------------------ tag, bài liên quan, kỳ trước và kỳ sau

/** Chưa có trang theo tag nên chỉ là chữ, không phải liên kết và không vẽ thành nút. */
function Tags({ tags }: { tags: string[] }) {
	return (
		<section className="kt-tags tt-container" aria-labelledby="kt-chu-de">
			<h2 id="kt-chu-de" className="kt-h3">Chủ đề</h2>
			<ul>{tags.map((tag) => <li key={tag}>{tag}</li>)}</ul>
		</section>
	);
}

function Linked({ items }: { items: LinkedItem[] }) {
	return (
		<section className="tt-section kt-stage" aria-labelledby="kt-lien-quan">
			<div className="tt-container">
				<header className="kt-head"><h2 id="kt-lien-quan" className="tt-h2">Bài liên quan</h2></header>
				<ul className="kt-linked">
					{items.map((item) => (
						<li key={`${item.type}:${item.id}`}>
							<Link href={item.href} className="tt-sub-row" prefetch={false}>
								<span className="tt-sub-row-media"><Pic src={item.image?.src ?? DEFAULT_COVER} width={360} height={360} widths={[160, 360]} sizes="88px" className="tt-sub-img" /></span>
								<span className="tt-sub-row-body">
									<strong className="tt-sub-name">{item.title}</strong>
									<span className="tt-sub-info">{item.type === "event" ? "Lịch tu học" : "Bài viết"}{item.date ? ` · ${dmy(item.date)}` : ""}</span>
								</span>
							</Link>
						</li>
					))}
				</ul>
			</div>
		</section>
	);
}

function Neighbours({ holding: { previous, next, series } }: { holding: Holding }) {
	if (!previous && !next) return null;
	return (
		<section className="tt-section" aria-labelledby="kt-ky-khac">
			<div className="tt-container">
				<nav className="tt-sub-nav kt-nav" aria-labelledby="kt-ky-khac">
					<h2 id="kt-ky-khac">{series.title} các năm</h2>
					<p className="tt-sub-nav-sub"><Link href={series.path} className="kt-inline" prefetch={false}>Xem tất cả các năm</Link></p>
					<div className="tt-sub-nav-steps">
						{previous ? <Link href={previous.path} className="tt-sub-step is-prev" rel="prev" prefetch={false}><small>Kỳ trước · {previous.dates}</small><strong>{previous.title}</strong></Link> : <span />}
						{next ? <Link href={next.path} className="tt-sub-step is-next" rel="next" prefetch={false}><small>Kỳ sau · {next.dates}</small><strong>{next.title}</strong></Link> : null}
					</div>
				</nav>
			</div>
		</section>
	);
}
