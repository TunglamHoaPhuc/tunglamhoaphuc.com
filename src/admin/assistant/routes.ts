// The question assistant of the public site: /assistant/settings.
import { registerRoutes } from "../http/api";
import { assistantSchema, getAssistant, putAssistant } from "./settings";

registerRoutes(
	{ method: "GET", path: "assistant/settings", needs: { module: "assistant", action: "view" }, handler: async (call) => getAssistant(call.ctx) },
	{ method: "PUT", path: "assistant/settings", needs: { module: "assistant", action: "update" }, handler: async (call) => putAssistant(call.ctx, call.authed!, await call.body(assistantSchema)) },
);
