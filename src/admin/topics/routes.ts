// /topics (Chủ đề). Fixed paths come before ":id". The tag boxes read the list under the right of the form they sit in.
import { z } from "zod";
import { registerRoutes } from "../http/api";
import { createTopic, deleteTopic, getTopic, listTopics, mergeTopic, orderItems, reorderTopics, seedTopics, topicOptions, updateTopic, MAX_KEYWORDS, TOPIC_STATUSES } from "./service";

const str = (max: number) => z.string().trim().max(max, `Tối đa ${max} ký tự.`);
const version = z.number({ error: "Thiếu số phiên bản." }).int().min(1);
const fields = {
	title: str(120).min(1, "Nhập tên chủ đề."),
	slug: str(160),
	groupName: str(120).min(1, "Chọn mảng nội dung."),
	description: str(1000),
	keywords: z.array(str(100)).max(MAX_KEYWORDS, `Tối đa ${MAX_KEYWORDS} từ khóa.`),
	status: z.enum(TOPIC_STATUSES, { error: "Trạng thái không hợp lệ." }),
};
const createSchema = z.object(fields).partial().extend({ title: fields.title, groupName: fields.groupName });
const updateSchema = z.object(fields).partial().extend({ version });
const orderSchema = z.object({ groupName: str(120), ids: z.array(z.string().trim().min(1).max(160)).max(1000) });
const itemsSchema = z.object({ version, items: z.array(z.object({ type: z.enum(["post", "statue", "book"]), id: z.string().trim().min(1).max(120) })).max(2000) });
const mergeSchema = z.object({ version, intoId: z.string().trim().min(1, "Chọn chủ đề để gộp vào.").max(160), intoVersion: version });

const view = { module: "topics", action: "view" } as const;
const update = { module: "topics", action: "update" } as const;

registerRoutes(
	{ method: "GET", path: "topics", needs: view, handler: async (call) => listTopics(call.ctx) },
	{ method: "GET", path: "topics/options", needs: { module: "posts", action: "view" }, handler: async (call) => topicOptions(call.ctx) },
	{ method: "GET", path: "topics/statue-options", needs: { module: "statues", action: "view" }, handler: async (call) => topicOptions(call.ctx) },
	{ method: "POST", path: "topics", needs: { module: "topics", action: "create" }, handler: async (call) => createTopic(call.ctx, call.authed!, await call.body(createSchema)) },
	{ method: "POST", path: "topics/seed", needs: { module: "topics", action: "create" }, handler: async (call) => seedTopics(call.ctx, call.authed!) },
	{
		method: "PUT",
		path: "topics/order",
		needs: update,
		handler: async (call) => {
			const { groupName, ids } = await call.body(orderSchema);
			return reorderTopics(call.ctx, call.authed!, groupName, ids);
		},
	},
	{ method: "GET", path: "topics/:id", needs: view, handler: async (call) => getTopic(call.ctx, call.params.id) },
	{
		method: "PUT",
		path: "topics/:id",
		needs: update,
		handler: async (call) => {
			const { version: given, ...patch } = await call.body(updateSchema);
			return updateTopic(call.ctx, call.authed!, call.params.id, given, patch);
		},
	},
	{
		method: "PUT",
		path: "topics/:id/items",
		needs: update,
		handler: async (call) => {
			const input = await call.body(itemsSchema);
			return orderItems(call.ctx, call.authed!, call.params.id, input.version, input.items);
		},
	},
	{
		// A merge moves the links and puts one topic in the trash, so it takes the right to delete.
		method: "POST",
		path: "topics/:id/merge",
		needs: { module: "topics", action: "delete" },
		handler: async (call) => {
			const input = await call.body(mergeSchema);
			return mergeTopic(call.ctx, call.authed!, call.params.id, input.version, { id: input.intoId, version: input.intoVersion });
		},
	},
	{
		method: "DELETE",
		path: "topics/:id",
		needs: { module: "topics", action: "delete" },
		handler: async (call) => {
			await deleteTopic(call.ctx, call.authed!, call.params.id);
		},
	},
);
