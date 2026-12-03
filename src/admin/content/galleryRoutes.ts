// /posts/:id/gallery: the picture gallery of a post (see gallery.ts).
import { z } from "zod";
import { registerRoutes } from "../http/api";
import { getGallery, MAX_GALLERY, saveGallery } from "./gallery";

const entrySchema = z.object({
	mediaId: z.string().trim().min(1, "Chọn ảnh từ thư viện.").max(80, "Mã ảnh không hợp lệ."),
	title: z.string().trim().max(200, "Tiêu đề tối đa 200 ký tự.").default(""),
	caption: z.string().trim().max(1000, "Chú thích tối đa 1000 ký tự.").default(""),
});
const saveSchema = z.object({
	version: z.number().int().min(1, "Thiếu số phiên bản của bài."),
	// The service refuses more than MAX_GALLERY with code "invalid"; this bound only stops an absurd body.
	items: z.array(entrySchema).max(MAX_GALLERY * 4, `Thư viện tối đa ${MAX_GALLERY} ảnh.`),
});

registerRoutes(
	{ method: "GET", path: "posts/:id/gallery", needs: { module: "postGallery", action: "view" }, handler: async (call) => getGallery(call.ctx, call.authed!, call.params.id) },
	{
		method: "PUT",
		path: "posts/:id/gallery",
		needs: { module: "postGallery", action: "update" },
		handler: async (call) => saveGallery(call.ctx, call.authed!, call.params.id, await call.body(saveSchema)),
	},
);
