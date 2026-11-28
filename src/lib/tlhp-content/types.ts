// Domain types of the content layer. Pages and components see only these, never the raw
// JSON of the old admin, so the source (snapshot, B2, D1) can change underneath.

import type { Kind } from "./kind";
import type { TriTueBlock } from "../tlhp-site/triTueSettings";

/** A picture and the CSS object-position the editors chose for it ("center 50%"). */
export type MediaImage = { src: string; position: string };

export type GalleryImage = { src: string; title: string; caption: string };

/** A YouTube video linked from a post. */
export type Video = { id: string; url: string };

/** Glossary entry shown beside an article ("Địa Tạng Bồ Tát" → who that is). */
export type Keyword = { keyword: string; title: string; description: string };

/** A category inside a section, e.g. "Cộng Tu Định Kỳ" in Dòng Chảy Hoằng Pháp. */
export type Category = { slug: string; name: string };

export type CategoryCount = Category & {
	count: number;
	/** The place the editors gave the category in the admin (smaller first); `listCategories` already sorts by it. Absent where the source has no such order (snapshot, B2). */
	position?: number;
};

/** What list pages need: no body, no gallery. */
export type PostSummary = {
	id: string;
	slug: string;
	title: string;
	subtitle: string;
	/** Top-level area of the site and of the URL: "dong-chay-hoang-phap", "tri-tue-phat-phap"… */
	section: string;
	category: Category;
	author: string;
	/** YYYY-MM-DD. */
	publishedDate: string;
	views: number;
	thumbnail: MediaImage | null;
	/** The wide picture at the top of the post (and of the home hero). */
	banner: MediaImage | null;
	summary: string;
	galleryCount: number;
	/** Pinned by the editors: first in the lists that sort by date or title. */
	pinned: boolean;
	/** The kind of the post (sách, bài viết, pháp âm, video), by the one rule of `mediaTypeOf` (kind.ts). Set by every source. */
	kind?: Kind;
	/** The bộ (series) the post is a part of; `null` when it is in none, or where the source has no series (snapshot, B2, a database before migration 0006). */
	series?: PostSeries | null;
	/** What the list needs of the fields saved for the category, so it need not load each post: a sound's length, a book's cover and author. Absent when the post has none of them. */
	media?: PostMedia;
};

/** A sound's `duration` ("45:10"), a book's `cover` (its address, `null` when it has none) and `bookAuthor`; each only when the post has it. */
export type PostMedia = { duration?: string; cover?: string | null; bookAuthor?: string };

/** The bộ a post belongs to: `count` is the number of its parts that are showing, `position` the post's place among them. */
export type PostSeries = { id: string; slug: string; title: string; position: number; count: number };

/** A bộ of Trí Tuệ Phật Pháp as a list shows it: one entry for all its parts. */
export type SeriesSummary = {
	id: string;
	slug: string;
	title: string;
	description: string;
	coverUrl: string | null;
	/** The parts that are showing (published, not in the trash), never the stored count. */
	partCount: number;
	/** The kind most of its parts have (the first part's on a tie). */
	kind: Kind;
	/** The newest `publishedDate` among the showing parts, YYYY-MM-DD. */
	latestDate: string;
	/** The views of all the showing parts together. */
	viewsTotal: number;
};

/** A bộ with its showing parts in order of `series_position`. */
export type SeriesDetail = SeriesSummary & { parts: PostSummary[] };

/** What the editors saved in the fields of a post's category (Pháp Âm, Video Phật Pháp, Ấn Phẩm & Sách), their pictures and sounds as addresses. */
export type PostExtra = {
	/** A Pháp Âm sound: its address and its length ("45:10", empty when not given). */
	audio: { src: string; duration: string } | null;
	/** A Video Phật Pháp video. */
	youtubeId: string | null;
	/** An Ấn Phẩm & Sách book. */
	book: { title: string; author: string; cover: string | null; link: string | null } | null;
};

