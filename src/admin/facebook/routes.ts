// /facebook-sync (RV-20.8).
import { z } from "zod";
import { registerRoutes } from "../http/api";
import { listResponse, pageOf } from "../http/paging";
import { saveConfig } from "./config";
import { listPosts, overview } from "./service";
import { runSync } from "./sync";

const configSchema = z.object({
	version: z.number({ error: "Thiếu số phiên bản." }).int().min(0),
	enabled: z.boolean().optional(),
	auto: z.boolean().optional(),
	pageId: z.string().max(300, "Mã Trang quá dài.").optional(),
	/** Absent or empty: keep the stored one. */
	token: z.string().max(2000, "Mã truy cập quá dài.").optional(),
});

registerRoutes(
	{ method: "GET", path: "facebook-sync", needs: { module: "facebookSync", action: "view" }, handler: async (call) => overview(call.ctx) },
	{
		method: "GET",
		path: "facebook-sync/posts",
		needs: { module: "facebookSync", action: "view" },
		handler: async (call) => {
			const page = pageOf(call.query, 20, 50);
			const { rows, total } = await listPosts(call.ctx, call.query.get("filter") ?? "", page);
			return listResponse(rows, page, total);
		},
	},
	{
		method: "PUT",
		path: "facebook-sync/config",
		needs: { module: "facebookSync", action: "update" },
		handler: async (call) => {
			const { version, ...patch } = await call.body(configSchema);
			return saveConfig(call.ctx, call.authed!, version, patch);
		},
	},
	{
		method: "POST",
		path: "facebook-sync/run",
		needs: { module: "facebookSync", action: "create" },
		handler: async (call) => {
			// `start` is asked for so that an empty request (a stray click of a script, the sweep of the permission tests) starts nothing.
			await call.body(z.object({ start: z.literal(true, { error: "Thiếu lệnh chạy." }) }));
			const run = runSync(call.ctx, call.authed!, call.deps.media, "manual");
			// The run goes on when the person leaves the page while it works.
			call.deps.defer(run.catch(() => undefined));
			return run;
		},
	},
);
