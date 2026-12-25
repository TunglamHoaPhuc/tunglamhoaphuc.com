// RV-13.4: drafts, approval and withdrawal of translations. The rule everything here keeps: the public site reads the column `approved` and
// nothing else, and only approveTranslation() writes a value into it. Every write is one batch: the change, a revision and the audit entry.
import type { AuthContext, Authed } from "../auth/service";
import { num, text, type Row } from "../db";
import { ApiError } from "../http/errors";
import { likeWord, type Page } from "../http/paging";
import { newId } from "../ids";
import { revisionStatement } from "../revision";
import { audit, json, stamp } from "../special/common";
import { cleanHtml } from "../eventSeries/common";
import { interfaceIsComplete, isLang, LANG_NAMES, LANGS, missingStrings, textKey, type Lang } from "../../libs/translations/interface";
import { approvedCopy, articleDocSchema, emptyArticle, interfaceDocSchema, problemsOf, type ArticleDoc, type Doc, type InterfaceDoc } from "./documents";
import { searchWords } from "../content/search";
import { DRAFTS, UNSURE } from "./drafts";
import { INTERFACE_ID, interfaceItems, LIVE, POST_SECTIONS, sourceOf, type Kind, type Source } from "./source";

export type State = "none" | "draft" | "approved" | "approved-draft";
export type Person = { id: string; name: string } | null;
export type TranslationDetail = {
	kind: Kind;
	refId: string;
	lang: Lang;
	source: Source;
	doc: Doc;
	state: State;
	/** The Vietnamese original changed after the draft (or the approved copy) was made. */
	draftStale: boolean;
	approvedStale: boolean;
	problems: string[];
	/** This person may not approve on their own word: Tibetan, and they are one of the translators. */
	needsReviewer: boolean;
	translatedBy: Person;
	translatedAt: string | null;
	approvedBy: Person;
	approvedAt: string | null;
	externalReviewer: string;
	/** 0: nothing saved yet. */
	version: number;
};

const CONFLICT = "Người khác vừa sửa bản dịch này. Hãy tải lại trang rồi sửa tiếp.";
const conflict = () => new ApiError(409, "conflict", CONFLICT);
const writeError = (error: unknown): never => {
	const message = error instanceof Error ? error.message : String(error);
	if (/NOT NULL constraint failed: translation\.version|UNIQUE constraint failed: (translation\.|revision\.)/i.test(message)) throw conflict();
	throw error;
};
/** NULL when the row moved on since it was read: the column refuses it and the whole batch is undone. */
const NEXT = "version = CASE WHEN version = ? THEN version + 1 END";

const stateOf = (row: Row | null): State => (!row ? "none" : text(row.approved) ? (row.status === "approved" ? "approved" : "approved-draft") : "draft");

const findRow = (ctx: AuthContext, kind: Kind, refId: string, lang: Lang) =>
	ctx.db
		.prepare("SELECT t.*, tu.name AS translated_name, au.name AS approved_name FROM translation t LEFT JOIN user tu ON tu.id = t.translated_by LEFT JOIN user au ON au.id = t.approved_by WHERE t.kind = ? AND t.ref_id = ? AND t.lang = ?")
		.bind(kind, refId, lang)
		.first();

const person = (id: unknown, name: unknown): Person => (text(id) ? { id: text(id), name: text(name) || "(tài khoản đã xóa)" } : null);

function docOf(source: Source, row: Row | null): Doc {
	const raw = json<unknown>(row?.draft, null);
	if (source.kind === "interface") return interfaceDocSchema.safeParse(raw).data ?? { strings: {}, unsure: [] };
	return articleDocSchema.safeParse(raw).data ?? emptyArticle(source.content);
}

const translatorsOf = (row: Row | null) => json<string[]>(row?.translators, []);

function detailOf(by: Authed, kind: Kind, refId: string, lang: Lang, source: Source, row: Row | null): TranslationDetail {
	const doc = docOf(source, row);
	return {
		kind,
		refId,
		lang,
		source,
		doc,
		state: stateOf(row),
		draftStale: !!row && text(row.source_hash) !== source.hash,
		approvedStale: !!text(row?.approved) && text(row?.approved_source_hash) !== source.hash,
		problems: problemsOf(source, doc),
		needsReviewer: lang === "bo" && translatorsOf(row).includes(by.user.id),
		translatedBy: person(row?.translated_by, row?.translated_name),
		translatedAt: text(row?.translated_at) || null,
		approvedBy: person(row?.approved_by, row?.approved_name),
		approvedAt: text(row?.approved_at) || null,
		externalReviewer: text(row?.external_reviewer),
		version: num(row?.version),
	};
}

