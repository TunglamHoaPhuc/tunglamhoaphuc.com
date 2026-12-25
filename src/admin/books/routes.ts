// /books, /book-volumes, /book-chapters and /book-groups (RV-24.3, the screen Sách). "books/pdf" is a POST, so it never meets "books/:id".
import { z } from "zod";
import { registerRoutes, type Call } from "../http/api";
import { ApiError } from "../http/errors";
import { PDF_KEY, READER_GROUPS, type ReaderGroup } from "../../libs/books/document";
import { createBook, deleteBook, getBook, listBooks, publishBook, saveBook, unpublishBook } from "./books";
import { getOldGroups, MAX_PDF_BYTES, PDF_TOO_BIG, publishOldGroups, saveOldGroups, uploadPdf } from "./extras";
import { addChapter, addVolume, deleteChapter, deleteVolume, getChapter, renameVolume, reorder, saveChapter } from "./outline";

const str = (max: number) => z.string().trim().max(max, `Tối đa ${max} ký tự.`);
const version = z.number({ error: "Thiếu số phiên bản." }).int().min(1);
const title = (message: string) => str(300).min(1, message);
const id = z.string().min(1).max(120);
const audiences = z.array(z.enum(READER_GROUPS.map((group) => group.key) as [ReaderGroup, ...ReaderGroup[]], { error: "Nhóm độc giả không có trong danh sách." })).max(READER_GROUPS.length);

const bookUpdate = z.object({
	version,
	slug: str(160).optional(),
	meta: z.object({
		title: title("Nhập tên sách."),
		subtitle: str(300),
		author: str(200),
		description: str(4000),
		coverMediaId: str(120).nullable(),
		audiences,
		pdf: z.object({ key: z.string().regex(PDF_KEY, "Tệp PDF không hợp lệ."), name: str(200), size: z.number().int().positive().max(MAX_PDF_BYTES) }).nullable(),
		pdfAllowed: z.boolean(),
	}),
});
const versionOnly = z.object({ version });
const volumeTitle = z.object({ title: title("Nhập tên quyển.") });
const order = z.object({ version, volumes: z.array(z.object({ id, chapters: z.array(id).max(2000) })).max(200) });
const chapterUpdate = z.object({ version, title: title("Nhập tên chương."), slug: str(160).optional(), bodyHtml: z.string().max(1_000_000, "Chương quá dài. Hãy tách thành nhiều chương.") });

const needs = (action: "view" | "create" | "update" | "delete" | "publish") => ({ module: "books", action });

function bucket(call: Call) {
	if (!call.deps.audio) throw new ApiError(503, "no_storage", "Kho tệp chưa được cấu hình trên máy chủ này.");
	return call.deps.audio;
}

async function pdfOf(call: Call): Promise<{ bytes: Uint8Array; filename: string }> {
	if (!/^multipart\/form-data\b/i.test(call.request.headers.get("content-type") ?? "")) throw new ApiError(415, "multipart_required", "Cần gửi tệp dạng multipart/form-data.");
	// Refused before it is read into memory.
	if (Number(call.request.headers.get("content-length")) > MAX_PDF_BYTES + 64_000) throw new ApiError(413, "too_large", PDF_TOO_BIG);
	const form = await call.request.formData().catch(() => null);
	const file = form?.get("file");
	if (!(file instanceof File)) throw new ApiError(400, "invalid_input", "Chưa chọn tệp PDF.", { file: "Chưa chọn tệp PDF." });
	if (file.size > MAX_PDF_BYTES) throw new ApiError(413, "too_large", PDF_TOO_BIG);
	return { bytes: new Uint8Array(await file.arrayBuffer()), filename: file.name };
}

registerRoutes(
	{ method: "GET", path: "books", needs: needs("view"), handler: async (call) => ({ books: await listBooks(call.ctx) }) },
	{ method: "POST", path: "books", needs: needs("create"), handler: async (call) => createBook(call.ctx, call.authed!, await call.body(z.object({ title: title("Nhập tên sách.") }))) },
	{ method: "POST", path: "books/pdf", needs: needs("update"), handler: async (call) => uploadPdf(call.ctx, call.authed!, bucket(call), await pdfOf(call)) },
	{ method: "GET", path: "books/:id", needs: needs("view"), handler: async (call) => getBook(call.ctx, call.params.id) },
	{
		method: "PUT",
		path: "books/:id",
		needs: needs("update"),
		handler: async (call) => {
			const input = await call.body(bookUpdate);
			return saveBook(call.ctx, call.authed!, call.params.id, input.version, input.meta, input.slug);
		},
	},
	{ method: "DELETE", path: "books/:id", needs: needs("delete"), handler: async (call) => deleteBook(call.ctx, call.authed!, call.params.id) },
	{ method: "POST", path: "books/:id/publish", needs: needs("publish"), handler: async (call) => publishBook(call.ctx, call.authed!, call.params.id, (await call.body(versionOnly)).version) },
	{ method: "POST", path: "books/:id/unpublish", needs: needs("publish"), handler: async (call) => unpublishBook(call.ctx, call.authed!, call.params.id, (await call.body(versionOnly)).version) },
	{
		method: "PUT",
		path: "books/:id/order",
		needs: needs("update"),
		handler: async (call) => {
			const input = await call.body(order);
			return reorder(call.ctx, call.authed!, call.params.id, input.version, input.volumes);
		},
	},
	{ method: "POST", path: "books/:id/volumes", needs: needs("update"), handler: async (call) => addVolume(call.ctx, call.authed!, call.params.id, (await call.body(volumeTitle)).title) },
	{
		method: "PUT",
		path: "book-volumes/:id",
		needs: needs("update"),
		handler: async (call) => {
			const input = await call.body(volumeTitle.extend({ version }));
			return renameVolume(call.ctx, call.authed!, call.params.id, input.version, input.title);
		},
	},
	{ method: "DELETE", path: "book-volumes/:id", needs: needs("delete"), handler: async (call) => deleteVolume(call.ctx, call.authed!, call.params.id) },
	{ method: "POST", path: "book-volumes/:id/chapters", needs: needs("update"), handler: async (call) => addChapter(call.ctx, call.authed!, call.params.id, (await call.body(z.object({ title: title("Nhập tên chương.") }))).title) },
	{ method: "GET", path: "book-chapters/:id", needs: needs("view"), handler: async (call) => getChapter(call.ctx, call.params.id) },
	{
		method: "PUT",
		path: "book-chapters/:id",
		needs: needs("update"),
		handler: async (call) => {
			const { version: seen, ...input } = await call.body(chapterUpdate);
			return saveChapter(call.ctx, call.authed!, call.params.id, seen, input);
		},
	},
	{ method: "DELETE", path: "book-chapters/:id", needs: needs("delete"), handler: async (call) => deleteChapter(call.ctx, call.authed!, call.params.id) },
	{ method: "GET", path: "book-groups", needs: needs("view"), handler: async (call) => getOldGroups(call.ctx) },
	{ method: "PUT", path: "book-groups", needs: needs("update"), handler: async (call) => saveOldGroups(call.ctx, call.authed!, (await call.body(z.object({ books: z.record(z.string().max(120), audiences) }))).books) },
	{ method: "POST", path: "book-groups/publish", needs: needs("publish"), handler: async (call) => publishOldGroups(call.ctx, call.authed!) },
);
