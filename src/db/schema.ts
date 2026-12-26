// The D1 schema (T23), after the data model of dac-ta-ky-thuat-tunglamhoaphuc.md section 3.1,
// shaped by what the old admin's files really hold (3.1b).
//
// Choices that differ from the spec's sketch, on purpose:
// - Primary keys are text, and are the ids the old admin already uses ("post-1060", "khuong-viet",
//   a slug for areas): importing again lands on the same rows, and the ids in today's URLs, the
//   view counts and the logs stay valid. Rows the new admin creates get ids it makes itself.
// - Small nested blocks an editor changes as one thing (keywords, a video block, a book, the
//   times of an event) are json columns, not tables of their own. Anything several rows point at
//   (areas, clusters, assemblies, categories, pictures) is a table with foreign keys.
// - A picture is a `media` row; the rows that use it point at it and never repeat its address.
//   A file on B2 is stored by its object key (`r2_key`: the same key names it in R2 once copied,
//   and the host in front of it is one setting, MEDIA_BASE); only a file that is not on B2
//   (WordPress) keeps its `url`.
import { sql } from "drizzle-orm";
import { check, index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

/** A column that holds JSON as text. */
const json = <T>(name: string) => text(name, { mode: "json" }).$type<T>();
const position = () => integer("position").notNull().default(0);
const boolean = (name: string) => integer(name, { mode: "boolean" });
const EMPTY_LIST = sql`'[]'`;
const EMPTY_OBJECT = sql`'{}'`;
/** draft = Bản nháp, pending = Chờ duyệt, published = Đã xuất bản, scheduled = Hẹn giờ đăng (shows once publish_at has come), hidden = Tạm ẩn. */
const STATUS = ["draft", "pending", "published", "scheduled", "hidden"] as const;

/** Who made and last changed a row, when it was moved to the trash, and a counter that stops two editors overwriting each other. */
const audited = () => ({
	createdBy: text("created_by"),
	updatedBy: text("updated_by"),
	deletedAt: text("deleted_at"),
	deletedBy: text("deleted_by"),
	version: integer("version").notNull().default(1),
});

// ---------------------------------------------------------------- users (referenced by media and the log)

/** A role an admin can give people; the four system roles are made by the seed (scripts/seed-admin.ts). */
export const role = sqliteTable("role", {
	id: text("id").primaryKey(),
	name: text("name").notNull().unique(),
	description: text("description").notNull().default(""),
	/** A system role cannot be deleted. */
	isSystem: boolean("is_system").notNull().default(false),
	createdAt: text("created_at"),
	updatedAt: text("updated_at"),
	deletedAt: text("deleted_at"),
});

/** What a role may do: one row per module and action; `scope` "own" limits update and delete to what the person created. */
export const rolePermission = sqliteTable(
	"role_permission",
	{
		roleId: text("role_id")
			.notNull()
			.references(() => role.id, { onDelete: "cascade" }),
		module: text("module").notNull(),
		action: text("action").notNull(),
		scope: text("scope", { enum: ["all", "own"] })
			.notNull()
			.default("all"),
	},
	(table) => [primaryKey({ columns: [table.roleId, table.module, table.action] })],
);

export const user = sqliteTable("user", {
	id: text("id").primaryKey(),
	email: text("email").notNull().unique(),
	name: text("name").notNull().default(""),
	/** The old fixed role; kept so old rows read, no longer used to decide anything (see `roleId`). */
	role: text("role", { enum: ["super_admin", "editor", "coordinator", "viewer"] })
		.notNull()
		.default("viewer"),
	active: boolean("active").notNull().default(true),
	lastLoginAt: text("last_login_at"),
	/** Argon2id, PHC string. Null: the account cannot sign in with a password yet. */
	passwordHash: text("password_hash"),
	passwordChangedAt: text("password_changed_at"),
	mustChangePassword: boolean("must_change_password").notNull().default(false),
	roleId: text("role_id").references(() => role.id),
	lockedAt: text("locked_at"),
	lockedReason: text("locked_reason"),
	failedLogins: integer("failed_logins").notNull().default(0),
	avatarMediaId: text("avatar_media_id"),
	createdAt: text("created_at"),
	updatedAt: text("updated_at"),
	deletedAt: text("deleted_at"),
	deletedBy: text("deleted_by"),
});

/** A sign-in. The access token names it by `id`; every request checks the row, so ending it takes effect at once. */
export const session = sqliteTable(
	"session",
	{
		id: text("id").primaryKey(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		/** SHA-256 of the refresh token; the token itself is only ever in the person's cookie. */
		refreshHash: text("refresh_hash").unique(),
		/** The token before the last refresh, still accepted for a short while (two tabs refreshing together). */
		prevRefreshHash: text("prev_refresh_hash"),
		rotatedAt: text("rotated_at"),
		createdAt: text("created_at").notNull(),
		lastUsedAt: text("last_used_at").notNull(),
		expiresAt: text("expires_at").notNull(),
		revokedAt: text("revoked_at"),
		ip: text("ip").notNull().default(""),
		userAgent: text("user_agent").notNull().default(""),
		/** False while the person has given the password but not yet the 2FA code. */
		mfaPassed: boolean("mfa_passed").notNull().default(false),
		/** Wrong 2FA codes given on this session. */
		mfaFailures: integer("mfa_failures").notNull().default(0),
	},
	(table) => [index("session_user").on(table.userId, table.revokedAt)],
);

export const passwordReset = sqliteTable(
	"password_reset",
	{
		id: text("id").primaryKey(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		/** SHA-256 of the token mailed to the person. */
		tokenHash: text("token_hash").notNull().unique(),
		createdAt: text("created_at").notNull(),
		expiresAt: text("expires_at").notNull(),
		usedAt: text("used_at"),
		requestedIp: text("requested_ip").notNull().default(""),
	},
	(table) => [index("password_reset_user").on(table.userId)],
);

export const userTotp = sqliteTable("user_totp", {
	userId: text("user_id")
		.primaryKey()
		.references(() => user.id, { onDelete: "cascade" }),
	/** The shared secret, encrypted with ADMIN_ENC_KEY. */
	secretEnc: text("secret_enc").notNull(),
	/** Null until the person has typed a first valid code. */
	enabledAt: text("enabled_at"),
	/** SHA-256 of the one-time recovery codes. */
	recoveryHashes: json<string[]>("recovery_hashes").notNull().default(EMPTY_LIST),
	/** The last 30-second step accepted, so a code cannot be used twice. */
	lastUsedStep: integer("last_used_step").notNull().default(0),
});

/** Counters that slow down guessing: sign-in, 2FA codes, password-reset requests. */
export const authThrottle = sqliteTable("auth_throttle", {
	key: text("key").primaryKey(),
	windowStart: text("window_start").notNull(),
	count: integer("count").notNull().default(0),
	lockedUntil: text("locked_until"),
});

// ---------------------------------------------------------------- pictures

/** A folder of the media library; a tree, three levels deep at most (the admin checks). */
export const mediaFolder = sqliteTable(
	"media_folder",
	{
		id: text("id").primaryKey(),
		parentId: text("parent_id"),
		name: text("name").notNull(),
		slug: text("slug").notNull(),
		position: position(),
		createdAt: text("created_at"),
	},
	(table) => [index("media_folder_parent").on(table.parentId, table.position)],
);

export const media = sqliteTable(
	"media",
	{
		/** A hash of the address the picture came from, so importing it again finds the same row. */
		id: text("id").primaryKey(),
		/** The object key of a file on B2 (and of its copy in R2); `null` for a file that is elsewhere. */
		r2Key: text("r2_key"),
		/** The address of a file that is not on B2 (a WordPress upload); `null` when `r2_key` says where it is. */
		url: text("url"),
		folder: text("folder").notNull().default(""),
		filename: text("filename").notNull().default(""),
		mime: text("mime"),
		width: integer("width"),
		height: integer("height"),
		sizeBytes: integer("size_bytes"),
		alt: text("alt").notNull().default(""),
		caption: text("caption").notNull().default(""),
		uploadedBy: text("uploaded_by").references(() => user.id),
		createdAt: text("created_at"),
		/** The library folder; null for what was imported from the old admin (it keeps its text `folder`). */
		folderId: text("folder_id").references(() => mediaFolder.id),
		title: text("title").notNull().default(""),
		/** Goes up by one each time the file is replaced; the file's path carries it, so a new picture is a new address. */
		version: integer("version").notNull().default(1),
		originalFilename: text("original_filename").notNull().default(""),
		/** SHA-256 of the file as stored, to spot a picture uploaded twice. */
		checksum: text("checksum"),
		updatedAt: text("updated_at"),
		updatedBy: text("updated_by"),
		deletedAt: text("deleted_at"),
		deletedBy: text("deleted_by"),
		/** The month of the picture: "YYYY-MM", or "YYYY-MMN" for a leap lunar month ("2025-06N"). NULL: nobody knows it. */
		photoMonth: text("photo_month"),
		/** ★ "ảnh đẹp": one mark for the whole team, not one per person. */
		starred: boolean("starred").notNull().default(false),
	},
	(table) => [
		index("media_r2_key").on(table.r2Key),
		index("media_folder_id").on(table.folderId),
		index("media_created").on(table.createdAt),
		index("media_deleted").on(table.deletedAt),
		index("media_photo_month").on(table.photoMonth, table.id),
		check("media_has_place", sql`${table.r2Key} is not null or ${table.url} is not null`),
	],
);

/** A crop of a picture for one frame shape: where it was cut (in % of the picture) and the cut file. */
export const mediaCrop = sqliteTable(
	"media_crop",
	{
		mediaId: text("media_id")
			.notNull()
			.references(() => media.id, { onDelete: "cascade" }),
		/** "16:9", "4:3", "3:4", "16:10" or "1:1". */
		ratio: text("ratio").notNull(),
		x: real("x").notNull(),
		y: real("y").notNull(),
		width: real("width").notNull(),
		height: real("height").notNull(),
		/** The cut file's key, in the same form as `media.r2_key`. */
		r2Key: text("r2_key").notNull(),
		updatedAt: text("updated_at"),
	},
	(table) => [primaryKey({ columns: [table.mediaId, table.ratio] })],
);

/** Where a picture is used: one row per place. Kept up to date whenever the thing that uses it is saved. */
export const mediaUsage = sqliteTable(
	"media_usage",
	{
		mediaId: text("media_id")
			.notNull()
			.references(() => media.id, { onDelete: "cascade" }),
		entityType: text("entity_type").notNull(),
		entityId: text("entity_id").notNull(),
		field: text("field").notNull(),
	},
	(table) => [
		primaryKey({ columns: [table.mediaId, table.entityType, table.entityId, table.field] }),
		index("media_usage_entity").on(table.entityType, table.entityId),
	],
);

export const album = sqliteTable("album", {
	id: text("id").primaryKey(),
	title: text("title").notNull().default(""),
});

export const albumItem = sqliteTable(
	"album_item",
	{
		albumId: text("album_id")
			.notNull()
			.references(() => album.id, { onDelete: "cascade" }),
		position: integer("position").notNull(),
		mediaId: text("media_id")
			.notNull()
			.references(() => media.id),
		title: text("title").notNull().default(""),
		caption: text("caption").notNull().default(""),
	},
	(table) => [primaryKey({ columns: [table.albumId, table.position] })],
);

// ---------------------------------------------------------------- shared lists

/** Every named group the content falls into: a post's category, an article's group, an assembly of statues. */
export const category = sqliteTable(
	"category",
	{
		/** `${kind}:${section}:${slug}` (section is empty where the kind has one list only). */
		id: text("id").primaryKey(),
		/** "post", "tong-chi", "about", "event", "assembly". */
		kind: text("kind").notNull(),
		/** The part of the site a post category belongs to ("dong-chay-hoang-phap"); empty for the other kinds. */
		section: text("section").notNull().default(""),
		slug: text("slug").notNull(),
		name: text("name").notNull(),
		position: position(),
		colorToken: text("color_token"),
		parentId: text("parent_id"),
		description: text("description").notNull().default(""),
		/** "none", "library" (a name from the icon library), "svg" (cleaned SVG text), "image" (a media picture or a site path). */
		iconType: text("icon_type", { enum: ["none", "library", "svg", "image"] }).notNull().default("none"),
		iconName: text("icon_name").notNull().default(""),
		iconSvg: text("icon_svg").notNull().default(""),
		iconMediaId: text("icon_media_id").references(() => media.id),
		/** A site path, for the icons that ship with the site (/brand/icons/…). */
		iconUrl: text("icon_url").notNull().default(""),
		iconColor: text("icon_color").notNull().default(""),
		/** How the section looks: "tin-tuc", "thu-vien-bao-tuong", "trang-tinh", "lich", "tong-chi". */
		template: text("template").notNull().default(""),
		visible: boolean("visible").notNull().default(true),
		seoTitle: text("seo_title"),
		seoDescription: text("seo_description"),
		ogMediaId: text("og_media_id").references(() => media.id),
		updatedAt: text("updated_at"),
		updatedBy: text("updated_by"),
		deletedAt: text("deleted_at"),
		deletedBy: text("deleted_by"),
	},
	(table) => [index("category_kind").on(table.kind, table.section)],
);

// ---------------------------------------------------------------- posts

/** Bộ bài (Trí Tuệ Phật Pháp): a run of posts shown as one item ("Giảng Giải Kinh Dược Sư", phần I-IV). A post belongs to at most one. */
export const series = sqliteTable(
	"series",
	{
		id: text("id").primaryKey(),
		slug: text("slug").notNull(),
		/** The section its posts live in: "tri-tue-phat-phap". */
		section: text("section").notNull(),
		title: text("title").notNull(),
		description: text("description").notNull().default(""),
		coverMediaId: text("cover_media_id").references(() => media.id),
		position: position(),
		/** "published" shows on the site; "draft" does not. */
		status: text("status").notNull().default("published"),
		createdAt: text("created_at"),
		updatedAt: text("updated_at"),
		...audited(),
	},
	(table) => [uniqueIndex("series_section_slug").on(table.section, table.slug).where(sql`${table.deletedAt} IS NULL`)],
);

export const post = sqliteTable(
	"post",
	{
		id: text("id").primaryKey(),
		/** Not unique: the old admin lets two posts share one (the second is then unreachable by its address). */
		slug: text("slug").notNull(),
		title: text("title").notNull(),
		subtitle: text("subtitle").notNull().default(""),
		/** "dong-chay-hoang-phap", "tri-tue-phat-phap", "vu-tru-phat-giao"… */
		section: text("section").notNull(),
		categoryId: text("category_id").references(() => category.id),
		author: text("author").notNull().default(""),
		/** YYYY-MM-DD. */
		publishedDate: text("published_date").notNull(),
		status: text("status", { enum: STATUS }).notNull().default("published"),
		/** The count the old admin kept inside the post; shown views are this plus the sum of `page_view`. */
		legacyViews: integer("legacy_views").notNull().default(0),
		thumbnailMediaId: text("thumbnail_media_id").references(() => media.id),
		thumbnailPosition: text("thumbnail_position").notNull().default("center 50%"),
		bannerMediaId: text("banner_media_id").references(() => media.id),
		bannerPosition: text("banner_position").notNull().default("center 50%"),
		summary: text("summary").notNull().default(""),
		intro: text("intro").notNull().default(""),
		/** Sanitised HTML. */
		contentHtml: text("content_html").notNull().default(""),
		keywords: json<{ keyword: string; title: string; description: string }[]>("keywords").notNull().default(EMPTY_LIST),
		videos: json<{ id: string; url: string }[]>("videos").notNull().default(EMPTY_LIST),
		albumId: text("album_id").references(() => album.id),
		/** The picture count the lists show (the old admin's own number; the album may hold more). */
		galleryCount: integer("gallery_count").notNull().default(0),
		seoTitle: text("seo_title"),
		seoDescription: text("seo_description"),
		createdAt: text("created_at"),
		updatedAt: text("updated_at"),
		...audited(),
		/** When a "scheduled" post goes live (ISO, UTC). */
		publishAt: text("publish_at"),
		pinned: boolean("pinned").notNull().default(false),
		ogMediaId: text("og_media_id").references(() => media.id),
		/** The editor's document (TipTap JSON); `contentHtml` is what the site shows, made from it. */
		contentJson: json<unknown>("content_json"),
		/** Fields that belong to one category (Pháp Âm: audio, Video: YouTube id, Ấn phẩm: book). */
		extra: json<Record<string, unknown>>("extra").notNull().default(EMPTY_OBJECT),
		/** Title, summary and text without accents and tags, for the admin's search. */
		searchText: text("search_text").notNull().default(""),
		/** The series (bộ) this post is a part of, and its place in it; NULL and 0 for a post on its own. */
		seriesId: text("series_id").references(() => series.id),
		seriesPosition: integer("series_position").notNull().default(0),
		/** The temple the post is about: "" not said yet, "hoa-phuc", "quynh-nhai" (src/libs/temples.ts). */
		temple: text("temple").notNull().default(""),
	},
	(table) => [
		index("post_slug").on(table.slug),
		index("post_series").on(table.seriesId, table.seriesPosition),
		index("post_section_date").on(table.section, table.publishedDate),
		index("post_category").on(table.categoryId),
	],
);

// ---------------------------------------------------------------- Tông Chỉ Tu Học

export const teachingArticle = sqliteTable(
	"teaching_article",
	{
		id: text("id").primaryKey(),
		slug: text("slug").notNull().unique(),
		title: text("title").notNull(),
		/** The title, with the subtitle where articles share one title ("Lộ Trình Tu Học: Dành cho người trẻ"). */
		name: text("name").notNull().default(""),
		subtitle: text("subtitle").notNull().default(""),
		groupId: text("group_id").references(() => category.id),
		bannerMediaId: text("banner_media_id").references(() => media.id),
		bannerPosition: text("banner_position").notNull().default("center 50%"),
		excerpt: text("excerpt").notNull().default(""),
		/** The editors' text (light Markdown); turned into HTML when a page is shown. */
		body: text("body").notNull().default(""),
		/** What the admin's editor saved, as cleaned HTML; empty for an article not saved there yet (the site then reads `body`). */
		contentHtml: text("content_html").notNull().default(""),
		author: text("author").notNull().default(""),
		authorHref: text("author_href"),
		publishedDate: text("published_date").notNull().default(""),
		legacyViews: integer("legacy_views").notNull().default(0),
		video: json<{ id: string; url: string; title: string; description: string }>("video"),
		featured: json<{ label: string; title: string; author: string; href: string | null }>("featured"),
		book: json<{ title: string; author: string; cover: string | null; description: string; href: string | null }>("book"),
		keywords: json<{ keyword: string; title: string; description: string }[]>("keywords").notNull().default(EMPTY_LIST),
		albumId: text("album_id").references(() => album.id),
		position: position(),
		status: text("status", { enum: STATUS }).notNull().default("published"),
		updatedAt: text("updated_at"),
		...audited(),
		publishAt: text("publish_at"),
		contentJson: json<unknown>("content_json"),
		seoTitle: text("seo_title"),
		seoDescription: text("seo_description"),
		ogMediaId: text("og_media_id").references(() => media.id),
		searchText: text("search_text").notNull().default(""),
	},
	(table) => [index("teaching_group").on(table.groupId, table.position)],
);

// ---------------------------------------------------------------- Giới thiệu

export const page = sqliteTable(
	"page",
	{
		id: text("id").primaryKey(),
		slug: text("slug").notNull().unique(),
		title: text("title").notNull(),
		subtitle: text("subtitle").notNull().default(""),
		/** Small label above the title: "Trụ Trì Bổn Tự". */
		kicker: text("kicker").notNull().default(""),
		groupId: text("group_id").references(() => category.id),
		bannerMediaId: text("banner_media_id").references(() => media.id),
		bannerPosition: text("banner_position").notNull().default("center 50%"),
		portraitMediaId: text("portrait_media_id").references(() => media.id),
		portraitPosition: text("portrait_position").notNull().default("center 50%"),
		overview: text("overview").notNull().default(""),
		quote: json<{ title: string; lines: string[]; author: string }>("quote"),
		contentHtml: text("content_html").notNull().default(""),
		book: json<{ title: string; author: string; cover: string | null; description: string }>("book"),
		albumId: text("album_id").references(() => album.id),
		position: position(),
		status: text("status", { enum: STATUS }).notNull().default("published"),
		updatedAt: text("updated_at"),
		...audited(),
		publishAt: text("publish_at"),
		contentJson: json<unknown>("content_json"),
		seoTitle: text("seo_title"),
		seoDescription: text("seo_description"),
		ogMediaId: text("og_media_id").references(() => media.id),
		searchText: text("search_text").notNull().default(""),
	},
	(table) => [index("page_group").on(table.groupId, table.position)],
);

export const milestone = sqliteTable(
	"milestone",
	{
		pageId: text("page_id")
			.notNull()
			.references(() => page.id, { onDelete: "cascade" }),
		position: integer("position").notNull(),
		/** A year, or a phase such as "Thời Cổ Tự". */
		label: text("label").notNull().default(""),
		title: text("title").notNull().default(""),
		description: text("description").notNull().default(""),
	},
	(table) => [primaryKey({ columns: [table.pageId, table.position] })],
);

// ---------------------------------------------------------------- Vũ Trụ Phật Giáo and Bảo Tượng

export const area = sqliteTable("area", {
	id: text("id").primaryKey(),
	slug: text("slug").notNull().unique(),
	name: text("name").notNull(),
	subtitle: text("subtitle").notNull().default(""),
	/** The temple it belongs to; the old admin is made for several. */
	temple: text("temple").notNull().default(""),
	coverMediaId: text("cover_media_id").references(() => media.id),
	coverPosition: text("cover_position").notNull().default("center 50%"),
	/** Where the editors placed the pin, in % of the map picture. */
	mapX: real("map_x"),
	mapY: real("map_y"),
	intro: text("intro").notNull().default(""),
	contentHtml: text("content_html").notNull().default(""),
	position: position(),
	/** Whether the area shows on the site (T36). */
	visible: boolean("visible").notNull().default(true),
	updatedAt: text("updated_at"),
	...audited(),
	/** Shown in the home page's "Khu vực nổi bật" slider, in `featuredPosition` order. */
	featured: boolean("featured").notNull().default(false),
	featuredPosition: integer("featured_position").notNull().default(0),
});

/** A group of statues that stand together ("Hoa Nghiêm Tam Thánh"), inside an assembly (a `category` of kind "assembly"). */
export const statueCluster = sqliteTable(
	"statue_cluster",
	{
		id: text("id").primaryKey(),
		name: text("name").notNull(),
		assemblyId: text("assembly_id").references(() => category.id),
		areaId: text("area_id").references(() => area.id),
		description: text("description").notNull().default(""),
	},
	(table) => [index("cluster_area").on(table.areaId)],
);

export const statue = sqliteTable(
	"statue",
	{
		id: text("id").primaryKey(),
		/** "TP0001"; a few have none. */
		code: text("code").notNull().default(""),
		slug: text("slug").notNull().unique(),
		name: text("name").notNull(),
		subtitle: text("subtitle").notNull().default(""),
		areaId: text("area_id").references(() => area.id),
		/** The area as the Bảo Tượng file names it ("tam_bao"), kept so a statue with no area can be told what it was. */
		areaCode: text("area_code").notNull().default(""),
		clusterId: text("cluster_id").references(() => statueCluster.id),
		assemblyId: text("assembly_id").references(() => category.id),
		/** A main statue (TƯỢNG CHÍNH); the others are works of Buddhist art. */
		isMain: boolean("is_main").notNull().default(false),
		imageMediaId: text("image_media_id").references(() => media.id),
		imagePosition: text("image_position").notNull().default("center 50%"),
		quoteText: text("quote_text"),
		quoteAuthor: text("quote_author"),
		/** The editors' text; turned into HTML when a page is shown. */
		body: text("body").notNull().default(""),
		position: position(),
		updatedAt: text("updated_at"),
		...audited(),
		/** "Ban biên tập" of the statue's article. */
		editorialBoard: text("editorial_board").notNull().default(""),
		/** Material, size, age, origin… as the editors list them. */
		specs: json<Record<string, string>>("specs").notNull().default(EMPTY_OBJECT),
		status: text("status", { enum: STATUS }).notNull().default("published"),
		seoTitle: text("seo_title"),
		seoDescription: text("seo_description"),
	},
	(table) => [index("statue_area").on(table.areaId, table.position), index("statue_code").on(table.code)],
);

/** A work of Buddhist art showing the same figure. `artStatueId` points at it when it is a statue of the collection too. */
export const artVariation = sqliteTable(
	"art_variation",
	{
		id: text("id").primaryKey(),
		statueId: text("statue_id")
			.notNull()
			.references(() => statue.id, { onDelete: "cascade" }),
		position: integer("position").notNull(),
		/** The id the old admin gave the work (a statue id when it is one of the collection, else anything). */
		variationId: text("variation_id").notNull().default(""),
		artStatueId: text("art_statue_id").references(() => statue.id),
		title: text("title").notNull().default(""),
		location: text("location").notNull().default(""),
		meaning: text("meaning").notNull().default(""),
		imageMediaId: text("image_media_id").references(() => media.id),
		imagePosition: text("image_position").notNull().default("center 50%"),
	},
	(table) => [index("art_statue").on(table.statueId, table.position)],
);

// ---------------------------------------------------------------- Danh Tăng

export const monk = sqliteTable(
	"monk",
	{
		id: text("id").primaryKey(),
		name: text("name").notNull(),
		lifespan: text("lifespan").notNull().default(""),
		/** "Miền Bắc", "Miền Trung", "Miền Nam", "Quốc tế". */
		region: text("region").notNull().default(""),
		/** "Tăng chúng" or "Ni chúng". */
		sangha: text("sangha").notNull().default(""),
		sect: text("sect").notNull().default(""),
		era: text("era").notNull().default(""),
		subEra: text("sub_era").notNull().default(""),
		avatarMediaId: text("avatar_media_id").references(() => media.id),
		dharmaQuote: text("dharma_quote").notNull().default(""),
		bio: text("bio").notNull().default(""),
		coordX: real("coord_x"),
		coordY: real("coord_y"),
		position: position(),
		updatedAt: text("updated_at"),
	},
	(table) => [index("monk_filters").on(table.region, table.sangha)],
);

// ---------------------------------------------------------------- Lịch tu học

export const calendarEvent = sqliteTable(
	"calendar_event",
	{
		id: text("id").primaryKey(),
		slug: text("slug").notNull(),
		title: text("title").notNull(),
		subtitle: text("subtitle").notNull().default(""),
		categoryId: text("category_id").references(() => category.id),
		/** YYYY-MM-DD; `endDate` equals it for a one-day event. */
		startDate: text("start_date").notNull(),
		endDate: text("end_date").notNull(),
		times: json<{ label: string; time: string }[]>("times").notNull().default(EMPTY_LIST),
		location: text("location").notNull().default(""),
		description: text("description").notNull().default(""),
		notes: text("notes").notNull().default(""),
		imageMediaId: text("image_media_id").references(() => media.id),
		imagePosition: text("image_position").notNull().default("center 50%"),
		video: json<{ id: string; url: string }>("video"),
		/** Order among events of the same dates. */
		position: position(),
		/** A rule for events that come back ("lunar:1,15 monthly"); empty for a single event. */
		recurrenceRule: text("recurrence_rule"),
		linkedPostId: text("linked_post_id").references(() => post.id),
		/** Whether people can register for it (T26, T32). */
		registrationOpen: boolean("registration_open").notNull().default(false),
		updatedAt: text("updated_at"),
		...audited(),
		/** The lunar date of the start day; filled from the solar date unless an editor typed it (`lunarManual`). */
		lunarDay: integer("lunar_day"),
		lunarMonth: integer("lunar_month"),
		lunarYear: integer("lunar_year"),
		lunarLeap: boolean("lunar_leap").notNull().default(false),
		lunarManual: boolean("lunar_manual").notNull().default(false),
		/** "closed", "open" or "full". */
		registrationStatus: text("registration_status", { enum: ["closed", "open", "full"] }).notNull().default("closed"),
		status: text("status", { enum: STATUS }).notNull().default("published"),
	},
	(table) => [index("event_dates").on(table.startDate, table.endDate)],
);

/** A ceremony held on fixed lunar days each month. */
export const featuredProgram = sqliteTable("featured_program", {
	id: text("id").primaryKey(),
	title: text("title").notNull(),
	subtitle: text("subtitle").notNull().default(""),
	summary: text("summary").notNull().default(""),
	time: text("time").notNull().default(""),
	duration: text("duration").notNull().default(""),
	location: text("location").notNull().default(""),
	imageMediaId: text("image_media_id").references(() => media.id),
	imagePosition: text("image_position").notNull().default("center 50%"),
	position: position(),
});

export const monthTheme = sqliteTable("month_theme", {
	/** 1–12. */
	month: integer("month").primaryKey(),
	title: text("title").notNull().default(""),
	posterMediaId: text("poster_media_id").references(() => media.id),
	/** Lines of the verse as HTML whose only tag is <b>. */
	lines: json<string[]>("lines").notNull().default(EMPTY_LIST),
	author: text("author").notNull().default(""),
});

/** A picture of a verse (kho pháp ngữ), for Lời Thầy dạy. */
export const quoteImage = sqliteTable("quote_image", {
	id: text("id").primaryKey(),
	title: text("title").notNull().default(""),
	mediaId: text("media_id")
		.notNull()
		.references(() => media.id),
	position: position(),
});

// ---------------------------------------------------------------- visitors

/** Views counted per day (T25): written by the site, never by the import. */
export const pageView = sqliteTable(
	"page_view",
	{
		entityType: text("entity_type").notNull(),
		entityId: text("entity_id").notNull(),
		/** YYYY-MM-DD. */
		date: text("date").notNull(),
		count: integer("count").notNull().default(0),
	},
	(table) => [primaryKey({ columns: [table.entityType, table.entityId, table.date] })],
);

/** A sign-up for a retreat (T26): written by the site, never by the import. */
export const registration = sqliteTable(
	"registration",
	{
		id: integer("id").primaryKey({ autoIncrement: true }),
		/** The code the person is given on the thank-you page. */
		code: text("code").notNull().unique(),
		eventId: text("event_id")
			.notNull()
			.references(() => calendarEvent.id),
		fullName: text("full_name").notNull(),
		dharmaName: text("dharma_name").notNull().default(""),
		phone: text("phone").notNull(),
		email: text("email").notNull().default(""),
		participants: integer("participants").notNull().default(1),
		note: text("note").notNull().default(""),
		status: text("status", { enum: ["new", "confirmed", "cancelled"] })
			.notNull()
			.default("new"),
		createdAt: text("created_at").notNull(),
		// CK-01 (migration 0013): the phone as one spelling, when the person agreed, the days promised on the form, SHA-256 of the confirmation code.
		phoneKey: text("phone_key").notNull().default(""),
		consentAt: text("consent_at"),
		retentionDays: integer("retention_days"),
		confirmHash: text("confirm_hash"),
		updatedAt: text("updated_at"),
		version: integer("version").notNull().default(1),
	},
	(table) => [
		index("registration_event").on(table.eventId, table.status),
		uniqueIndex("registration_event_phone").on(table.eventId, table.phoneKey).where(sql`${table.phoneKey} <> '' AND ${table.status} <> 'cancelled'`),
		uniqueIndex("registration_confirm").on(table.confirmHash).where(sql`${table.confirmHash} IS NOT NULL`),
	],
);

// ---------------------------------------------------------------- site settings and admin

export const setting = sqliteTable("setting", {
	key: text("key").primaryKey(),
	value: json<unknown>("value").notNull(),
});

export const notice = sqliteTable("notice", {
	id: text("id").primaryKey(),
	title: text("title").notNull(),
	body: text("body").notNull().default(""),
	/** "v1.0.0": a changed version shows the notice again to people who closed it. */
	version: text("version").notNull().default("v1.0.0"),
	active: boolean("active").notNull().default(true),
	showOnce: boolean("show_once").notNull().default(false),
	/** YYYY-MM-DD; the notice hides itself after it. */
	expiresOn: text("expires_on"),
});

export const auditLog = sqliteTable(
	"audit_log",
	{
		id: integer("id").primaryKey({ autoIncrement: true }),
		userId: text("user_id").references(() => user.id),
		action: text("action").notNull(),
		entityType: text("entity_type").notNull(),
		entityId: text("entity_id").notNull(),
		diff: json<unknown>("diff"),
		createdAt: text("created_at").notNull(),
		/** Kept even if the account is later deleted. */
		userEmail: text("user_email").notNull().default(""),
		/** The fields that changed, before and after; secrets blanked, long text cut (src/admin/audit/log.ts). */
		dataBefore: json<unknown>("data_before"),
		dataAfter: json<unknown>("data_after"),
		ip: text("ip").notNull().default(""),
		userAgent: text("user_agent").notNull().default(""),
		requestId: text("request_id").notNull().default(""),
	},
	(table) => [
		index("audit_entity").on(table.entityType, table.entityId),
		index("audit_time").on(table.createdAt),
		index("audit_user_time").on(table.userId, table.createdAt),
		index("audit_action_time").on(table.action, table.createdAt),
	],
);

export const redirect = sqliteTable("redirect", {
	fromPath: text("from_path").primaryKey(),
	toPath: text("to_path").notNull(),
	code: integer("code").notNull().default(301),
	note: text("note").notNull().default(""),
	hits: integer("hits").notNull().default(0),
	active: boolean("active").notNull().default(true),
	createdBy: text("created_by"),
	createdAt: text("created_at"),
});

// ---------------------------------------------------------------- admin: history, menus, related things, quotes

/** A copy of a row each time it is saved, so an editor can compare and go back. */
export const revision = sqliteTable(
	"revision",
	{
		id: integer("id").primaryKey({ autoIncrement: true }),
		entityType: text("entity_type").notNull(),
		entityId: text("entity_id").notNull(),
		version: integer("version").notNull(),
		/** The row and its small child rows as JSON (the editor's document, not the HTML made from it). */
		snapshot: json<unknown>("snapshot").notNull(),
		summary: text("summary").notNull().default(""),
		createdBy: text("created_by").references(() => user.id),
		createdAt: text("created_at").notNull(),
	},
	(table) => [uniqueIndex("revision_entity_version").on(table.entityType, table.entityId, table.version)],
);

/** A menu: "header", "footer" or "sidebar". */
export const menu = sqliteTable("menu", {
	id: text("id").primaryKey(),
	name: text("name").notNull(),
});

export const menuItem = sqliteTable(
	"menu_item",
	{
		id: text("id").primaryKey(),
		menuId: text("menu_id")
			.notNull()
			.references(() => menu.id),
		parentId: text("parent_id"),
		position: position(),
		label: text("label").notNull(),
		/** "category" (links to a category's page), "page" or "url". */
		linkType: text("link_type", { enum: ["category", "page", "url"] }).notNull().default("url"),
		categoryId: text("category_id").references(() => category.id),
		href: text("href").notNull().default(""),
		openNewTab: boolean("open_new_tab").notNull().default(false),
		visible: boolean("visible").notNull().default(true),
		iconType: text("icon_type", { enum: ["none", "library", "svg", "image"] }).notNull().default("none"),
		iconName: text("icon_name").notNull().default(""),
		iconSvg: text("icon_svg").notNull().default(""),
		iconMediaId: text("icon_media_id").references(() => media.id),
		iconUrl: text("icon_url").notNull().default(""),
		iconColor: text("icon_color").notNull().default(""),
		updatedAt: text("updated_at"),
		updatedBy: text("updated_by"),
		deletedAt: text("deleted_at"),
		deletedBy: text("deleted_by"),
	},
	(table) => [index("menu_item_tree").on(table.menuId, table.parentId, table.position)],
);

/** Things an editor chose to show next to a post: other posts or statues. */
export const postRelated = sqliteTable(
	"post_related",
	{
		postId: text("post_id")
			.notNull()
			.references(() => post.id, { onDelete: "cascade" }),
		/** "post" or "statue". */
		targetType: text("target_type").notNull(),
		targetId: text("target_id").notNull(),
		position: integer("position").notNull().default(0),
	},
	(table) => [primaryKey({ columns: [table.postId, table.targetType, table.targetId] })],
);

/** The pictures of a statue from several angles. */
export const statueImage = sqliteTable(
	"statue_image",
	{
		statueId: text("statue_id")
			.notNull()
			.references(() => statue.id, { onDelete: "cascade" }),
		position: integer("position").notNull(),
		mediaId: text("media_id")
			.notNull()
			.references(() => media.id),
		/** "Chính diện", "Bên trái"… */
		label: text("label").notNull().default(""),
		imagePosition: text("image_position").notNull().default("center 50%"),
	},
	(table) => [primaryKey({ columns: [table.statueId, table.position] })],
);

/** Related statues chosen by hand; when a statue has none, the site keeps picking them from its cluster and assembly. */
export const statueRelated = sqliteTable(
	"statue_related",
	{
		statueId: text("statue_id")
			.notNull()
			.references(() => statue.id, { onDelete: "cascade" }),
		relatedId: text("related_id")
			.notNull()
			.references(() => statue.id, { onDelete: "cascade" }),
		position: integer("position").notNull().default(0),
	},
	(table) => [primaryKey({ columns: [table.statueId, table.relatedId] })],
);

/** A saying shown in "Lời Thầy dạy". */
export const quote = sqliteTable("quote", {
	id: text("id").primaryKey(),
	text: text("text").notNull(),
	author: text("author").notNull().default(""),
	/** The sutra or talk it comes from. */
	source: text("source").notNull().default(""),
	sourceUrl: text("source_url").notNull().default(""),
	position: position(),
	active: boolean("active").notNull().default(true),
	createdBy: text("created_by"),
	updatedBy: text("updated_by"),
	createdAt: text("created_at"),
	updatedAt: text("updated_at"),
	deletedAt: text("deleted_at"),
	deletedBy: text("deleted_by"),
});

// ---------------------------------------------------------------- RV-33: yearly occasions (dòng sự kiện) and their holdings (kỳ)

/** Dòng sự kiện: an occasion that comes back every year ("Vu Lan"). Its holdings are `eventInstance` rows. */
export const eventSeries = sqliteTable(
	"event_series",
	{
		id: text("id").primaryKey(),
		slug: text("slug").notNull(),
		title: text("title").notNull(),
		description: text("description").notNull().default(""),
		coverMediaId: text("cover_media_id").references(() => media.id),
		position: position(),
		/** "published" shows on the site (once a holding is published); "draft" does not. */
		status: text("status", { enum: ["published", "draft"] }).notNull().default("published"),
		createdAt: text("created_at"),
		updatedAt: text("updated_at"),
		...audited(),
	},
	(table) => [uniqueIndex("event_series_slug").on(table.slug).where(sql`${table.deletedAt} IS NULL`)],
);

/**
 * Kỳ: one holding of an occasion ("Vu Lan 2026"). The document (src/libs/eventSeries/document.ts) is kept twice: the draft the editors
 * work on and the copy the public site reads. `title`, `startDate` and `endDate` follow the draft (admin lists only).
 */
export const eventInstance = sqliteTable(
	"event_instance",
	{
		id: text("id").primaryKey(),
		seriesId: text("series_id")
			.notNull()
			.references(() => eventSeries.id),
		slug: text("slug").notNull(),
		title: text("title").notNull(),
		startDate: text("start_date").notNull(),
		endDate: text("end_date").notNull(),
		status: text("status", { enum: ["draft", "published", "hidden"] }).notNull().default("draft"),
		draftJson: json<unknown>("draft_json").notNull(),
		publishedJson: json<unknown>("published_json"),
		publishedAt: text("published_at"),
		firstPublishedAt: text("first_published_at"),
		/** Part of every preview link: a new value ends the links given out before. */
		previewNonce: text("preview_nonce").notNull(),
		/** Set while somebody is publishing (ISO, UTC); one older than two minutes is a publish that died. */
		publishingAt: text("publishing_at"),
		createdAt: text("created_at"),
		updatedAt: text("updated_at"),
		...audited(),
	},
	(table) => [
		uniqueIndex("event_instance_slug").on(table.seriesId, table.slug).where(sql`${table.deletedAt} IS NULL`),
		index("event_instance_dates").on(table.seriesId, table.startDate),
	],
);

/** The calendar events and posts of a holding. `managed` = made and kept up by it; otherwise it was there already and is never written to. */
export const eventInstanceLink = sqliteTable(
	"event_instance_link",
	{
		instanceId: text("instance_id")
			.notNull()
			.references(() => eventInstance.id),
		entityType: text("entity_type", { enum: ["calendar_event", "post"] }).notNull(),
		entityId: text("entity_id").notNull(),
		role: text("role", { enum: ["event", "news", "talk", "linked"] }).notNull(),
		/** The talk (EventTalk.key) a "talk" post is made from; empty for the other roles. */
		talkKey: text("talk_key").notNull().default(""),
		managed: boolean("managed").notNull().default(false),
		/** What the holding last wrote to the record, by field: only a field that differs from it is written again. */
		synced: json<Record<string, unknown>>("synced").notNull().default(EMPTY_OBJECT),
		position: position(),
	},
	(table) => [primaryKey({ columns: [table.entityType, table.entityId] }), index("event_instance_link_instance").on(table.instanceId)],
);

// ---------------------------------------------------------------- Chủ đề (RV-30, migration 0011)

/** A topic (tag) shared by posts, statues and books. `groupName` is one of the nine groups of the temple's list; "draft" does not show on the site. */
export const topic = sqliteTable(
	"topic",
	{
		id: text("id").primaryKey(),
		slug: text("slug").notNull(),
		title: text("title").notNull(),
		groupName: text("group_name").notNull().default(""),
		description: text("description").notNull().default(""),
		/** Related words, for the search in the tag box. */
		keywords: json<string[]>("keywords").notNull().default(EMPTY_LIST),
		position: position(),
		status: text("status", { enum: ["published", "draft"] }).notNull().default("draft"),
		/** The topic this one was merged into: an old version of a post that names this one gets that one when it is restored. */
		mergedInto: text("merged_into"),
		createdAt: text("created_at"),
		updatedAt: text("updated_at"),
		...audited(),
	},
	(table) => [
		uniqueIndex("topic_slug").on(table.slug).where(sql`${table.deletedAt} IS NULL`),
		index("topic_group").on(table.groupName, table.position),
	],
);

/** What carries a topic. `entityType`: "post", "statue", "book"…; `position` is the order on the topic's page (0 = not placed by hand). */
export const topicItem = sqliteTable(
	"topic_item",
	{
		topicId: text("topic_id")
			.notNull()
			.references(() => topic.id, { onDelete: "cascade" }),
		entityType: text("entity_type").notNull(),
		entityId: text("entity_id").notNull(),
		position: position(),
	},
	(table) => [primaryKey({ columns: [table.topicId, table.entityType, table.entityId] }), index("topic_item_entity").on(table.entityType, table.entityId)],
);


// ---------------------------------------------------------------- Sách, quyển, chương (RV-24.3, migration 0012)

/** A book. The public reads `published_json` only (its table of contents included) and only while the row is published; `title` is that name. */
export const book = sqliteTable(
	"book",
	{
		id: text("id").primaryKey(),
		slug: text("slug").notNull(),
		title: text("title").notNull(),
		position: position(),
		status: text("status", { enum: ["draft", "published", "hidden"] }).notNull().default("draft"),
		draftJson: json<Record<string, unknown>>("draft_json").notNull(),
		publishedJson: json<Record<string, unknown>>("published_json"),
		publishedAt: text("published_at"),
		/** Set once: from then on the address no longer changes. */
		firstPublishedAt: text("first_published_at"),
		createdAt: text("created_at"),
		updatedAt: text("updated_at"),
		...audited(),
	},
	(table) => [uniqueIndex("book_slug").on(table.slug).where(sql`${table.deletedAt} IS NULL`)],
);

export const bookVolume = sqliteTable(
	"book_volume",
	{
		id: text("id").primaryKey(),
		bookId: text("book_id")
			.notNull()
			.references(() => book.id),
		title: text("title").notNull(),
		position: position(),
		createdAt: text("created_at"),
		updatedAt: text("updated_at"),
		...audited(),
	},
	(table) => [index("book_volume_book").on(table.bookId, table.position)],
);

/** A chapter: `body_html` is the draft, `published_html` what the public reads (copied when the book is published). */
export const bookChapter = sqliteTable(
	"book_chapter",
	{
		id: text("id").primaryKey(),
		bookId: text("book_id")
			.notNull()
			.references(() => book.id),
		volumeId: text("volume_id")
			.notNull()
			.references(() => bookVolume.id),
		slug: text("slug").notNull(),
		title: text("title").notNull(),
		position: position(),
		bodyHtml: text("body_html").notNull().default(""),
		publishedHtml: text("published_html"),
		/** Sound of the chapter: columns only, no screen yet. */
		audioUrl: text("audio_url").notNull().default(""),
		audioDuration: text("audio_duration").notNull().default(""),
		createdAt: text("created_at"),
		updatedAt: text("updated_at"),
		...audited(),
	},
	(table) => [uniqueIndex("book_chapter_slug").on(table.bookId, table.slug).where(sql`${table.deletedAt} IS NULL`), index("book_chapter_volume").on(table.volumeId, table.position)],
);

// ---------------------------------------------------------------- CK-01: course registration (migration 0013)

/** The one reminder mail of a registration: its primary key is the registration, so a second run of the job finds the row and sends nothing. */
export const registrationReminder = sqliteTable("registration_reminder", {
	registrationId: integer("registration_id")
		.primaryKey()
		.references(() => registration.id, { onDelete: "cascade" }),
	eventDate: text("event_date").notNull(),
	status: text("status", { enum: ["claimed", "sent", "failed", "unknown"] })
		.notNull()
		.default("claimed"),
	claimedAt: text("claimed_at").notNull(),
	sentAt: text("sent_at"),
	attempts: integer("attempts").notNull().default(0),
	/** The kind of failure, never the mail server's words or an address. */
	error: text("error").notNull().default(""),
});

/** One random salt a day (hashing the sender's address, signing the form); gone after two days, and with it any way back to the address. */
export const registrationSalt = sqliteTable("registration_salt", { day: text("day").primaryKey(), salt: text("salt").notNull(), createdAt: text("created_at").notNull() });

/** How many times a hashed address sent the form in an hour. */
export const registrationThrottle = sqliteTable("registration_throttle", { key: text("key").primaryKey(), day: text("day").notNull(), count: integer("count").notNull().default(0) }, (table) => [index("registration_throttle_day").on(table.day)]);

// ---------------------------------------------------------------- Đồng bộ YouTube (RV-20, migration 0014)

/** Every video the sync has met, one row each: the primary key is what keeps two runs from making two drafts. The drafts are ordinary posts. */
export const youtubeVideo = sqliteTable(
	"youtube_video",
	{
		videoId: text("video_id").primaryKey(),
		title: text("title").notNull().default(""),
		description: text("description").notNull().default(""),
		publishedAt: text("published_at"),
		isShort: boolean("is_short").notNull().default(false),
		/** draft: a draft was made from it; existing: an older post holds it; short: a Short that was left out; error: tried again next run. */
		status: text("status", { enum: ["draft", "existing", "short", "error"] }).notNull(),
		postId: text("post_id"),
		coverMediaId: text("cover_media_id"),
		coverError: text("cover_error").notNull().default(""),
		error: text("error").notNull().default(""),
		hashtags: json<string[]>("hashtags").notNull().default(EMPTY_LIST),
		playlists: json<{ id: string; title: string }[]>("playlists").notNull().default(EMPTY_LIST),
		/** When somebody chose from (or passed over) the suggestions. */
		reviewedAt: text("reviewed_at"),
		reviewedBy: text("reviewed_by"),
		runId: text("run_id"),
		createdAt: text("created_at").notNull(),
		updatedAt: text("updated_at").notNull(),
	},
	(table) => [index("youtube_video_status").on(table.status, table.publishedAt), index("youtube_video_post").on(table.postId)],
);

/** The runs of the sync. The partial unique index lets one row be "running": it is the lock, given up at `expiresAt`. */
export const youtubeRun = sqliteTable(
	"youtube_run",
	{
		id: text("id").primaryKey(),
		mode: text("mode", { enum: ["manual", "auto"] }).notNull(),
		status: text("status", { enum: ["running", "ok", "partial", "error", "stopped"] }).notNull(),
		found: integer("found").notNull().default(0),
		created: integer("created").notNull().default(0),
		existing: integer("existing").notNull().default(0),
		skipped: integer("skipped").notNull().default(0),
		failed: integer("failed").notNull().default(0),
		message: text("message").notNull().default(""),
		startedAt: text("started_at").notNull(),
		expiresAt: text("expires_at").notNull(),
		finishedAt: text("finished_at"),
		userId: text("user_id"),
	},
	(table) => [uniqueIndex("youtube_run_one").on(table.status).where(sql`${table.status} = 'running'`), index("youtube_run_started").on(table.startedAt)],
);

// ------------------------------------------------------------------ bản dịch (RV-13)

/**
 * One item in one language (en, zh, ja, bo). "draft" is what the translators work on and never leaves the admin; "approved" is the copy a
 * reviewer let out, the only column the public site reads. The hashes say which source text each was made from.
 */
export const translation = sqliteTable(
	"translation",
	{
		id: text("id").primaryKey(),
		kind: text("kind", { enum: ["interface", "page", "post"] }).notNull(),
		refId: text("ref_id").notNull(),
		lang: text("lang", { enum: ["en", "zh", "ja", "bo"] }).notNull(),
		draft: json<unknown>("draft").notNull(),
		approved: json<unknown>("approved"),
		status: text("status", { enum: ["draft", "approved"] }).notNull().default("draft"),
		sourceHash: text("source_hash").notNull().default(""),
		approvedSourceHash: text("approved_source_hash"),
		/** The accounts that wrote the draft since the last approval (JSON list): none of them may approve Tibetan alone. */
		translators: text("translators").notNull().default("[]"),
		translatedBy: text("translated_by"),
		translatedAt: text("translated_at"),
		approvedBy: text("approved_by"),
		approvedAt: text("approved_at"),
		/** The person outside the admin who read the translation, when the approver confirmed on their word. */
		externalReviewer: text("external_reviewer").notNull().default(""),
		createdAt: text("created_at"),
		updatedAt: text("updated_at"),
		createdBy: text("created_by"),
		updatedBy: text("updated_by"),
		version: integer("version").notNull().default(1),
	},
	(table) => [uniqueIndex("translation_item").on(table.kind, table.refId, table.lang)],
);

/** Bảng thuật ngữ: one Vietnamese term with its agreed rendering in each language. */
export const translationTerm = sqliteTable(
	"translation_term",
	{
		id: text("id").primaryKey(),
		vi: text("vi").notNull(),
		en: text("en").notNull().default(""),
		zh: text("zh").notNull().default(""),
		ja: text("ja").notNull().default(""),
		bo: text("bo").notNull().default(""),
		note: text("note").notNull().default(""),
		reviewer: text("reviewer").notNull().default(""),
		createdAt: text("created_at"),
		updatedAt: text("updated_at"),
		createdBy: text("created_by"),
		updatedBy: text("updated_by"),
		version: integer("version").notNull().default(1),
	},
	(table) => [uniqueIndex("translation_term_vi").on(table.vi)],
);

// ------------------------------------------------------------------ trợ lý hỏi đáp (RV-03.5)

/** Questions the public site's assistant answered, by UTC day. The public site counts up, the admin only reads. */
export const assistantUsage = sqliteTable("assistant_usage", {
	day: text("day").primaryKey(),
	asked: integer("asked").notNull().default(0),
});

// ------------------------------------------------------------------ đồng bộ Fanpage (RV-20.8, migration 0018)

/** Every #web post of the Page the sync has met, one row each: the primary key is what keeps two runs from making two drafts. The drafts are ordinary posts. */
export const facebookPost = sqliteTable(
	"facebook_post",
	{
		fbId: text("fb_id").primaryKey(),
		title: text("title").notNull().default(""),
		permalink: text("permalink").notNull().default(""),
		publishedAt: text("published_at"),
		/** draft: a draft was made from it; existing: an older post links to it; error: tried again next run. */
		status: text("status", { enum: ["draft", "existing", "error"] }).notNull(),
		postId: text("post_id"),
		/** The library pictures of the draft, in order; `isNew` for those this sync put there. */
		media: json<{ id: string; isNew: boolean }[]>("media").notNull().default(EMPTY_LIST),
		/** The draft is there, its picture gallery not yet: the next run finishes it. */
		galleryPending: boolean("gallery_pending").notNull().default(false),
		imageError: text("image_error").notNull().default(""),
		error: text("error").notNull().default(""),
		runId: text("run_id"),
		createdAt: text("created_at").notNull(),
		updatedAt: text("updated_at").notNull(),
	},
	(table) => [index("facebook_post_status").on(table.status, table.publishedAt), index("facebook_post_post").on(table.postId)],
);

/** The runs of the sync. The partial unique index lets one row be "running": it is the lock, given up at `expiresAt`. */
export const facebookRun = sqliteTable(
	"facebook_run",
	{
		id: text("id").primaryKey(),
		mode: text("mode", { enum: ["manual", "auto"] }).notNull(),
		status: text("status", { enum: ["running", "ok", "partial", "error", "stopped"] }).notNull(),
		/** token, permission: Facebook refused the token, and the screen warns until a run goes well or a new token is put in. */
		reason: text("reason").notNull().default(""),
		/** Posts read; `found` is how many of them carry #web. */
		scanned: integer("scanned").notNull().default(0),
		found: integer("found").notNull().default(0),
		created: integer("created").notNull().default(0),
		existing: integer("existing").notNull().default(0),
		failed: integer("failed").notNull().default(0),
		message: text("message").notNull().default(""),
		startedAt: text("started_at").notNull(),
		expiresAt: text("expires_at").notNull(),
		finishedAt: text("finished_at"),
		userId: text("user_id"),
	},
	(table) => [uniqueIndex("facebook_run_one").on(table.status).where(sql`${table.status} = 'running'`), index("facebook_run_started").on(table.startedAt)],
);
