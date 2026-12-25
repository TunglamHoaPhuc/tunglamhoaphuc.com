// RV-30, RV-28: chủ đề (tag) gắn vào bài, bảo tượng, sách, và chùa của bài, đọc từ D1 của admin (migration 0011; sách ở 0012). Chỉ SELECT.
//
// Chủ đề chỉ "mở" (có trang, được liên kết tới) khi đang xuất bản và có từ MIN_ITEMS mục đang hiện trên trang công khai.
// Chưa có bảng hay cột là "không có gì": trả rỗng hoặc null, không log. Lỗi D1 khác thì ném lên, để trang của chủ đề báo lỗi chứ không
// thành một trang 404 bị giữ trong bộ nhớ đệm; phần gắn thêm vào trang cũ đi qua source.ts, nơi mọi lỗi thành "không có gì".
import { kindOfPost } from "@/features/tri-tue-sub/kind";
import { isMissing } from "@/lib/event-series/read";
import { MEDIA_BASE, mediaUrl } from "@/lib/tlhp-content/media";
import { live, type D1Like } from "@/lib/tlhp-content/sources/d1";

type Row = Record<string, unknown>;
const text = (value: unknown) => (typeof value === "string" ? value : "");
const num = (value: unknown) => (typeof value === "number" ? value : 0);

export const ROOT_PATH = "/chu-de";
/** Ít mục hơn thì chưa thành một chủ đề để đọc: trang trả 404 và không nơi nào dẫn tới. Cùng số với admin (MIN_PUBLIC_ITEMS). */
export const MIN_ITEMS = 3;

/** Thứ tự các nhóm của danh mục (src/admin/topics/proposed.ts); nhóm khác đứng sau, chưa xếp nhóm thì sau cùng. */
const GROUPS = ["Tâm lý – chữa lành", "Phật pháp – đời sống", "Chánh niệm – tỉnh thức", "Tu tập – chuyển hóa", "Phát triển bản thân – nội tâm", "Phật học phổ thông", "Giáo lý Phật giáo", "Bồ tát hạnh", "Phật học – biểu tượng tâm linh"];
const groupRank = (name: string) => (!name ? GROUPS.length + 1 : GROUPS.includes(name) ? GROUPS.indexOf(name) : GROUPS.length);

/** Tên ngắn ghi ở góc thẻ, theo mã chùa mà admin lưu (src/libs/temples.ts). */
const TEMPLES: Readonly<Record<string, string>> = { "hoa-phuc": "Hòa Phúc", "quynh-nhai": "Quỳnh Nhai" };

const SECTIONS = "('dong-chay-hoang-phap', 'tri-tue-phat-phap')";
const TALK_SECTION = "tri-tue-phat-phap";

export type TopicType = "post" | "statue" | "book";
export type TopicRef = { slug: string; path: string; title: string };
export type OpenTopic = TopicRef & { group: string; description: string; /** Số mục đang hiện. */ items: number };
export type TopicEntry = { key: string; type: TopicType; /** "Bài viết", "Pháp âm", "Video", "Bảo tượng", "Sách". */ kind: string; title: string; href: string; date: string; summary: string; image: { src: string; position: string } | null };
export type TopicDetail = OpenTopic & { entries: TopicEntry[] };
export type TalkCard = { slug: string; href: string; title: string; kind: "Pháp âm" | "Video"; date: string; image: { src: string; position: string } | null; /** Mã YouTube, hoặc rỗng khi bài không có video. */ videoId: string };

async function rows(db: D1Like, sql: string, ...params: unknown[]): Promise<Row[]> {
	try {
		return (await db.prepare(sql).bind(...params).all<Row>()).results;
	} catch (error) {
		if (isMissing(error)) return [];
		throw error;
	}
}

const imageOf = (row: Row): TopicEntry["image"] => {
	const src = text(row.image_key) ? `${MEDIA_BASE}/${text(row.image_key)}` : text(row.image_url) ? mediaUrl(text(row.image_url)) : null;
	return src ? { src, position: text(row.image_position) } : null;
};
const refOf = (row: Row): TopicRef => ({ slug: text(row.slug), path: `${ROOT_PATH}/${text(row.slug)}`, title: text(row.title) });

/** Mục đang hiện của mỗi loại. Sách ở một câu riêng vì bảng `book` có thể chưa có. */
const LIVE_POST = `join post p on p.id = i.entity_id and i.entity_type = 'post' and p.section in ${SECTIONS} and ${live("p")}`;
const LIVE_STATUE = "join statue s on s.id = i.entity_id and i.entity_type = 'statue' and s.status = 'published' and s.deleted_at is null";
const LIVE_BOOK = "join book b on b.id = i.entity_id and i.entity_type = 'book' and b.status = 'published' and b.deleted_at is null";
const SHOWING = "t.status = 'published' and t.deleted_at is null";

