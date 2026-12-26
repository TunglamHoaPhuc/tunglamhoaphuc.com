// RV-13.2: dữ liệu của một trang ở ngôn ngữ đang mở, dựng từ chính các bộ đọc của trang tiếng Việt rồi thay chữ bằng bản đã duyệt. Chữ do
// admin nhập (menu, chân trang, đầu trang chủ, lời chào, số liệu) mà chưa có bản dịch đã duyệt thì không hiện ở bản dịch, thay vì hiện chữ Việt.
import type { ChromeState, SiteLanguage } from "@/components/public/SiteChrome";
import type { ContentRepository } from "@/lib/tlhp-content/types";
import { getContentRepository } from "@/lib/tlhp-content/repository";
import { getMenu, getSettings, type MenuNode } from "@/lib/tlhp-site/siteData";
import { heroFromSettings, type HomeHero } from "@/lib/v3-home-content";
import type { HomeNewsItem } from "@/lib/v3-home-news";
import { loadHomeWelcome, type HomeWelcome } from "@/lib/v3-home-welcome";
import { liveAbout } from "@/lib/v3-live";
import { menuToNav, contactsFromInfo, infoFromSetting, type ChromeNavItem } from "@/lib/v3-menu";
import type { V3About } from "@/lib/v3-data";
import type { PostItem } from "@/types/post";
import { approvedArticles, openLanguages, type ApprovedArticle } from "./ban-dich";
import { hrefIn, TRANSLATED_LISTS } from "./dia-chi";
import { LANGS, mapSettings, textKey, type Lang, type Strings } from "./giao-dien";

/** Chữ đã duyệt của `source`, hoặc `null`. */
const own = (strings: Strings, source: string): string | null => {
	const key = textKey(source);
	return Object.hasOwn(strings, key) ? strings[key] : null;
};
/** Chữ của mã (FIXED_STRINGS): một ngôn ngữ chỉ mở khi đủ các chữ này, nên luôn có. */
export const say = (strings: Strings, source: string): string => own(strings, source) ?? source;

/** Các ngôn ngữ đang mở cho nút chọn ngôn ngữ và nút lên đầu trang; `undefined` khi chưa có, để khung trang tiếng Việt y như cũ. */
export async function siteLanguages(): Promise<SiteLanguage[] | undefined> {
	const open = await openLanguages();
	const list = LANGS.flatMap((code) => {
		const strings = open[code];
		return strings ? [{ code, toTop: say(strings, "Lên đầu trang") }] : [];
	});
	return list.length ? list : undefined;
}

export const settingsIn = (settings: Record<string, unknown>, strings: Strings) =>
	mapSettings(settings, (source, max) => {
		const value = own(strings, source);
		return value && value.length <= max ? value : null;
	});

