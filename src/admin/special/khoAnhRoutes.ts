// /kho-anh: the two blocks of the page Kho Ảnh Tư Liệu, with drafts.
import { z } from "zod";
import { registerRoutes } from "../http/api";
import { forbidden } from "../http/errors";
import { can } from "../rbac/check";
import { discardKhoAnhDraft, getKhoAnh, publishKhoAnhDraft, saveKhoAnhBlock } from "./khoAnh";

registerRoutes(
	{ method: "GET", path: "kho-anh", needs: { module: "pageKhoAnh", action: "view" }, handler: async (call) => getKhoAnh(call.ctx) },
	{
		method: "PUT",
		path: "kho-anh/:block",
		needs: { module: "pageKhoAnh", action: "update" },
		handler: async (call) => {
			const input = await call.body(z.object({ value: z.unknown(), publish: z.boolean().optional() }));
			const publish = input.publish === true;
			if (publish && !can(call.authed!.permissions, "pageKhoAnh", "publish")) throw forbidden();
			return saveKhoAnhBlock(call.ctx, call.authed!, call.params.block, input.value, publish);
		},
	},
	{ method: "POST", path: "kho-anh/:block/publish", needs: { module: "pageKhoAnh", action: "publish" }, handler: async (call) => publishKhoAnhDraft(call.ctx, call.authed!, call.params.block) },
	{ method: "DELETE", path: "kho-anh/:block/draft", needs: { module: "pageKhoAnh", action: "update" }, handler: async (call) => discardKhoAnhDraft(call.ctx, call.authed!, call.params.block) },
);
