// Bảng thuật ngữ (RV-13.1): the agreed rendering of each Vietnamese term. The temple fills it in; it starts empty and nothing on the public
// site reads it. "Người duyệt" is the name of the person who settled the term.
import type { AuthContext, Authed } from "../auth/service";
import { num, text, type Row } from "../db";
import { ApiError, notFound } from "../http/errors";
import { likeWord } from "../http/paging";
import { newId } from "../ids";
import { revisionStatement } from "../revision";
import { audit, diffOf, stamp } from "../special/common";

const FIELDS = ["vi", "en", "zh", "ja", "bo", "note", "reviewer"] as const;
export type TermInput = Record<(typeof FIELDS)[number], string>;
export type Term = TermInput & { id: string; version: number };

const termOf = (row: Row): Term => ({ ...(Object.fromEntries(FIELDS.map((name) => [name, text(row[name])])) as TermInput), id: text(row.id), version: num(row.version) || 1 });

const conflict = () => new ApiError(409, "conflict", "Người khác vừa sửa thuật ngữ này. Hãy tải lại trang rồi sửa tiếp.");
function writeError(error: unknown): never {
	const message = error instanceof Error ? error.message : String(error);
	if (/UNIQUE constraint failed: translation_term\.vi/i.test(message)) throw new ApiError(409, "term_taken", "Thuật ngữ này đã có trong bảng.", { vi: "Thuật ngữ này đã có trong bảng." });
	if (/NOT NULL constraint failed: translation_term\.version|UNIQUE constraint failed: revision\./i.test(message)) throw conflict();
	throw error;
}

export async function listTerms(ctx: AuthContext, word = ""): Promise<Term[]> {
	const like = likeWord(word.trim());
	const { results } = await (word.trim()
		? ctx.db.prepare(`SELECT * FROM translation_term WHERE ${FIELDS.slice(0, 6).map((name) => `${name} LIKE ? ESCAPE '\\'`).join(" OR ")} ORDER BY vi LIMIT 1000`).bind(...FIELDS.slice(0, 6).map(() => like))
		: ctx.db.prepare("SELECT * FROM translation_term ORDER BY vi LIMIT 1000")
	).all();
	return results.map(termOf);
}

const findTerm = async (ctx: AuthContext, id: string): Promise<Term> => {
	const row = await ctx.db.prepare("SELECT * FROM translation_term WHERE id = ?").bind(id).first();
	if (!row) throw notFound("Thuật ngữ");
	return termOf(row);
};

export async function createTerm(ctx: AuthContext, by: Authed, input: TermInput): Promise<Term> {
	const id = newId("thuat-ngu", ctx.now().getTime());
	const now = stamp(ctx);
	try {
		await ctx.db.batch([
			ctx.db.prepare(`INSERT INTO translation_term (id, ${FIELDS.join(", ")}, created_by, created_at, updated_by, updated_at, version) VALUES (?, ${FIELDS.map(() => "?").join(", ")}, ?, ?, ?, ?, 1)`).bind(id, ...FIELDS.map((name) => input[name]), by.user.id, now, by.user.id, now),
			revisionStatement(ctx, by, "translation_term", id, 1, { id, ...input }, "Thêm thuật ngữ"),
			audit(ctx, by, { action: "translation_term.create", entityType: "translation_term", entityId: id, after: input }),
		]);
	} catch (error) {
		writeError(error);
	}
	return findTerm(ctx, id);
}

export async function updateTerm(ctx: AuthContext, by: Authed, id: string, version: number, input: TermInput): Promise<Term> {
	const before = await findTerm(ctx, id);
	if (before.version !== version) throw conflict();
	try {
		await ctx.db.batch([
			ctx.db.prepare(`UPDATE translation_term SET version = CASE WHEN version = ? THEN version + 1 END, ${FIELDS.map((name) => `${name} = ?`).join(", ")}, updated_by = ?, updated_at = ? WHERE id = ?`).bind(version, ...FIELDS.map((name) => input[name]), by.user.id, stamp(ctx), id),
			revisionStatement(ctx, by, "translation_term", id, version + 1, { id, ...input }, "Sửa thuật ngữ"),
			audit(ctx, by, { action: "translation_term.update", entityType: "translation_term", entityId: id, before: diffOf(before, input, "before"), after: diffOf(before, input, "after") }),
		]);
	} catch (error) {
		writeError(error);
	}
	return findTerm(ctx, id);
}

/** Removed for good (a term is a line of a list, not an article); its revisions and the audit entry keep what it said. */
export async function deleteTerm(ctx: AuthContext, by: Authed, id: string): Promise<void> {
	const before = await findTerm(ctx, id);
	await ctx.db.batch([ctx.db.prepare("DELETE FROM translation_term WHERE id = ?").bind(id), audit(ctx, by, { action: "translation_term.delete", entityType: "translation_term", entityId: id, before })]);
}