const inLists = (href: string) => [...TRANSLATED_LISTS, "/lich-tu-hoc"].includes(href.replace(/[?#].*$/, "").replace(/\/+$/, ""));

/**
 * Menu ở ngôn ngữ đó: mục chưa có bản dịch thì bỏ; một mục cha chưa dịch thì cả nhóm bỏ. Mục dẫn vào trang con của một chuyên mục giữ
 * địa chỉ tiếng Việt, vì các trang đó chưa có bản dịch.
 */
export function navIn(nodes: MenuNode[] | null, lang: Lang, strings: Strings): ChromeNavItem[] {
	const link = <I extends { label: string; href: string }>(item: I): I[] => {
		const label = own(strings, item.label);
		return label ? [{ ...item, label, href: /^\/(?:$|[?#]|gioi-thieu|(?:dong-chay-hoang-phap|tri-tue-phat-phap|tim-kiem|lien-he)\/?(?:$|[?#]))/.test(item.href) || inLists(item.href) ? hrefIn(lang, item.href) : item.href }] : [];
	};
	return menuToNav(nodes ?? []).flatMap((item) => link(item).map((parent) => ({ ...parent, children: item.children.flatMap(link) })));
}

/** Đầu trang và chân trang của bản dịch, từ menu và thông tin trang đang có. */
export async function chromeIn(chrome: ChromeState, lang: Lang, strings: Strings): Promise<ChromeState> {
	const [menu, settings] = await Promise.all([getMenu("header"), getSettings()]);
	const info = settingsIn(settings, strings)["site.info"];
	return { ...chrome, nav: navIn(menu, lang, strings), contacts: contactsFromInfo(info) ?? [], info: infoFromSetting(info), notice: { state: "off" } };
}

// ------------------------------------------------------------------ trang chủ

/** Đầu trang chủ: các khung của admin đã dịch, không thì khung có sẵn. Khung tự động (buổi lễ, bài mới) là chữ Việt nên không có ở đây. */
export function heroIn(settings: Record<string, unknown>, strings: Strings): HomeHero {
	const hero = heroFromSettings(settingsIn(settings, strings));
	const frames = hero.frames.map((frame) => (frame.kind === "default" ? { ...frame, title: say(strings, frame.title), subtitle: say(strings, frame.subtitle) } : frame));
	return { ...hero, title: frames[0].title, subtitle: frames[0].subtitle, frames };
}

/** Lời chào: chữ của admin đã dịch, phần thiếu lấy từ bản dịch đã duyệt của chủ đề Lịch sử chùa; không có chữ nào thì không vẽ khối. */
export async function welcomeIn(settings: Record<string, unknown>, lang: Lang, strings: Strings, repository?: ContentRepository): Promise<HomeWelcome | null> {
	const repo = repository ?? (await getContentRepository());
	const topics = await repo.listAboutTopics();
	const done = await approvedArticles("page", topics.map((topic) => topic.id), lang);
	const translated = topics.flatMap((topic) => {
		const article = done.get(topic.id);
		return article ? [{ ...topic, title: article.title, subtitle: article.subtitle, overview: article.summary, quote: topic.quote ? { ...topic.quote, lines: article.quoteLines, author: article.quoteAuthor } : topic.quote }] : [];
	});
	const wrapped = Object.create(repo, { listAboutTopics: { value: async () => translated } }) as ContentRepository;
	const welcome = await loadHomeWelcome(undefined, { settings: settingsIn(settings, strings), repo: wrapped });
	return welcome && (welcome.title || welcome.text) ? welcome : null;
}

const SECTION_NAMES: Record<string, string> = { "dong-chay-hoang-phap": "Dòng Chảy Hoằng Pháp", "tri-tue-phat-phap": "Trí Tuệ Phật Pháp" };

/** Thẻ bài của trang chủ: bài đã duyệt hiện bản dịch, bài chưa dịch giữ chữ Việt và mang `lang="vi"`. */
export async function cardsIn(news: HomeNewsItem[] | null, posts: PostItem[] | null, lang: Lang, strings: Strings): Promise<{ news: (HomeNewsItem & { lang?: string })[]; posts: PostItem[] }> {
	const topics = news?.some((item) => item.sourceType === "gioi-thieu") ? await liveAbout().catch(() => []) : [];
	const topicOf = (href: string) => topics.find((topic) => href === `/gioi-thieu/${topic.slug}`)?.id ?? "";
	const [pages, articles] = await Promise.all([approvedArticles("page", topics.map((topic) => topic.id), lang), approvedArticles("post", [...(news ?? []), ...(posts ?? [])].map((item) => item.id), lang)]);
	return {
		news: (news ?? []).map((item) => {
			const article = item.sourceType === "gioi-thieu" ? pages.get(topicOf(item.targetUrl)) : articles.get(item.id);
			const card = { ...item, targetUrl: hrefIn(lang, item.targetUrl) };
			return article ? { ...card, category: say(strings, SECTION_NAMES[item.sourceType] ?? "Giới thiệu"), title: article.title.toUpperCase(), subtitle: article.subtitle } : { ...card, lang: "vi" };
		}),
		posts: (posts ?? []).map((item) => {
			const article = articles.get(item.id);
			const card = { ...item, targetUrl: item.targetUrl && hrefIn(lang, item.targetUrl) };
			const section = say(strings, SECTION_NAMES[/^\/([^/]+)/.exec(item.targetUrl ?? "")?.[1] ?? ""] ?? "Dòng Chảy Hoằng Pháp");
			return article ? { ...card, category1: section, category2: "", title: article.title, subtitle: article.subtitle || section, description: article.summary } : { ...card, lang: "vi" };
		}),
	};
}

// ------------------------------------------------------------------ Giới thiệu

/** Một chủ đề Giới thiệu bằng bản dịch đã duyệt. Chú thích ảnh chưa nằm trong bản dịch nên bỏ, ảnh vẫn còn. */
export const topicIn = (topic: V3About, article: ApprovedArticle): V3About => ({
	...topic,
	title: article.title,
	subtitle: article.subtitle,
	tag: article.kicker,
	groupCategoryName: "",
	overviewSummary: article.summary,
	quoteTitle: article.quoteTitle,
	quoteContent: article.quoteLines,
	quoteAuthor: article.quoteAuthor,
	milestones: article.milestones.map(({ label, title, description }) => ({ year: label, title, description })),
	content: "",
	mainContentHtml: article.contentHtml,
	galleryImages: topic.galleryImages?.map((image) => ({ ...image, caption: "" })),
});