export type Post = PostSummary & {
	/** The summary when it says something of its own; empty when it only repeats the opening lines. */
	intro: string;
	/** Sanitised HTML, safe to render as is. */
	contentHtml: string;
	keywords: Keyword[];
	gallery: GalleryImage[];
	videos: Video[];
	/** The SEO title and description the editors wrote, empty when not: the page's metadata prefers them to the title and summary. */
	seoTitle: string;
	seoDescription: string;
	/** The picture for shared links, when the editors chose one. */
	ogImage: MediaImage | null;
	extra: PostExtra;
	/** The related posts the editors chose, in their order, those that are public (statues are not here). */
	related: PostSummary[];
};

/** "views": most read first (the home page's Dấu ấn hoằng pháp). */
export type PostSort = "newest" | "oldest" | "az" | "za" | "views";

export type PostQuery = {
	/** One section, or several (the home page lists every section that has its pages). */
	section?: string | string[];
	category?: string;
	/** Only the posts of this kind (by `mediaTypeOf`). */
	kind?: Kind;
	/** True: only the posts that are part of no bộ, so a bộ can be listed as one entry (`listSeries`). Default false: every post. */
	excludeSeriesParts?: boolean;
	sort?: PostSort;
	/** 1-based. */
	page?: number;
	pageSize?: number;
};

export type Page<T> = {
	items: T[];
	total: number;
	page: number;
	pageSize: number;
	pageCount: number;
};

/** One time in an event's programme: "Khai khóa" at "07h30". */
export type EventTime = { label: string; time: string };

/** A day, or a run of days, on the schedule (lịch tu học). */
export type ScheduleEvent = {
	id: string;
	slug: string;
	title: string;
	subtitle: string;
	/** "Cộng Tu", "Khóa Lễ Truyền Thống", "Đại Lễ Sự Kiện". */
	category: Category;
	/** YYYY-MM-DD; `end` is `start` for a one-day event. */
	start: string;
	end: string;
	times: EventTime[];
	location: string;
	description: string;
	notes: string;
	image: MediaImage | null;
	video: Video | null;
	/** Set on a day of a regular ceremony (khóa lễ thường kỳ), made from its program for the calendar. */
	programId?: string;
};

/** A ceremony held on fixed lunar days each month (Đại sám hối on the 14th and the last day). */
export type RegularProgram = {
	id: string;
	title: string;
	subtitle: string;
	/** Says which lunar days, in the editors' words. */
	summary: string;
	time: string;
	duration: string;
	location: string;
	image: MediaImage | null;
};

/** The theme of a calendar month: its poster and a verse. */
export type MonthTheme = {
	/** 1–12. */
	month: number;
	title: string;
	poster: string | null;
	/** Lines of the verse as HTML whose only tag is <b>. */
	lines: string[];
	author: string;
};

/** A picture of a verse (the old site's kho pháp ngữ), for Lời Thầy dạy (T12). */
export type QuoteImage = { id: string; src: string; title: string };

export type Schedule = {
	/** In date order. */
	events: ScheduleEvent[];
	programs: RegularProgram[];
	themes: MonthTheme[];
	quotes: QuoteImage[];
};

/** One step of a timeline: its label (a year, or a phase such as "Thời Cổ Tự"), title, text. */
export type Milestone = { label: string; title: string; description: string };

/** A topic of Giới thiệu: the temple's history, a teacher's life, the rules of the house. */
export type AboutTopic = {
	id: string;
	slug: string;
	title: string;
	subtitle: string;
	/** Small label above the title: "Trụ Trì Bổn Tự". */
	tag: string;
	/** "Lịch Sử Chùa", "Người Liên Quan", "Thanh Quy & Văn Hóa". */
	group: Category;
	banner: MediaImage | null;
	/** Upright picture, 3:4. */
	portrait: MediaImage | null;
	overview: string;
	quote: { title: string; lines: string[]; author: string } | null;
	milestones: Milestone[];
	/** Sanitised HTML, safe to render as is. */
	contentHtml: string;
	gallery: GalleryImage[];
	/** A book of the person's, shown beside their life. */
	book: { title: string; author: string; cover: string | null; description: string } | null;
};

