// /series (Bộ bài của Trí Tuệ Phật Pháp). "options" comes before ":id".
import { z } from "zod";
import { registerRoutes } from "../http/api";
import { createSeries, deleteSeries, getSeries, listSeries, seriesOptions, setParts, updateSeries, SERIES_STATUSES } from "./series";

const str = (max: number) => z.string().trim().max(max, `Tối đa ${max} ký tự.`);
const fields = {
	title: str(200).min(1, "Nhập tên bộ."),
	slug: str(160),
	description: str(2000),
	coverMediaId: z.string().trim().max(80).nullable(),
	status: z.enum(SERIES_STATUSES, { error: "Trạng thái không hợp lệ." }),
};
const createSchema = z.object({ title: fields.title, slug: fields.slug.optional(), description: fields.description.optional(), coverMediaId: fields.coverMediaId.optional(), status: fields.status.optional() });
const updateSchema = z.object(fields).partial().extend({ version: z.number({ error: "Thiếu số phiên bản." }).int().min(1) });
const partsSchema = z.object({ version: z.number({ error: "Thiếu số phiên bản." }).int().min(1), postIds: z.array(z.string().trim().min(1).max(120)).max(200, "Tối đa 200 phần.") });

registerRoutes(
	{ method: "GET", path: "series", needs: { module: "series", action: "view" }, handler: async (call) => ({ series: await listSeries(call.ctx, (call.query.get("q") ?? "").slice(0, 200)) }) },
	{ method: "GET", path: "series/options", needs: { module: "posts", action: "view" }, handler: async (call) => seriesOptions(call.ctx, (call.query.get("q") ?? "").slice(0, 200)) },
	{ method: "POST", path: "series", needs: { module: "series", action: "create" }, handler: async (call) => createSeries(call.ctx, call.authed!, await call.body(createSchema)) },
	{ method: "GET", path: "series/:id", needs: { module: "series", action: "view" }, handler: async (call) => getSeries(call.ctx, call.params.id) },
	{
		method: "PUT",
		path: "series/:id",
		needs: { module: "series", action: "update" },
		handler: async (call) => {
			const { version, ...patch } = await call.body(updateSchema);
			return updateSeries(call.ctx, call.authed!, call.params.id, version, patch);
		},
	},
	{
		method: "PUT",
		path: "series/:id/parts",
		needs: { module: "series", action: "update" },
		handler: async (call) => {
			const { version, postIds } = await call.body(partsSchema);
			return setParts(call.ctx, call.authed!, call.params.id, version, postIds);
		},
	},
	{
		method: "DELETE",
		path: "series/:id",
		needs: { module: "series", action: "delete" },
		handler: async (call) => {
			await deleteSeries(call.ctx, call.authed!, call.params.id);
		},
	},
);
