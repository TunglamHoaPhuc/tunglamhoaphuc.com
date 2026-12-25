// /youtube-sync (RV-20.1, RV-20.5, RV-20.6).
import { z } from "zod";
import { registerRoutes } from "../http/api";
import { listResponse, pageOf } from "../http/paging";
import { saveConfig } from "./config";
import { applySuggestions, dismissSuggestions, listVideos, overview } from "./service";
import { runSync } from "./sync";

const version = z.number({ error: "Thiếu số phiên bản." }).int().min(0);
const configSchema = z.object({
	version,
	enabled: z.boolean().optional(),
	auto: z.boolean().optional(),
	shorts: z.boolean().optional(),
	channelId: z.string().trim().min(1, "Nhập mã kênh.").max(200).optional(),
	playlists: z.array(z.string().max(300)).max(50, "Danh sách playlist quá dài.").optional(),
});
const picksSchema = z.object({
	postVersion: z.number({ error: "Thiếu số phiên bản." }).int().min(1),
	seriesId: z.string().trim().min(1).max(120).nullable(),
	seriesPosition: z.number({ error: "Nhập số thứ tự của phần." }).int().min(0).max(9999).default(0),
	topicIds: z.array(z.string().trim().min(1).max(120)).max(30, "Tối đa 30 chủ đề."),
});

registerRoutes(
	{ method: "GET", path: "youtube-sync", needs: { module: "youtubeSync", action: "view" }, handler: async (call) => overview(call.ctx) },
	{
		method: "GET",
		path: "youtube-sync/videos",
		needs: { module: "youtubeSync", action: "view" },
		handler: async (call) => {
			const page = pageOf(call.query, 20, 50);
			const { rows, total } = await listVideos(call.ctx, call.query.get("filter") ?? "", page);
			return listResponse(rows, page, total);
		},
	},
	{
		method: "PUT",
		path: "youtube-sync/config",
		needs: { module: "youtubeSync", action: "update" },
		handler: async (call) => {
			const { version: seen, ...patch } = await call.body(configSchema);
			return saveConfig(call.ctx, call.authed!, seen, patch);
		},
	},
	{
		method: "POST",
		path: "youtube-sync/run",
		needs: { module: "youtubeSync", action: "create" },
		handler: async (call) => {
			// `start` is asked for so that an empty request (a stray click of a script, the sweep of the permission tests) starts nothing.
			await call.body(z.object({ start: z.literal(true, { error: "Thiếu lệnh chạy." }) }));
			const run = runSync(call.ctx, call.authed!, call.deps.media, "manual");
			// The run goes on when the person leaves the page while it works.
			call.deps.defer(run.catch(() => undefined));
			return run;
		},
	},
	{
		method: "POST",
		path: "youtube-sync/videos/:id/apply",
		needs: { module: "youtubeSync", action: "update" },
		handler: async (call) => {
			await applySuggestions(call.ctx, call.authed!, call.params.id, await call.body(picksSchema));
		},
	},
	{
		method: "POST",
		path: "youtube-sync/videos/:id/dismiss",
		needs: { module: "youtubeSync", action: "update" },
		handler: async (call) => {
			await dismissSuggestions(call.ctx, call.authed!, call.params.id);
		},
	},
);
