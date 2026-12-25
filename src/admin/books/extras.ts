// Two small things of the screen Sách: the PDF of a book (a file in R2, no table) and the reader groups of the five old books (a setting).
import type { AuthContext, Authed } from "../auth/service";
import { reserve } from "../auth/throttle";
import type { AudioBucket } from "../content/audioStore";
import { text, type AdminStmt } from "../db";
import { ApiError } from "../http/errors";
import { slugify } from "../slug";
import { audit } from "../special/common";
import { OLD_BOOKS, OLD_GROUPS_KEY, readOldGroups, type BookPdf, type ReaderGroup } from "../../libs/books/document";
import type { OldGroups } from "./types";

// ------------------------------------------------------------------ PDF

/** One request, read into memory: the Worker has 128 MB, so this stays small. */
export const MAX_PDF_BYTES = 24 * 1024 * 1024;
export const PDF_TOO_BIG = "Tệp PDF lớn hơn 24 MB. Hãy nén lại rồi tải lên.";
const PDFS_PER_HOUR = 20;

/** A PDF says so in its first bytes and ends with "%%EOF" (a little may follow it); a file cut off on the way has no end. */
export function isPdf(bytes: Uint8Array): boolean {
	const ascii = (part: Uint8Array) => String.fromCharCode(...part);
	return bytes.length > 64 && ascii(bytes.slice(0, 5)) === "%PDF-" && ascii(bytes.slice(-1024)).includes("%%EOF");
}

/** Stores the file under "sach/"; it belongs to a book once the book is saved with it, and to the site once that is published with "Cho tải PDF". */
export async function uploadPdf(ctx: AuthContext, by: Authed, bucket: AudioBucket, input: { bytes: Uint8Array; filename: string }): Promise<BookPdf> {
	if (input.bytes.length > MAX_PDF_BYTES) throw new ApiError(413, "too_large", PDF_TOO_BIG);
	if (!isPdf(input.bytes)) throw new ApiError(415, "unsupported_file", "Tệp này không phải PDF còn nguyên vẹn.", { file: "Chỉ nhận tệp PDF." });
	const turn = await reserve(ctx.db, `book-pdf:${by.user.id}`, ctx.now(), PDFS_PER_HOUR, 3_600_000);
	if (!turn.ok) throw new ApiError(429, "too_many_uploads", "Bạn tải tệp quá nhiều lần. Hãy thử lại sau.", undefined, turn.retryAfter);
	// Drawn at random, not from the content: a second file can never be made to land on the key of one that readers already download.
	const mark = [...crypto.getRandomValues(new Uint8Array(4))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
	const now = ctx.now();
	const key = `sach/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}/${slugify(input.filename.replace(/\.pdf$/i, ""), 60) || "sach"}-${mark}.pdf`;
	const pdf = { key, name: input.filename.normalize("NFC").slice(0, 200), size: input.bytes.length };
	await bucket.put(key, input.bytes, { httpMetadata: { contentType: "application/pdf" } });
	await ctx.db.batch([audit(ctx, by, { action: "book.upload_pdf", entityType: "book_pdf", entityId: key, after: { name: pdf.name, size: pdf.size } })]);
	return pdf;
}

// ------------------------------------------------------------------ groups of the old books

const DRAFT_KEY = `${OLD_GROUPS_KEY}.draft`;
const read = async (ctx: AuthContext, key: string) => {
	const row = await ctx.db.prepare("SELECT value FROM setting WHERE key = ?").bind(key).first();
	return row ? readOldGroups(text(row.value)) : null;
};
const put = (ctx: AuthContext, key: string, value: unknown): AdminStmt => ctx.db.prepare("INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(key, JSON.stringify(value));

export async function getOldGroups(ctx: AuthContext): Promise<OldGroups> {
	const [live, draft] = await Promise.all([read(ctx, OLD_GROUPS_KEY), read(ctx, DRAFT_KEY)]);
	return { books: OLD_BOOKS.map(({ slug, title }) => ({ slug, title })), live: live ?? readOldGroups(null), draft };
}

export async function saveOldGroups(ctx: AuthContext, by: Authed, input: Record<string, ReaderGroup[]>): Promise<OldGroups> {
	const groups = readOldGroups(input);
	const { live, draft } = await getOldGroups(ctx);
	await ctx.db.batch([put(ctx, DRAFT_KEY, groups), audit(ctx, by, { action: "book_groups.update", entityType: "setting", entityId: OLD_GROUPS_KEY, before: draft ?? live, after: groups })]);
	return getOldGroups(ctx);
}

/** Puts the saved draft on the site. */
export async function publishOldGroups(ctx: AuthContext, by: Authed): Promise<OldGroups> {
	const { live, draft } = await getOldGroups(ctx);
	if (!draft) throw new ApiError(409, "no_draft", "Chưa có bản nháp nào để xuất bản.");
	await ctx.db.batch([
		put(ctx, OLD_GROUPS_KEY, draft),
		ctx.db.prepare("DELETE FROM setting WHERE key = ?").bind(DRAFT_KEY),
		audit(ctx, by, { action: "book_groups.publish", entityType: "setting", entityId: OLD_GROUPS_KEY, before: live, after: draft }),
	]);
	return getOldGroups(ctx);
}