/** Số mục đang hiện của từng chủ đề. */
async function counts(db: D1Like): Promise<Map<string, number>> {
	const [items, books] = await Promise.all([
		rows(db, `select i.topic_id, count(*) as n from topic_item i ${LIVE_POST} group by i.topic_id union all select i.topic_id, count(*) as n from topic_item i ${LIVE_STATUE} group by i.topic_id`),
		rows(db, `select i.topic_id, count(*) as n from topic_item i ${LIVE_BOOK} group by i.topic_id`),
	]);
	const total = new Map<string, number>();
	for (const row of [...items, ...books]) total.set(text(row.topic_id), (total.get(text(row.topic_id)) ?? 0) + num(row.n));
	return total;
}

/** Các chủ đề đang mở, theo nhóm rồi theo thứ tự admin xếp trong nhóm. */
export async function listOpenTopics(db: D1Like): Promise<OpenTopic[]> {
	const [topics, total] = await Promise.all([rows(db, `select t.id, t.slug, t.title, t.group_name, t.description, t.position from topic t where ${SHOWING}`), counts(db)]);
	return topics
		.map((row) => ({ position: num(row.position), topic: { ...refOf(row), group: text(row.group_name), description: text(row.description), items: total.get(text(row.id)) ?? 0 } }))
		.filter(({ topic }) => topic.items >= MIN_ITEMS)
		.sort((a, b) => groupRank(a.topic.group) - groupRank(b.topic.group) || a.topic.group.localeCompare(b.topic.group, "vi") || a.position - b.position || a.topic.title.localeCompare(b.topic.title, "vi"))
		.map(({ topic }) => topic);
}

const POST_KIND = { audio: "Pháp âm", video: "Video", book: "Sách", article: "Bài viết" } as const;

/** Một chủ đề đang mở cùng các mục theo thứ tự đọc: mục admin đã xếp trước, phần còn lại mới nhất trước (đúng thứ tự admin thấy). */
export async function getTopic(db: D1Like, slug: string): Promise<TopicDetail | null> {
	const [row] = await rows(db, `select t.id, t.slug, t.title, t.group_name, t.description from topic t where t.slug = ? and ${SHOWING} limit 1`, slug);
	if (!row) return null;
	const id = text(row.id);
	const [items, books] = await Promise.all([
		rows(
			db,
			`select i.entity_type, i.entity_id, i.position, p.title, '/' || p.section || '/' || p.slug as href, p.published_date as date, coalesce(nullif(p.summary, ''), p.subtitle) as summary,
				c.slug as category, m.r2_key as image_key, m.url as image_url, p.thumbnail_position as image_position
			from topic_item i ${LIVE_POST} left join category c on c.id = p.category_id left join media m on m.id = coalesce(p.thumbnail_media_id, p.banner_media_id) where i.topic_id = ?
			union all
			select i.entity_type, i.entity_id, i.position, s.name, '/bao-tuong/' || s.slug, '', s.subtitle, '', m.r2_key, m.url, s.image_position
			from topic_item i ${LIVE_STATUE} left join media m on m.id = s.image_media_id where i.topic_id = ?`,
			id,
			id,
		),
		rows(
			db,
			`select i.entity_type, i.entity_id, i.position, b.title, '/tri-tue-phat-phap/' || b.slug as href, '' as date, '' as summary, '' as category, m.r2_key as image_key, m.url as image_url, '' as image_position
			from topic_item i ${LIVE_BOOK} left join media m on m.id = case when json_valid(b.published_json) then json_extract(b.published_json, '$.coverMediaId') end where i.topic_id = ?`,
			id,
		),
	]);
	const all = [...items, ...books];
	if (all.length < MIN_ITEMS) return null;
	const entries = all
		.map((item) => {
			const type = text(item.entity_type) as TopicType;
			const kind = type === "statue" ? "Bảo tượng" : type === "book" ? "Sách" : POST_KIND[kindOfPost(text(item.category), text(item.title))];
			return { position: num(item.position) || Infinity, entry: { key: `${type}:${text(item.entity_id)}`, type, kind, title: text(item.title), href: text(item.href), date: text(item.date).slice(0, 10), summary: text(item.summary), image: imageOf(item) } };
		})
		.sort((a, b) => (a.position === b.position ? 0 : a.position - b.position) || b.entry.date.localeCompare(a.entry.date) || a.entry.title.localeCompare(b.entry.title, "vi"))
		.map(({ entry }) => entry);
	return { ...refOf(row), group: text(row.group_name), description: text(row.description), items: entries.length, entries };
}

