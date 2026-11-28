// /tri-tue: the blocks of the page Trí Tuệ Phật Pháp, with drafts. "pin-options" comes before ":block".
import { z } from "zod";
import { signPreview } from "../content/preview";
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
		// One signed code for the whole page (not tied to a post): V3 checks it with the same algorithm and then shows the drafts.
		method: "POST",
		path: "tri-tue/preview-token",
		needs: { module: "pageTriTue", action: "update" },
		handler: async (call) => {
			const { token, expiresAt } = await signPreview({ kind: "tri-tue", id: "trang", version: 0 }, call.ctx.env.ADMIN_JWT_SECRET, call.ctx.now());
			return { token, expiresAt, path: `/tri-tue-phat-phap?xem-thu=${encodeURIComponent(token)}` };
		},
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
