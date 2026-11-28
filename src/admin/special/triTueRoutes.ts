// /tri-tue: the blocks of the page Trí Tuệ Phật Pháp, with drafts. "pin-options" comes before ":block".
import { z } from "zod";
import { registerRoutes } from "../http/api";
import { forbidden } from "../http/errors";
import { can } from "../rbac/check";
import { discardDraft, getTriTue, pinOptions, publishDraft, saveBlock } from "./triTue";

registerRoutes(
	{ method: "GET", path: "tri-tue", needs: { module: "pageTriTue", action: "view" }, handler: async (call) => getTriTue(call.ctx) },
	{
		method: "GET",
		path: "tri-tue/pin-options",
		needs: { module: "pageTriTue", action: "view" },
		handler: async (call) => pinOptions(call.ctx, (call.query.get("q") ?? "").slice(0, 200), call.query.get("type") ?? "post"),
	},
	{
		method: "PUT",
		path: "tri-tue/:block",
		needs: { module: "pageTriTue", action: "update" },
		handler: async (call) => {
			const input = await call.body(z.object({ value: z.unknown(), publish: z.boolean().optional() }));
			const publish = input.publish === true;
			if (publish && !can(call.authed!.permissions, "pageTriTue", "publish")) throw forbidden();
			return saveBlock(call.ctx, call.authed!, call.params.block, input.value, publish);
		},
	},
	{ method: "POST", path: "tri-tue/:block/publish", needs: { module: "pageTriTue", action: "publish" }, handler: async (call) => publishDraft(call.ctx, call.authed!, call.params.block) },
	{ method: "DELETE", path: "tri-tue/:block/draft", needs: { module: "pageTriTue", action: "update" }, handler: async (call) => discardDraft(call.ctx, call.authed!, call.params.block) },
);