/** An article of Tông Chỉ Tu Học as lists show it: one teaching or practice of the temple. */
export type TongChiSummary = {
	id: string;
	slug: string;
	/** "Niệm Phật" (the editors write titles in capitals). */
	title: string;
	/** The title, with the subtitle where articles share it: "Lộ Trình Tu Học: Dành cho người trẻ". */
	name: string;
	subtitle: string;
	/** One of the five groups, in the editors' order: "Phương Pháp Hành Trì". */
	group: Category;
	/** The place the editors gave the group in the admin (smaller first); `listTongChi` already comes group by group in this order. Absent where the source has no such order (snapshot, B2). */
	groupPosition?: number;
	banner: MediaImage | null;
	excerpt: string;
};

export type TongChiArticle = TongChiSummary & {
	/** The SEO title and description the editors wrote, empty when not. */
	seoTitle: string;
	seoDescription: string;
	/** The picture for shared links, when the editors chose one. */
	ogImage: MediaImage | null;
	author: string;
	/** The author's page on this site, when the editors linked one. */
	authorHref: string | null;
	/** YYYY-MM-DD. */
	publishedDate: string;
	views: number;
	/** Sanitised HTML, safe to render as is. */
	contentHtml: string;
	video: (Video & { title: string; description: string }) | null;
	/** An article the editors point to beside this one (on Trí Tuệ Phật Pháp). */
	featured: { label: string; title: string; author: string; href: string | null } | null;
	gallery: GalleryImage[];
	/** The book the teaching comes from. */
	book: { title: string; author: string; cover: string | null; description: string; href: string | null } | null;
	keywords: Keyword[];
};

/** An area of the temple, a stop on the Vũ Trụ Phật Giáo map. */
export type Area = {
	id: string;
	slug: string;
	/** "Tam Bảo" (the editors write names in capitals). */
	name: string;
	/** "Đại Hùng Bảo Điện". */
	subtitle: string;
	/** The temple it belongs to: "tung-lam-hoa-phuc" (the admin is made for several). */
	temple: string;
	cover: MediaImage | null;
	/** Where the editors placed its pin, in % of the map picture. */
	mapPos: { x: number; y: number } | null;
	/** A sentence or two. */
	intro: string;
	/** Sanitised HTML, safe to render as is; empty when it only repeats the intro. */
	contentHtml: string;
};

/** A statue (tôn tượng) as lists and area pages show it. */
export type StatueSummary = {
	id: string;
	/** "TP0001"; a few have none. */
	code: string;
	slug: string;
	name: string;
	subtitle: string;
	/** Its area in the Bảo Tượng file ("tam_bao"), which is not an area slug (config/vuTru.ts). */
	areaCode: string;
	/** A main statue (TƯỢNG CHÍNH); the others are works of Buddhist art (NTPG). */
	main: boolean;
	image: MediaImage | null;
	/** Its address, the old site's: /bao-tuong/{slug}, the slug ending in its code. */
	href: string;
	/** Its assembly (chúng hội): "Chư Phật Hải Hội". */
	assembly: Category;
	/** The group it stands with: "Hoa Nghiêm Tam Thánh". */
	cluster: string;
};

/** A work of Buddhist art showing the same figure, itself a statue of the collection. */
export type ArtVariation = { id: string; title: string; location: string; meaning: string; image: MediaImage | null; href: string | null };

/** One more picture of a statue, from another angle: "Chính diện", "Bên trái"… */
export type StatueImage = MediaImage & { label: string };

/** One line of a statue's specification (thông số): "Chất liệu" → "Đồng", in the editors' order. */
export type StatueSpec = { name: string; value: string };

export type Statue = StatueSummary & {
	/** A teaching about the figure and who gave it; `null` where the data only repeats the name. */
	quote: { text: string; author: string } | null;
	/** Sanitised HTML, safe to render as is. */
	contentHtml: string;
	art: ArtVariation[];
	/** The pictures from other angles the editors added, in their order. Always set by the sources, empty when there are none. */
	images?: StatueImage[];
	/** The specification the editors listed, in their order; empty when none. */
	specs?: StatueSpec[];
	/** The SEO title and description the editors wrote, empty when not: the page's metadata should prefer them. */
	seoTitle?: string;
	seoDescription?: string;
};