export async function getTranslation(ctx: AuthContext, by: Authed, kind: Kind, refId: string, lang: Lang): Promise<TranslationDetail> {
	const [source, row] = await Promise.all([sourceOf(ctx, kind, refId), findRow(ctx, kind, refId, lang)]);
	return detailOf(by, kind, refId, lang, source, row);
}

async function cleanDoc(ctx: AuthContext, kind: Kind, input: unknown): Promise<Doc> {
	const parsed = kind === "interface" ? interfaceDocSchema.safeParse(input) : articleDocSchema.safeParse(input);
	if (!parsed.success) {
		const fields: Record<string, string> = {};
		for (const issue of parsed.error.issues) fields[issue.path.join(".") || "_"] ??= issue.message;
		throw new ApiError(400, "invalid_input", "Dữ liệu chưa hợp lệ.", fields);
	}
	if (kind !== "interface") {
		const doc = parsed.data as ArticleDoc;
		return { ...doc, contentHtml: await cleanHtml(ctx.db, doc.contentHtml) };
	}
	const { strings, unsure } = parsed.data as InterfaceDoc;
	const kept = Object.fromEntries(Object.entries(strings).map(([key, value]) => [textKey(key), value]).filter(([key, value]) => key && value));
	return { strings: kept, unsure: [...new Set(unsure.map(textKey))].filter((key) => key in kept) };
}

/** Saves the draft. The approved copy, if there is one, stays on the site as it is. `sourceHash` is the original the translator was looking at. */
export async function saveTranslation(ctx: AuthContext, by: Authed, kind: Kind, refId: string, lang: Lang, input: { version: number; sourceHash: string; doc: unknown }, summary = "Lưu bản nháp"): Promise<TranslationDetail> {
	const [source, row] = await Promise.all([sourceOf(ctx, kind, refId), findRow(ctx, kind, refId, lang)]);
	if (num(row?.version) !== input.version) throw conflict();
	const doc = await cleanDoc(ctx, kind, input.doc);
	const now = stamp(ctx);
	const id = text(row?.id) || newId("dich", ctx.now().getTime());
	const translators = JSON.stringify([...new Set([...translatorsOf(row), by.user.id])]);
	const change = row
		? ctx.db
				.prepare(`UPDATE translation SET ${NEXT}, draft = ?, status = 'draft', source_hash = ?, translators = ?, translated_by = ?, translated_at = ?, updated_by = ?, updated_at = ? WHERE id = ?`)
				.bind(input.version, JSON.stringify(doc), input.sourceHash, translators, by.user.id, now, by.user.id, now, id)
		: ctx.db
				.prepare("INSERT INTO translation (id, kind, ref_id, lang, draft, status, source_hash, translators, translated_by, translated_at, created_by, created_at, updated_by, updated_at, version) VALUES (?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, 1)")
				.bind(id, kind, refId, lang, JSON.stringify(doc), input.sourceHash, translators, by.user.id, now, by.user.id, now, by.user.id, now);
	try {
		await ctx.db.batch([
			change,
			revisionStatement(ctx, by, "translation", id, input.version + 1, { kind, refId, lang, draft: doc }, summary),
			audit(ctx, by, { action: row ? "translation.update" : "translation.create", entityType: "translation", entityId: id, after: { kind, refId, lang, title: source.label, summary } }),
		]);
	} catch (error) {
		writeError(error);
	}
	return getTranslation(ctx, by, kind, refId, lang);
}

/** Puts the drafts written with the feature into the interface texts that are still empty; what somebody typed is kept. */
export async function loadDrafts(ctx: AuthContext, by: Authed, lang: Lang, version: number): Promise<TranslationDetail & { added: number }> {
	const drafts = lang === "bo" ? null : DRAFTS[lang];
	if (!drafts) throw new ApiError(409, "no_draft", "Tiếng Tạng không có bản nháp soạn sẵn: nhà chùa mời người biết tiếng dịch và duyệt.");
	const current = await getTranslation(ctx, by, "interface", INTERFACE_ID, lang);
	const doc = current.doc as InterfaceDoc;
	const add = interfaceItems((current.source as Extract<Source, { kind: "interface" }>).content)
		.map((item) => item.source)
		.filter((key) => !doc.strings[key] && drafts[key]);
	if (!add.length) throw new ApiError(409, "nothing_to_add", "Các chữ có bản nháp soạn sẵn đều đã được điền.");
	const next: InterfaceDoc = { strings: { ...doc.strings, ...Object.fromEntries(add.map((key) => [key, drafts[key]])) }, unsure: [...doc.unsure, ...add.filter((key) => UNSURE.has(key))] };
	const saved = await saveTranslation(ctx, by, "interface", INTERFACE_ID, lang, { version, sourceHash: current.source.hash, doc: next }, `Nạp ${add.length} chữ bản nháp soạn sẵn`);
	return { ...saved, added: add.length };
}

