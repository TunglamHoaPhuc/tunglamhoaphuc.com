// /media/folders/tree: where the pictures sent from an article or a holding are filed (folderTree.ts). GET only looks, POST makes what is
// missing. Both ask for what sending a picture asks for; the right to make folders is looked at inside, so that nobody is stopped from sending.
import { z } from "zod";
import { registerRoutes } from "../http/api";
import { ApiError } from "../http/errors";
import { ensureFolderTree, folderTree } from "./folderTree";
import { MONTH_KEY } from "./folderTreePath";

const sourceSchema = z.object({
	month: z.string().regex(MONTH_KEY, "Tháng chưa hợp lệ."),
	name: z.string().trim().max(300),
	postId: z.string().max(120).nullable().optional(),
});

registerRoutes(
	{
		method: "GET",
		path: "media/folders/tree",
		needs: { module: "media", action: "create" },
		handler: async (call) => {
			const parsed = sourceSchema.safeParse({ month: call.query.get("month") ?? "", name: call.query.get("name") ?? "", postId: call.query.get("postId") });
			if (!parsed.success) throw new ApiError(400, "invalid_input", "Dữ liệu chưa hợp lệ.", { month: "Tháng chưa hợp lệ." });
			return folderTree(call.ctx, call.authed!, parsed.data);
		},
	},
	{
		method: "POST",
		path: "media/folders/tree",
		needs: { module: "media", action: "create" },
		handler: async (call) => ensureFolderTree(call.ctx, call.authed!, await call.body(sourceSchema)),
	},
);
