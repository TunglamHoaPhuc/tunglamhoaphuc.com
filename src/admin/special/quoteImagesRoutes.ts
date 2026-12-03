// /quote-images: the pictures of the schedule's poster slide. The new order is a PUT on the collection.
import { z } from "zod";
import { registerRoutes } from "../http/api";
import { createQuoteImage, deleteQuoteImage, listQuoteImages, MAX_QUOTE_IMAGES, MAX_TITLE, reorderQuoteImages, updateQuoteImage } from "./quoteImages";

const title = z.string().max(MAX_TITLE, `Tiêu đề tối đa ${MAX_TITLE} ký tự.`);

registerRoutes(
	{
		method: "GET",
		path: "quote-images",
		needs: { module: "quoteImages", action: "view" },
		handler: async (call) => ({ images: await listQuoteImages(call.ctx), max: MAX_QUOTE_IMAGES }),
	},
	{
		method: "POST",
		path: "quote-images",
		needs: { module: "quoteImages", action: "create" },
		handler: async (call) => createQuoteImage(call.ctx, call.authed!, await call.body(z.object({ mediaId: z.string().trim().min(1, "Chọn một ảnh.").max(80), title: title.optional() }))),
	},
	{
		method: "PUT",
		path: "quote-images",
		needs: { module: "quoteImages", action: "update" },
		handler: async (call) => ({ images: await reorderQuoteImages(call.ctx, call.authed!, (await call.body(z.object({ ids: z.array(z.string().trim().min(1).max(80)).max(MAX_QUOTE_IMAGES) }))).ids) }),
	},
	{
		method: "PATCH",
		path: "quote-images/:id",
		needs: { module: "quoteImages", action: "update" },
		handler: async (call) => updateQuoteImage(call.ctx, call.authed!, call.params.id, await call.body(z.object({ title: title.optional(), mediaId: z.string().trim().min(1).max(80).optional() }).refine((body) => body.title !== undefined || body.mediaId !== undefined, "Không có gì để sửa."))),
	},
	{
		method: "DELETE",
		path: "quote-images/:id",
		needs: { module: "quoteImages", action: "delete" },
		handler: async (call) => {
			await deleteQuoteImage(call.ctx, call.authed!, call.params.id);
		},
	},
);
