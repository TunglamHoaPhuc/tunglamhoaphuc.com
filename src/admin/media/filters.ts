// The library's filters beyond folder / name / unused (RV-22.1, RV-22.2, RV-22.6): year and month of the picture, ★, and where the
// picture is used: a category, an occasion (Dòng sự kiện), the name of an article or an event.
//
// "Where it is used" is answered in two steps. First the places (articles, events, holdings) that fit ALL of category, occasion and name:
// a few hundred short rows, matched here so that names are found without accents. Then the pictures of those places, from `media_usage`
// and from the albums (`album_item`), with the ids handed over as one JSON value: D1 takes at most 100 bound values in a statement.
//
// The library is open to people who may not see the articles or the occasions. A module they may not view is left out as a whole, from the
// search and from the choices: the number of pictures found would tell the name of a draft as well as the name itself.
import type { AuthContext, Authed } from "../auth/service";
import { searchWords } from "../content/search";
import { text, type Row } from "../db";
import { ApiError } from "../http/errors";
import { bare } from "../../libs/content/normalize";
import type { ModuleKey } from "../rbac/catalog";
import { can } from "../rbac/check";
import { isMonth, isYear } from "./photoMonth";

export type LibraryFilter = { year?: string; month?: string; categoryId?: string; seriesId?: string; title?: string; starred?: boolean };

type Place = { type: string; id: string; albumId: string | null; seriesId: string | null; names: string[] };
/** The tables a picture can be used by that have a name people look for. `category`: the column of its category, and `kind` which categories those are; `album`: whether it can own an album. */
const TABLES = [
	{ type: "post", module: "posts", kind: "post", category: "category_id", album: true, linked: true },
	{ type: "teaching_article", module: "teachings", kind: "tong-chi", category: "group_id", album: true, linked: false },
	{ type: "page", module: "pages", kind: "about", category: "group_id", album: true, linked: false },
	{ type: "calendar_event", module: "events", kind: "event", category: "category_id", album: false, linked: true },
] as const satisfies readonly { module: ModuleKey; [key: string]: unknown }[];
const mayView = (by: Authed, module: ModuleKey) => can(by.permissions, module, "view");

/** Every place that fits the category, the occasion and the name together. */
async function findPlaces(ctx: AuthContext, by: Authed, filter: LibraryFilter, words: string[]): Promise<Place[]> {
	const { categoryId, seriesId } = filter;
	const occasions = mayView(by, "eventSeries");
	if (seriesId && !occasions) return [];
	const tables = TABLES.filter((table) => mayView(by, table.module) && (table.linked || !seriesId));
	if (!occasions && !tables.length) return [];
	const list = (columns: string, from: string) => `(SELECT json_group_array(json_array(${columns})) FROM ${from})`;
	// One statement, one trip to the database: each table is one JSON value of a single row (some hundred short rows, far below D1's 2 MB a row).
	const found = await ctx.db
		.prepare(
			`SELECT ${[
				...(occasions
					? [
							`${list("id, title", "event_series WHERE deleted_at IS NULL")} AS series`,
							`${list("id, series_id, title", "event_instance WHERE deleted_at IS NULL")} AS instances`,
							`${list("instance_id, entity_type, entity_id", "event_instance_link")} AS links`,
						]
					: []),
				...tables.map((table) => `${list(`id, title, ${table.album ? "album_id" : "NULL"}`, `${table.type} WHERE deleted_at IS NULL${categoryId ? ` AND ${table.category} = ?` : ""}`)} AS ${table.type}`),
			].join(", ")}`,
		)
		.bind(...(categoryId ? tables.map(() => categoryId) : []))
		.first();
	const rows = (name: string): unknown[][] => JSON.parse(text(found?.[name]) || "[]");

	const seriesTitle = new Map(rows("series").map(([id, title]) => [text(id), text(title)]));
	// a holding of an occasion in the trash is left out with it
	const holdings = new Map(rows("instances").filter(([, series]) => seriesTitle.has(text(series))).map(([id, series, title]) => [text(id), { title: text(title), seriesId: text(series) }]));
	const holdingOf = new Map(rows("links").map(([instance, type, id]) => [`${text(type)}:${text(id)}`, holdings.get(text(instance))]));

	const places = tables.flatMap(({ type }) =>
		rows(type).map(([id, title, albumId]): Place => {
			const holding = holdingOf.get(`${type}:${text(id)}`);
			return { type, id: text(id), albumId: text(albumId) || null, seriesId: holding?.seriesId ?? null, names: [text(title), ...(holding ? [holding.title, seriesTitle.get(holding.seriesId) ?? ""] : [])] };
		}),
	);
	// Occasions and their holdings have pictures of their own (cover, gallery), but no category.
	if (!categoryId) {
		for (const [id, title] of seriesTitle) places.push({ type: "event_series", id, albumId: null, seriesId: id, names: [title] });
		for (const [id, holding] of holdings) places.push({ type: "event_instance", id, albumId: null, seriesId: holding.seriesId, names: [holding.title, seriesTitle.get(holding.seriesId) ?? ""] });
	}
	return places.filter((place) => {
		if (seriesId && place.seriesId !== seriesId) return false;
		if (!words.length) return true;
		// one of its names holds every word
		return place.names.some((name) => {
			const plain = bare(name);
			return words.every((word) => plain.includes(word));
		});
	});
}