/** Địa chỉ của chủ đề mà chủ đề `slug` đã được gộp vào, khi chủ đề nhận đang mở. */
export async function mergedTopicPath(db: D1Like, slug: string): Promise<string | null> {
	const [row] = await rows(db, `select t.slug from topic o join topic t on t.id = o.merged_into and ${SHOWING} where o.slug = ? and o.deleted_at is not null order by o.deleted_at desc limit 1`, slug);
	const target = row ? await getTopic(db, text(row.slug)) : null;
	return target?.path ?? null;
}

/** Các chủ đề đang mở của một mục. */
export async function topicsOfItem(db: D1Like, type: TopicType, id: string): Promise<TopicRef[]> {
	const mine = await rows(db, `select t.slug from topic_item i join topic t on t.id = i.topic_id and ${SHOWING} where i.entity_type = ? and i.entity_id = ?`, type, id);
	if (!mine.length) return [];
	const slugs = new Set(mine.map((row) => text(row.slug)));
	return (await listOpenTopics(db)).filter((topic) => slugs.has(topic.slug)).map(({ slug, path, title }) => ({ slug, path, title }));
}

const YOUTUBE = /^[\w-]{11}$/;
function videoIdOf(json: unknown, extra: unknown): string {
	const parse = (value: unknown): unknown => {
		try {
			return JSON.parse(text(value) || "null");
		} catch {
			return null;
		}
	};
	const list = parse(json);
	const own = Array.isArray(list) ? (list[0] as { id?: unknown } | undefined)?.id : undefined;
	const id = text(own) || text((parse(extra) as { youtubeId?: unknown } | null)?.youtubeId);
	return YOUTUBE.test(id) ? id : "";
}

/**
 * Pháp thoại (Pháp âm và Video của Trí Tuệ Phật Pháp) có chung chủ đề với một mục: chung nhiều chủ đề hơn lên trước, rồi mới nhất.
 * `exclude` là địa chỉ các bài trang đã hiện ở "Tìm hiểu thêm" (bài chọn tay luôn đứng ở đó, trước khối này).
 */
export async function relatedTalks(db: D1Like, type: TopicType, id: string, { exclude = [], limit = 3 }: { exclude?: readonly string[]; limit?: number } = {}): Promise<TalkCard[]> {
	const found = await rows(
		db,
		`select p.slug, p.title, p.published_date as date, p.videos, p.extra, c.slug as category, m.r2_key as image_key, m.url as image_url, p.thumbnail_position as image_position, count(*) as shared
		from topic_item mine join topic t on t.id = mine.topic_id and ${SHOWING} join topic_item i on i.topic_id = mine.topic_id ${LIVE_POST}
			left join category c on c.id = p.category_id left join media m on m.id = coalesce(p.thumbnail_media_id, p.banner_media_id)
		where mine.entity_type = ? and mine.entity_id = ? and p.section = '${TALK_SECTION}' and not (mine.entity_type = 'post' and p.id = mine.entity_id)
		group by p.id order by shared desc, p.published_date desc, p.id`,
		type,
		id,
	);
	const shown = new Set(exclude);
	return found.flatMap((row): TalkCard[] => {
		const videoId = videoIdOf(row.videos, row.extra);
		const kind = videoId ? "video" : kindOfPost(text(row.category), text(row.title));
		const href = `/${TALK_SECTION}/${text(row.slug)}`;
		if ((kind !== "audio" && kind !== "video") || shown.has(href)) return [];
		return [{ slug: text(row.slug), href, title: text(row.title), kind: POST_KIND[kind], date: text(row.date).slice(0, 10), image: imageOf(row), videoId }];
	}).slice(0, limit);
}

/** Tên ngắn của chùa theo mã bài, chỉ các bài đã gắn chùa. Chưa có cột `temple`: rỗng. */
export async function templeNames(db: D1Like): Promise<Map<string, string>> {
	const found = await rows(db, `select p.id, p.temple from post p where p.temple in (${Object.keys(TEMPLES).map(() => "?").join(", ")}) and p.deleted_at is null`, ...Object.keys(TEMPLES));
	return new Map(found.map((row) => [text(row.id), TEMPLES[text(row.temple)]]));
}
