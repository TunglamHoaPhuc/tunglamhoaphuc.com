// CK-01.2: /registrations. Searching is a POST so that a name or a phone number is never part of an address (server logs, browser history).
import { registerRoutes } from "../http/api";
import { configInput } from "./config";
import { exportCsv, filterInput, getConfig, options, putConfig, remove, search, searchInput, setStatus, statusInput } from "./service";

registerRoutes(
	{ method: "GET", path: "registrations/options", needs: { module: "registrations", action: "view" }, handler: async (call) => options(call.ctx) },
	{
		method: "POST",
		path: "registrations/search",
		needs: { module: "registrations", action: "view" },
		handler: async (call) => {
			const { page: number, pageSize, ...filter } = await call.body(searchInput);
			const page = { page: number, pageSize, offset: (number - 1) * pageSize };
			return { ...(await search(call.ctx, call.authed!, filter, page)), page: number, pageSize };
		},
	},
	{ method: "POST", path: "registrations/export", needs: { module: "registrations", action: "create" }, handler: async (call) => exportCsv(call.ctx, call.authed!, await call.body(filterInput)) },
	{ method: "GET", path: "registrations/settings", needs: { module: "registrations", action: "view" }, handler: async (call) => getConfig(call.ctx, call.authed!) },
	{ method: "PUT", path: "registrations/settings", needs: { module: "registrations", action: "publish" }, handler: async (call) => putConfig(call.ctx, call.authed!, await call.body(configInput)) },
	{ method: "PATCH", path: "registrations/:id", needs: { module: "registrations", action: "update" }, handler: async (call) => setStatus(call.ctx, call.authed!, call.params.id, await call.body(statusInput)) },
	{ method: "DELETE", path: "registrations/:id", needs: { module: "registrations", action: "delete" }, handler: async (call) => remove(call.ctx, call.authed!, call.params.id) },
);