/** The conditions (on `media m`) and bound values these filters add; nothing at all when none is set. */
export async function libraryWhere(ctx: AuthContext, by: Authed, filter: LibraryFilter): Promise<{ where: string[]; args: unknown[] }> {
	const where: string[] = [];
	const args: unknown[] = [];
	const { year, month } = filter;
	if (year && !isYear(year)) throw new ApiError(400, "invalid_input", "Năm chưa đúng.", { year: "Năm gồm bốn chữ số, ví dụ 2025." });
	if (month && !isMonth(month)) throw new ApiError(400, "invalid_input", "Tháng chưa đúng.", { month: "Tháng từ 01 đến 12, tháng nhuận thêm chữ N, ví dụ 06N." });
	if (year && month) {
		where.push("m.photo_month = ?");
		args.push(`${year}-${month}`);
	} else if (year) {
		// "." comes right after "-": every "2025-…" and nothing else
		where.push("m.photo_month >= ? AND m.photo_month < ?");
		args.push(`${year}-`, `${year}.`);
	} else if (month) {
		where.push("substr(m.photo_month, 6) = ?");
		args.push(month);
	}
	if (filter.starred) where.push("m.starred = 1");

	const words = filter.title ? searchWords(filter.title) : [];
	if (filter.categoryId || filter.seriesId || words.length) {
		const places = await findPlaces(ctx, by, filter, words);
		if (!places.length) return { where: ["0"], args: [] };
		// CROSS JOIN: read the short list first, then the index of the other table
		where.push(
			`m.id IN (SELECT u.media_id FROM json_each(?) p CROSS JOIN media_usage u ON u.entity_type = json_extract(p.value, '$[0]') AND u.entity_id = json_extract(p.value, '$[1]')
			 UNION ALL SELECT ai.media_id FROM json_each(?) a CROSS JOIN album_item ai ON ai.album_id = a.value)`,
		);
		args.push(
			// "post_gallery" is how the gallery of a post is written in media_usage
			JSON.stringify(places.flatMap((place) => [[place.type, place.id], ...(place.type === "post" ? [["post_gallery", place.id]] : [])])),
			JSON.stringify([...new Set(places.flatMap((place) => (place.albumId ? [place.albumId] : [])))]),
		);
	}
	return { where, args };
}

/** The two orders by month (a picture without a month goes last in both); null for the orders the library had before. */
export const monthOrder = (sort: string | undefined): string | null =>
	sort === "month" ? "m.photo_month DESC, m.id DESC" : sort === "month-asc" ? "m.photo_month IS NULL, m.photo_month, m.id" : null;

export type FilterOptions = { years: string[]; categories: { id: string; kind: string; section: string; name: string }[]; series: { id: string; title: string }[] };

/** What the filter bar offers. The assemblies of statues are left out: they are not categories of articles. */
export async function filterOptions(ctx: AuthContext, by: Authed): Promise<FilterOptions> {
	const all = async (sql: string): Promise<Row[]> => (await ctx.db.prepare(sql).all()).results;
	const kinds = TABLES.filter((table) => mayView(by, table.module)).map((table) => `'${table.kind}'`);
	const [years, categories, series] = await Promise.all([
		all("SELECT DISTINCT substr(photo_month, 1, 4) AS year FROM media WHERE photo_month IS NOT NULL AND deleted_at IS NULL ORDER BY year DESC"),
		all(`SELECT id, kind, section, name FROM category WHERE kind IN (${kinds.join(", ")}) AND deleted_at IS NULL ORDER BY kind <> 'post', kind, section, position, name`),
		mayView(by, "eventSeries") ? all("SELECT id, title FROM event_series WHERE deleted_at IS NULL ORDER BY position, title") : [],
	]);
	return {
		years: years.map((row) => text(row.year)),
		categories: categories.map((row) => ({ id: text(row.id), kind: text(row.kind), section: text(row.section), name: text(row.name) })),
		series: series.map((row) => ({ id: text(row.id), title: text(row.title) })),
	};
}