export type Approval = { version: number; sourceHash: string; externalReviewer?: string; confirmed?: boolean };

/** Lets the saved draft out to the public site. The only place that writes `approved`. */
export async function approveTranslation(ctx: AuthContext, by: Authed, kind: Kind, refId: string, lang: Lang, input: Approval): Promise<TranslationDetail> {
	const [source, row] = await Promise.all([sourceOf(ctx, kind, refId), findRow(ctx, kind, refId, lang)]);
	if (!row) throw new ApiError(409, "nothing_saved", "Chưa có bản nháp nào được lưu để duyệt.");
	if (num(row.version) !== input.version) throw conflict();
	if (input.sourceHash !== source.hash) throw new ApiError(409, "source_changed", "Bản gốc tiếng Việt vừa đổi. Hãy tải lại trang và đối chiếu lại trước khi duyệt.");
	const doc = docOf(source, row);
	const problems = problemsOf(source, doc);
	if (problems.length) throw new ApiError(422, "incomplete", `Chưa duyệt được. ${problems.join(" ")}`);
	const reviewer = (input.externalReviewer ?? "").normalize("NFC").trim();
	const vouched = reviewer.length >= 2 && input.confirmed === true;
	if (lang === "bo" && translatorsOf(row).includes(by.user.id) && !vouched) {
		throw new ApiError(422, "reviewer_required", "Tiếng Tạng cần một người khác với người dịch duyệt. Hãy nhờ tài khoản khác duyệt, hoặc ghi tên người đã đọc duyệt và xác nhận.", { externalReviewer: "Nhập tên người đã đọc duyệt và đánh dấu xác nhận." });
	}
	const now = stamp(ctx);
	const id = text(row.id);
	const external = vouched ? reviewer : "";
	const copy = approvedCopy(source, doc);
	try {
		await ctx.db.batch([
			ctx.db
				.prepare(`UPDATE translation SET ${NEXT}, approved = ?, approved_source_hash = ?, source_hash = ?, status = 'approved', translators = '[]', approved_by = ?, approved_at = ?, external_reviewer = ?, updated_by = ?, updated_at = ? WHERE id = ?`)
				.bind(input.version, JSON.stringify(copy), source.hash, source.hash, by.user.id, now, external, by.user.id, now, id),
			revisionStatement(ctx, by, "translation", id, input.version + 1, { kind, refId, lang, draft: doc, approved: copy }, "Duyệt"),
			audit(ctx, by, { action: "translation.approve", entityType: "translation", entityId: id, after: { kind, refId, lang, title: source.label, translatedBy: text(row.translated_by), externalReviewer: external } }),
		]);
	} catch (error) {
		writeError(error);
	}
	return getTranslation(ctx, by, kind, refId, lang);
}

/** Takes the approved copy off the public site. The draft stays, and with it who wrote it. */
export async function withdrawTranslation(ctx: AuthContext, by: Authed, kind: Kind, refId: string, lang: Lang, version: number): Promise<{ version: number }> {
	const row = await findRow(ctx, kind, refId, lang);
	if (!row || !text(row.approved)) throw new ApiError(409, "not_approved", "Bản dịch này chưa được duyệt nên không có gì để gỡ.");
	if (num(row.version) !== version) throw conflict();
	const now = stamp(ctx);
	const id = text(row.id);
	const translators = JSON.stringify([...new Set([...translatorsOf(row), text(row.translated_by)].filter(Boolean))]);
	try {
		await ctx.db.batch([
			ctx.db
				.prepare(`UPDATE translation SET ${NEXT}, approved = NULL, approved_source_hash = NULL, status = 'draft', translators = ?, approved_by = NULL, approved_at = NULL, external_reviewer = '', updated_by = ?, updated_at = ? WHERE id = ?`)
				.bind(version, translators, by.user.id, now, id),
			revisionStatement(ctx, by, "translation", id, version + 1, { kind, refId, lang, draft: json(row.draft, null) }, "Gỡ duyệt"),
			audit(ctx, by, { action: "translation.withdraw", entityType: "translation", entityId: id, before: { kind, refId, lang, approvedBy: text(row.approved_by), approvedAt: text(row.approved_at) } }),
		]);
	} catch (error) {
		writeError(error);
	}
	return { version: version + 1 };
}

