// RV-33: tiêu đề, mô tả, ảnh chia sẻ và dữ liệu có cấu trúc của các trang /khoa-tu. Chỉ dựng từ bản đã xuất bản.
import type { Metadata } from "next";
import { secondsOf, type EventDoc, type EventTalk } from "@/lib/event-series/document";
import { ROOT_PATH, type Holding, type HoldingMedia, type SeriesHoldings } from "@/lib/event-series/read";
import { tagsOf } from "@/lib/event-series/tags";
import { absoluteUrl } from "@/lib/site-url";
import { breadcrumbJsonLd, TEMPLE } from "@/lib/v3-jsonld";
import { DEFAULT_OG_IMAGE, pageMetadata, postMetadata } from "@/lib/v3-seo";

export const ROOT_TITLE = "Khóa tu và pháp thoại";
export const ROOT_LEAD = "Các khóa tu và đại lễ hằng năm tại Tùng Lâm Hòa Phúc: chương trình, pháp thoại, hình ảnh và tin của từng năm.";

/** Ảnh đại diện của kỳ: ảnh bìa, không có thì ảnh đầu tiên của album còn trong thư viện. */
export function coverOf({ doc, media }: Pick<Holding, "doc" | "media">): HoldingMedia | null {
	return media[doc.coverMediaId ?? ""] ?? doc.gallery.map((item) => media[item.mediaId]).find(Boolean) ?? null;
}

export const rootMetadata = (): Metadata => pageMetadata({ title: ROOT_TITLE, description: ROOT_LEAD, path: ROOT_PATH });

export function seriesMetadata(series: SeriesHoldings): Metadata {
	const image = series.cover ?? series.holdings[0]?.cover ?? "";
	return postMetadata({ title: series.title, subtitle: `${series.title} qua các năm tại Tùng Lâm Hòa Phúc.`, summary: series.description, seoTitle: "", seoDescription: "", ogImage: null, banner: { src: image, position: "" }, thumbnail: null }, series.path);
}

export function holdingMetadata(holding: Holding, dates: string): Metadata {
	const { doc } = holding;
	return postMetadata(
		{
			title: doc.title, subtitle: [doc.title, dates, doc.location].filter(Boolean).join(", "), summary: doc.description, seoTitle: doc.seoTitle, seoDescription: doc.seoDescription,
			ogImage: null, banner: { src: coverOf(holding)?.src ?? "", position: "" }, thumbnail: null,
		},
		holding.path,
	);
}

const at = (date: string, clock: string) => `${date}T${clock}:00+07:00`;

/** Lúc bắt đầu và kết thúc: theo các buổi khi có, không thì chỉ có ngày. Kết thúc là giờ muộn nhất của ngày cuối; một buổi ngày đó chưa ghi giờ kết thúc thì chỉ nói ngày. */
function span(doc: EventDoc): { startDate: string; endDate: string } {
	const sessions = [...doc.sessions].sort((a, b) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`));
	if (!sessions.length) return { startDate: doc.startDate, endDate: doc.endDate };
	const lastDay = sessions[sessions.length - 1].date;
	const ends = sessions.filter((session) => session.date === lastDay).map((session) => session.end).sort();
	return { startDate: at(sessions[0].date, sessions[0].start), endDate: ends[0] ? at(lastDay, ends[ends.length - 1]) : lastDay };
}

/** "1:02:03" → "PT1H2M3S". */
export function isoDuration(length: string): string | undefined {
	const total = secondsOf(length);
	if (!total) return undefined;
	const [h, m, s] = [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60];
	return `PT${h ? `${h}H` : ""}${m ? `${m}M` : ""}${s ? `${s}S` : ""}`;
}

export function holdingJsonLd(holding: Holding): object[] {
	const { doc } = holding;
	const cover = coverOf(holding);
	const tags = tagsOf(doc.tags);
	const event = {
		"@context": "https://schema.org",
		"@type": "Event",
		name: doc.title,
		description: doc.description || undefined,
		...span(doc),
		eventStatus: "https://schema.org/EventScheduled",
		eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
		location: { "@type": "Place", name: doc.location || TEMPLE.name, address: TEMPLE.address },
		organizer: { "@type": "Organization", name: TEMPLE.name, url: absoluteUrl("/") },
		isAccessibleForFree: true,
		url: absoluteUrl(holding.path),
		...(cover ? { image: [absoluteUrl(cover.src)] } : {}),
		...(tags.length ? { keywords: tags } : {}),
	};
	/** Phần chung của bản tiếng và bản video của một bài. */
	const recording = (talk: EventTalk) => ({
		name: talk.title || doc.title,
		duration: isoDuration(talk.duration),
		inLanguage: "vi",
		uploadDate: holding.publishedAt ?? undefined,
		...(talk.speaker ? { author: { "@type": "Person", name: talk.speaker } } : {}),
		publisher: { "@type": "Organization", name: TEMPLE.name },
		isPartOf: absoluteUrl(holding.path),
	});
	const talks = doc.talks.filter((talk) => talk.audioUrl).map((talk) => ({
		"@context": "https://schema.org",
		"@type": "AudioObject",
		...recording(talk),
		contentUrl: absoluteUrl(talk.audioUrl),
	}));
	// Google bắt buộc tên, ảnh và ngày đăng: chưa có ngày xuất bản thì không ghi. Ảnh là ảnh bìa của kỳ (trang không dùng ảnh từ host ngoài), chưa có thì ảnh chia sẻ chung.
	const videos = doc.talks.filter((talk) => talk.videoId && holding.publishedAt).map((talk) => ({
		"@context": "https://schema.org",
		"@type": "VideoObject",
		...recording(talk),
		description: talk.points.join(" ") || doc.description || `Pháp thoại trong ${doc.title}.`,
		thumbnailUrl: [cover ? absoluteUrl(cover.src) : DEFAULT_OG_IMAGE],
		embedUrl: `https://www.youtube-nocookie.com/embed/${talk.videoId}`,
	}));
	return [event, ...talks, ...videos, breadcrumbJsonLd([{ name: ROOT_TITLE, path: ROOT_PATH }, { name: holding.series.title, path: holding.series.path }, { name: doc.title, path: holding.path }])];
}

export const seriesJsonLd = (series: SeriesHoldings): object => breadcrumbJsonLd([{ name: ROOT_TITLE, path: ROOT_PATH }, { name: series.title, path: series.path }]);