/** A monk or nun of the Vietnamese sangha, on the old admin's Danh Tăng list. */
export type Monk = {
	id: string;
	name: string;
	/** "933–1011". */
	lifespan: string;
	/** "Miền Bắc", "Miền Trung", "Miền Nam", "Quốc tế". */
	region: string;
	/** "Tăng chúng" or "Ni chúng". */
	sangha: string;
	sect: string;
	era: string;
	subEra: string;
	avatar: string | null;
	/** A line of Dharma the person is known by. */
	dharmaQuote: string;
	bio: string;
	/** Where the person stands on the old site's map, in %. */
	coordinates: { x: number; y: number } | null;
};

/** A saying of "Lời Thầy dạy" the editors keep in the admin. */
export type Quote = { id: string; text: string; author: string; /** The sutra or talk it comes from. */ source: string; sourceUrl: string };

/** Read-only access to the temple's content, whatever the source. */
export interface ContentRepository {
	listPosts(query?: PostQuery): Promise<Page<PostSummary>>;
	/**
	 * `null` when no published post has this slug. Slugs are unique per section, not across the site: with `section` the post of that
	 * section, without it the first one that has the slug.
	 */
	getPostBySlug(slug: string, section?: string): Promise<Post | null>;
	listCategories(section: string): Promise<CategoryCount[]>;
	getSchedule(): Promise<Schedule>;
	/** Giới thiệu, in the editors' order. */
	listAboutTopics(): Promise<AboutTopic[]>;
	/** Tông Chỉ Tu Học, group by group in the editors' order. */
	listTongChi(): Promise<TongChiSummary[]>;
	/** `null` when no published article has this slug. */
	getTongChi(slug: string): Promise<TongChiArticle | null>;
	/** Vũ Trụ Phật Giáo: the areas of every temple, in the editors' order. */
	listAreas(): Promise<Area[]>;
	/** Bảo Tượng Phật Giáo, in the editors' order. */
	listStatues(): Promise<StatueSummary[]>;
	/** `null` when no statue has this slug (the old address: name, then its code). */
	getStatue(slug: string): Promise<Statue | null>;
	/** Lời Thầy dạy: the sayings the editors switched on, in their order. Empty from the sources that have none (snapshot, B2). */
	listQuotes(): Promise<Quote[]>;
	/** The published bộ of a section that have at least one showing part. Empty from the sources that have none, and where the table is not there yet. */
	listSeries(section: string): Promise<SeriesSummary[]>;
	/** `null` when the section has no such published bộ (or none of its parts shows). */
	getSeries(section: string, slug: string): Promise<SeriesDetail | null>;
	/**
	 * The raw values the editors saved for the blocks of Trí Tuệ Phật Pháp (setting keys page.tri-tue.<block>), for the page's tolerant
	 * `read*` functions; a block never saved is left out. With `draft` a saved draft stands in for its live value (the preview).
	 * Empty from the sources that have no settings (snapshot, B2).
	 */
	/** The addresses of pictures from the media library, by id. An id that is not there (or has no place) is left out; `{}` from the sources with no library (snapshot, B2). */
	resolveMediaUrls(ids: string[]): Promise<Record<string, string>>;
	getTriTueSettings(opts?: { draft?: boolean }): Promise<Partial<Record<TriTueBlock, unknown>>>;
}

/** Something wrong or odd in the source data, for `npm run snapshot:check`. */
export type ContentIssue = {
	kind:
		| "invalid"
		| "missing-title"
		| "duplicate-slug"
		| "duplicate-title"
		| "encoded-slug"
		| "category-name"
		| "emoji-image"
		| "missing-album"
		| "gallery-count"
		| "wordpress-image"
		| "moved-link"
		| "empty-summary"
		| "other-bucket"
		| "about-mismatch"
		| "tong-chi-draft"
		| "unsaved-image"
		| "area-pin"
		| "statue-area"
		| "statue-code";
	id: string;
	message: string;
};