// ------------------------------------------------------------------ lists

export type TranslationItem = { kind: Kind; refId: string; title: string; publicPath: string; states: Record<Lang, State> };

async function statesFor(ctx: AuthContext, kind: Kind, ids: string[]): Promise<Map<string, Record<Lang, State>>> {
	const out = new Map(ids.map((id) => [id, Object.fromEntries(LANGS.map((lang) => [lang, "none"])) as Record<Lang, State>]));
	if (!ids.length) return out;
	const { results } = await ctx.db.prepare(`SELECT ref_id, lang, status, approved IS NOT NULL AS live FROM translation WHERE kind = ? AND ref_id IN (${ids.map(() => "?").join(", ")})`).bind(kind, ...ids).all();
	for (const row of results) {
		const states = out.get(text(row.ref_id));
		if (states && isLang(row.lang)) states[row.lang] = num(row.live) ? (row.status === "approved" ? "approved" : "approved-draft") : "draft";
	}
	return out;
}

export async function listItems(ctx: AuthContext, kind: "page" | "post", word: string, page: Page): Promise<{ items: TranslationItem[]; total: number }> {
	const now = ctx.now().toISOString();
	const where = kind === "page" ? LIVE : `${LIVE} AND section IN (${POST_SECTIONS.map(() => "?").join(", ")})`;
	const values: unknown[] = kind === "page" ? [now] : [now, ...POST_SECTIONS];
	// The text kept for searching has no accents; a row without it yet is matched on its title as typed.
	const words = searchWords(word);
	const search = words.length ? ` AND ((${words.map(() => "search_text LIKE ?").join(" AND ")}) OR title LIKE ? ESCAPE '\\')` : "";
	const bound = [...values, ...words.map((item) => `%${item}%`), ...(words.length ? [likeWord(word.trim())] : [])];
	const [count, rows] = await Promise.all([
		ctx.db.prepare(`SELECT COUNT(*) AS n FROM ${kind} WHERE ${where}${search}`).bind(...bound).first(),
		ctx.db
			.prepare(kind === "page" ? `SELECT id, title, slug, 'gioi-thieu' AS section FROM page WHERE ${where}${search} ORDER BY position, id LIMIT ? OFFSET ?` : `SELECT id, title, slug, section FROM post WHERE ${where}${search} ORDER BY published_date DESC, id LIMIT ? OFFSET ?`)
			.bind(...bound, page.pageSize, page.offset)
			.all(),
	]);
	const states = await statesFor(ctx, kind, rows.results.map((row) => text(row.id)));
	return {
		total: num(count?.n),
		items: rows.results.map((row) => ({ kind, refId: text(row.id), title: text(row.title), publicPath: `/${text(row.section)}/${text(row.slug)}`, states: states.get(text(row.id))! })),
	};
}

export type LangSummary = { lang: Lang; name: string; state: State; total: number; filled: number; /** Approved, and every text of the site is in it: visitors can open the language. */ open: boolean; /** Texts that appeared after the approval. */ waiting: number; approvedPages: number; approvedPosts: number; };

/** One line for each language: how far the interface text is, and whether visitors see the language. */
export async function summary(ctx: AuthContext): Promise<LangSummary[]> {
	const source = (await sourceOf(ctx, "interface", INTERFACE_ID)) as Extract<Source, { kind: "interface" }>;
	const keys = interfaceItems(source.content).map((item) => item.source);
	const [ui, counts] = await Promise.all([
		ctx.db.prepare("SELECT * FROM translation WHERE kind = 'interface' AND ref_id = ?").bind(INTERFACE_ID).all(),
		ctx.db.prepare("SELECT kind, lang, COUNT(*) AS n FROM translation WHERE approved IS NOT NULL AND kind != 'interface' GROUP BY kind, lang").all(),
	]);
	const countOf = (kind: string, lang: Lang) => num(counts.results.find((row) => row.kind === kind && row.lang === lang)?.n);
	return LANGS.map((lang) => {
		const row = ui.results.find((item) => item.lang === lang) ?? null;
		const strings = (docOf(source, row) as InterfaceDoc).strings;
		const approved = json<{ strings?: Record<string, string> } | null>(row?.approved, null)?.strings ?? null;
		return {
			lang,
			name: LANG_NAMES[lang],
			state: stateOf(row),
			total: keys.length,
			filled: keys.length - missingStrings(keys, strings).length,
			open: !!approved && interfaceIsComplete(approved),
			waiting: approved ? missingStrings(keys, approved).length : 0,
			approvedPages: countOf("page", lang),
			approvedPosts: countOf("post", lang),
		};
	});
}
