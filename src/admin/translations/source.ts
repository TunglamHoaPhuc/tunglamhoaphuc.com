// The Vietnamese source of a translation, read fresh each time: the interface text, a topic of Giới thiệu, a post. Only what the public can
// already open is offered for translation. Nothing here writes: the Vietnamese original is never touched by this module.
import type { AuthContext } from "../auth/service";
import { text } from "../db";
import { notFound } from "../http/errors";
import { json } from "../special/common";
import { FIXED_STRINGS, INTERFACE_GROUPS, settingStrings, textKey } from "../../libs/translations/interface";

export const KINDS = ["interface", "page", "post"] as const;
export type Kind = (typeof KINDS)[number];
/** The one item of kind "interface". */
export const INTERFACE_ID = "ui";

export type InterfaceSource = { groups: { label: string; items: { source: string; max: number | null }[] }[] };
export type Milestone = { label: string; title: string; description: string };
/** A topic or a post. `quoteLines` and `milestones` are only there for a topic. */
export type ArticleSource = {
	title: string;
	subtitle: string;
	kicker?: string;
	summary: string;
	intro?: string;
	quoteTitle?: string;
	quoteLines?: string[];
	quoteAuthor?: string;
	milestones?: Milestone[];
	contentHtml: string;
	seoTitle: string;
	seoDescription: string;
};
export type Source = { label: string; publicPath: string; hash: string } & ({ kind: "interface"; content: InterfaceSource } | { kind: "page" | "post"; content: ArticleSource });

/** What counts as shown to the public now: published, or scheduled with its time come. */
export const LIVE = "deleted_at IS NULL AND (status = 'published' OR (status = 'scheduled' AND publish_at IS NOT NULL AND publish_at <= ?))";
/** The sections that have a page for each post on the public site. */
export const POST_SECTIONS = ["dong-chay-hoang-phap", "tri-tue-phat-phap"] as const;

async function hashOf(value: unknown): Promise<string> {
	const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(value))));
	return [...bytes.slice(0, 16)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function interfaceSource(ctx: AuthContext): Promise<InterfaceSource> {
	const [menu, settings] = await Promise.all([
		ctx.db.prepare("SELECT label FROM menu_item WHERE menu_id = 'header' AND deleted_at IS NULL AND visible = 1 ORDER BY position, id").all(),
		ctx.db.prepare("SELECT key, value FROM setting WHERE key IN ('site.info', 'home.hero', 'home.welcome', 'home.stats')").all(),
	]);
	const taken = new Set(FIXED_STRINGS);
	const fresh = (items: { source: string; max: number | null }[]) => items.filter(({ source }) => source && !taken.has(source) && !!taken.add(source));
	const values = Object.fromEntries(settings.results.map((row) => [text(row.key), json<unknown>(row.value, null)]));
	const only = (...keys: string[]) => settingStrings(Object.fromEntries(keys.map((key) => [key, values[key]])));
	return {
		groups: [
			{ label: "Menu đầu trang (do admin nhập)", items: fresh(menu.results.map((row) => ({ source: textKey(text(row.label)), max: 80 }))) },
			{ label: "Thông tin chân trang (do admin nhập)", items: fresh(only("site.info")) },
			{ label: "Đầu trang chủ, lời chào, số liệu (do admin nhập)", items: fresh(only("home.hero", "home.welcome", "home.stats")) },
			...INTERFACE_GROUPS.map((group) => ({ label: group.label, items: group.strings.map((source) => ({ source, max: null })) })),
		].filter((group) => group.items.length > 0),
	};
}

export const interfaceItems = (source: InterfaceSource) => source.groups.flatMap((group) => group.items);

async function pageSource(ctx: AuthContext, id: string): Promise<Source> {
	const row = await ctx.db.prepare(`SELECT id, slug, title, subtitle, kicker, overview, quote, content_html, seo_title, seo_description FROM page WHERE id = ? AND ${LIVE}`).bind(id, ctx.now().toISOString()).first();
	if (!row) throw notFound("Trang Giới thiệu");
	const { results } = await ctx.db.prepare("SELECT label, title, description FROM milestone WHERE page_id = ? ORDER BY position").bind(id).all();
	const quote = json<{ title?: unknown; lines?: unknown; author?: unknown } | null>(row.quote, null);
	const content: ArticleSource = {
		title: text(row.title),
		subtitle: text(row.subtitle),
		kicker: text(row.kicker),
		summary: text(row.overview),
		quoteTitle: text(quote?.title),
		quoteLines: (Array.isArray(quote?.lines) ? quote.lines : []).map(text).filter((line) => line.trim()),
		quoteAuthor: text(quote?.author),
		milestones: results.map((item) => ({ label: text(item.label), title: text(item.title), description: text(item.description) })),
		contentHtml: text(row.content_html),
		seoTitle: text(row.seo_title),
		seoDescription: text(row.seo_description),
	};
	return { kind: "page", label: content.title, publicPath: `/gioi-thieu/${text(row.slug)}`, hash: await hashOf(content), content };
}

async function postSource(ctx: AuthContext, id: string): Promise<Source> {
	const row = await ctx.db
		.prepare(`SELECT id, slug, section, title, subtitle, summary, intro, content_html, seo_title, seo_description FROM post WHERE id = ? AND ${LIVE} AND section IN (${POST_SECTIONS.map(() => "?").join(", ")})`)
		.bind(id, ctx.now().toISOString(), ...POST_SECTIONS)
		.first();
	if (!row) throw notFound("Bài viết");
	const content: ArticleSource = {
		title: text(row.title),
		subtitle: text(row.subtitle),
		summary: text(row.summary),
		intro: text(row.intro),
		contentHtml: text(row.content_html),
		seoTitle: text(row.seo_title),
		seoDescription: text(row.seo_description),
	};
	return { kind: "post", label: content.title, publicPath: `/${text(row.section)}/${text(row.slug)}`, hash: await hashOf(content), content };
}

export async function sourceOf(ctx: AuthContext, kind: Kind, id: string): Promise<Source> {
	if (kind === "page") return pageSource(ctx, id);
	if (kind === "post") return postSource(ctx, id);
	if (id !== INTERFACE_ID) throw notFound("Bộ chữ giao diện");
	const content = await interfaceSource(ctx);
	return { kind: "interface", label: "Chữ giao diện", publicPath: "/", hash: await hashOf(interfaceItems(content).map((item) => item.source)), content };
}
