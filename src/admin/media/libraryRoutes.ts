// What the library's filter bar offers and the change of several pictures at once. Imported first by ./routes: "media/filters" has to be
// known before "media/:id".
import { z } from "zod";
import { registerRoutes } from "../http/api";
import { MAX_BATCH, updateMediaBatch } from "./batch";
import { filterOptions } from "./filters";

const batchSchema = z
	.object({
		ids: z.array(z.string().min(1).max(80)).min(1, "Chưa chọn ảnh nào.").max(MAX_BATCH, `Mỗi lần đổi tối đa ${MAX_BATCH} ảnh.`),
		folderId: z.string().max(80).nullable().optional(),
		newFolder: z.object({ name: z.string().trim().min(1, "Nhập tên thư mục.").max(60), parentId: z.string().max(80).nullable().optional() }).optional(),
		starred: z.boolean().optional(),
	})
	.refine((input) => input.folderId !== undefined || input.newFolder || input.starred !== undefined, "Chưa chọn thay đổi nào.")
	.refine((input) => input.folderId === undefined || !input.newFolder, "Chỉ chọn một: thư mục có sẵn hoặc thư mục mới.");

registerRoutes(
	{ method: "GET", path: "media/filters", needs: { module: "media", action: "view" }, handler: async (call) => filterOptions(call.ctx, call.authed!) },
	{
		method: "POST",
		path: "media/batch",
		needs: { module: "media", action: "update" },
		own: true, // updateMediaBatch compares the owner of every picture with the caller
		handler: async (call) => updateMediaBatch(call.ctx, call.authed!, await call.body(batchSchema)),
	},
);
