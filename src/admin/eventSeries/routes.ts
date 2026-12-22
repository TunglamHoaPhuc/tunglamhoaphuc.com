// /event-series and /event-instances (RV-33, Dòng sự kiện và khóa tu). "link-options" comes before ":id".
import { z } from "zod";
import { registerRoutes, type Call } from "../http/api";
import { invalid } from "../special/common";
import { eventDocSchema, isDay } from "../../libs/eventSeries/document";
import { createInstance, deleteInstance, findInstance, getInstance, linkOptions, saveDraft } from "./instances";
import { previewLink } from "./preview";
import { publishInstance, unpublishInstance } from "./publish";
import { createEventSeries, deleteEventSeries, getEventSeries, listEventSeries, updateEventSeries } from "./series";
import { MAX_AI_TRANSCRIPT, suggestPoints } from "./suggest";
import type { LinkOptions, SuggestedPoints } from "./types";

const str = (max: number) => z.string().trim().max(max, `Tối đa ${max} ký tự.`);
const version = z.number({ error: "Thiếu số phiên bản." }).int().min(1);
const day = z.string().trim().refine(isDay, "Ngày chưa hợp lệ.");
const seriesFields = { title: str(160).min(1, "Nhập tên dòng sự kiện."), slug: str(160), description: str(2000), coverMediaId: str(120).nullable() };

const seriesCreate = z.object({ title: seriesFields.title, slug: seriesFields.slug.optional(), description: seriesFields.description.optional(), coverMediaId: seriesFields.coverMediaId.optional() });
const seriesUpdate = z.object({ ...seriesFields, status: z.enum(["published", "draft"], { error: "Trạng thái không hợp lệ." }) }).partial().extend({ version });
const instanceCreate = z.object({ title: str(160).min(1, "Nhập tên kỳ."), startDate: day, endDate: day.optional(), slug: str(160).optional(), copyFrom: str(120).optional() });
const instanceUpdate = z.object({ version, slug: str(160).optional(), doc: eventDocSchema });
const versionOnly = z.object({ version });
const transcriptOnly = z.object({ transcript: z.string().trim().min(1, "Chưa có bản chép lời để gợi ý.").max(MAX_AI_TRANSCRIPT, `Trợ lý AI đọc được tối đa ${MAX_AI_TRANSCRIPT.toLocaleString("vi-VN")} ký tự mỗi lần. Hãy gửi từng phần.`) });

/** The button may send nothing at all. */
const renewOf = async (call: Call) => (/^application\/json\b/i.test(call.request.headers.get("content-type") ?? "") ? (await call.body(z.object({ renew: z.boolean().optional() }))).renew === true : false);

const needs = (action: "view" | "create" | "update" | "delete" | "publish") => ({ module: "eventSeries", action });

registerRoutes(
	{ method: "GET", path: "event-series", needs: needs("view"), handler: async (call) => ({ series: await listEventSeries(call.ctx) }) },
	{ method: "POST", path: "event-series", needs: needs("create"), handler: async (call) => createEventSeries(call.ctx, call.authed!, await call.body(seriesCreate)) },
	{ method: "GET", path: "event-series/:id", needs: needs("view"), handler: async (call) => getEventSeries(call.ctx, call.params.id) },
	{
		method: "PUT",
		path: "event-series/:id",
		needs: needs("update"),
		handler: async (call) => {
			const { version: seen, ...patch } = await call.body(seriesUpdate);
			return updateEventSeries(call.ctx, call.authed!, call.params.id, seen, patch);
		},
	},
	{ method: "DELETE", path: "event-series/:id", needs: needs("delete"), handler: async (call) => deleteEventSeries(call.ctx, call.authed!, call.params.id) },
	{ method: "POST", path: "event-series/:id/instances", needs: needs("create"), handler: async (call) => createInstance(call.ctx, call.authed!, call.params.id, await call.body(instanceCreate)) },
	{
		method: "GET",
		path: "event-instances/link-options",
		needs: needs("view"),
		handler: async (call): Promise<LinkOptions> => {
			const type = call.query.get("type");
			if (type !== "event" && type !== "post") throw invalid("type", "Loại phải là event hoặc post.");
			return { items: await linkOptions(call.ctx, type, (call.query.get("q") ?? "").slice(0, 200), (call.query.get("instance") ?? "").slice(0, 120)) };
		},
	},
	{ method: "GET", path: "event-instances/:id", needs: needs("view"), handler: async (call) => getInstance(call.ctx, call.authed!, call.params.id) },
	{
		method: "PUT",
		path: "event-instances/:id",
		needs: needs("update"),
		handler: async (call) => {
			const input = await call.body(instanceUpdate);
			return saveDraft(call.ctx, call.authed!, call.params.id, input.version, input.doc, input.slug);
		},
	},
	{ method: "POST", path: "event-instances/:id/publish", needs: needs("publish"), handler: async (call) => publishInstance(call.ctx, call.authed!, call.params.id, (await call.body(versionOnly)).version) },
	{ method: "POST", path: "event-instances/:id/unpublish", needs: needs("publish"), handler: async (call) => unpublishInstance(call.ctx, call.authed!, call.params.id, (await call.body(versionOnly)).version) },
	{ method: "POST", path: "event-instances/:id/preview-link", needs: needs("update"), handler: async (call) => previewLink(call.ctx, call.authed!, call.params.id, await renewOf(call)) },
	{
		method: "POST",
		path: "event-instances/:id/suggest-points",
		needs: needs("update"),
		handler: async (call): Promise<SuggestedPoints> => {
			const { transcript } = await call.body(transcriptOnly);
			await findInstance(call.ctx, call.params.id);
			return { points: await suggestPoints(call.ctx, call.authed!, transcript) };
		},
	},
	{ method: "DELETE", path: "event-instances/:id", needs: needs("delete"), handler: async (call) => deleteInstance(call.ctx, call.authed!, call.params.id) },
);
