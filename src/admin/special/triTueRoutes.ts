// /tri-tue: the blocks of the page Trí Tuệ Phật Pháp, with drafts. "pin-options" comes before ":block".
import { z } from "zod";
import { signPreview } from "../content/preview";
import { registerRoutes } from "../http/api";
import { ApiError, forbidden } from "../http/errors";
import { can } from "../rbac/check";
import { discardDraft, getTriTue, pinOptions, publishDraft, saveBlock } from "./triTue";

const DEFAULT_PREVIEW_ORIGIN = "https://v3.tunglamhoaphuc.com";

/** The origin that shows the preview: https, a plain host, no login, path or query; null when what is configured is not that. */
export function previewOrigin(configured: string | undefined): string | null {
	const raw = (configured ?? "").trim() || DEFAULT_PREVIEW_ORIGIN;
	let url: URL;
	try {
		url = new URL(raw);
	} catch {
		return null;
	}
	const host = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(url.hostname);
	if (url.protocol !== "https:" || !host || url.username || url.password || url.search || url.hash || url.pathname !== "/") return null;
	return url.origin;
}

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
		// Its own key (PREVIEW_SECRET): the admin's token key never leaves the admin. Without the key the preview is closed.
		method: "POST",
		path: "tri-tue/preview-token",
		needs: { module: "pageTriTue", action: "update" },
		handler: async (call) => {
			const secret = call.ctx.env.PREVIEW_SECRET;
			if (!secret) throw new ApiError(503, "preview_off", "Xem thử chưa được bật: thiếu PREVIEW_SECRET.");
			const origin = previewOrigin(call.ctx.env.PUBLIC_PREVIEW_ORIGIN);
			if (!origin) throw new ApiError(503, "preview_off", "Xem thử chưa được bật: PUBLIC_PREVIEW_ORIGIN phải là địa chỉ https hợp lệ.");
			const { token, expiresAt } = await signPreview({ kind: "tri-tue", id: "trang", version: 0 }, secret, call.ctx.now());
			return { token, expiresAt, path: `${origin}/tri-tue-phat-phap?xem-thu=${encodeURIComponent(token)}` };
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
