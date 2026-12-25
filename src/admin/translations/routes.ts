// /translations and /translation-terms (RV-13.4, màn "Bản dịch"). `update` writes drafts, `publish` approves and withdraws: a person who may
// only translate cannot put anything on the public site.
import { z } from "zod";
import { registerRoutes, type Call } from "../http/api";
import { ApiError } from "../http/errors";
import { listResponse, pageOf } from "../http/paging";
import { invalid } from "../special/common";
import { isLang, type Lang } from "../../libs/translations/interface";
import { approveTranslation, getTranslation, listItems, loadDrafts, saveTranslation, summary, withdrawTranslation } from "./service";
import { KINDS, type Kind } from "./source";
import { createTerm, deleteTerm, listTerms, updateTerm } from "./terms";

const needs = (action: "view" | "create" | "update" | "delete" | "publish") => ({ module: "translations", action });
const version = (min: number) => z.number({ error: "Thiếu số phiên bản." }).int().min(min);
const hash = z.string().regex(/^[0-9a-f]{32}$/, "Thiếu dấu của bản gốc.");
const word = (max: number) => z.string().max(max, `Tối đa ${max} ký tự.`).transform((value) => value.normalize("NFC").replace(/\s+/g, " ").trim());

const saveBody = z.object({ version: version(0), sourceHash: hash, doc: z.unknown() });
const approveBody = z.object({ version: version(1), sourceHash: hash, externalReviewer: word(160).optional(), confirmed: z.boolean().optional() });
const termFields = { vi: word(200).refine((value) => value !== "", "Nhập thuật ngữ tiếng Việt."), en: word(300), zh: word(300), ja: word(300), bo: word(300), note: word(1000), reviewer: word(160) };

const itemOf = (call: Call): [Kind, string, Lang] => {
	const { kind, refId, lang } = call.params;
	if (!(KINDS as readonly string[]).includes(kind) || !isLang(lang)) throw new ApiError(404, "not_found", "Không tìm thấy bản dịch.");
	return [kind as Kind, refId, lang];
};

registerRoutes(
	{ method: "GET", path: "translations", needs: needs("view"), handler: async (call) => ({ langs: await summary(call.ctx) }) },
	{
		method: "GET",
		path: "translations/items/:kind",
		needs: needs("view"),
		handler: async (call) => {
			const { kind } = call.params;
			if (kind !== "page" && kind !== "post") throw invalid("kind", "Loại phải là page hoặc post.");
			const page = pageOf(call.query);
			const { items, total } = await listItems(call.ctx, kind, (call.query.get("q") ?? "").slice(0, 200), page);
			return listResponse(items, page, total);
		},
	},
	{ method: "GET", path: "translations/:kind/:refId/:lang", needs: needs("view"), handler: async (call) => getTranslation(call.ctx, call.authed!, ...itemOf(call)) },
	{ method: "PUT", path: "translations/:kind/:refId/:lang", needs: needs("update"), handler: async (call) => saveTranslation(call.ctx, call.authed!, ...itemOf(call), await call.body(saveBody) as { version: number; sourceHash: string; doc: unknown }) },
	{ method: "POST", path: "translations/:kind/:refId/:lang/approve", needs: needs("publish"), handler: async (call) => approveTranslation(call.ctx, call.authed!, ...itemOf(call), await call.body(approveBody)) },
	{
		method: "POST",
		path: "translations/:kind/:refId/:lang/withdraw",
		needs: needs("publish"),
		handler: async (call) => withdrawTranslation(call.ctx, call.authed!, ...itemOf(call), (await call.body(z.object({ version: version(1) }))).version),
	},
	{
		method: "POST",
		path: "translation-drafts/:lang",
		needs: needs("update"),
		handler: async (call) => {
			if (!isLang(call.params.lang)) throw new ApiError(404, "not_found", "Không tìm thấy ngôn ngữ.");
			return loadDrafts(call.ctx, call.authed!, call.params.lang, (await call.body(z.object({ version: version(0) }))).version);
		},
	},
	{ method: "GET", path: "translation-terms", needs: needs("view"), handler: async (call) => ({ terms: await listTerms(call.ctx, (call.query.get("q") ?? "").slice(0, 200)) }) },
	{ method: "POST", path: "translation-terms", needs: needs("create"), handler: async (call) => createTerm(call.ctx, call.authed!, await call.body(z.object(termFields))) },
	{
		method: "PUT",
		path: "translation-terms/:id",
		needs: needs("update"),
		handler: async (call) => {
			const { version: seen, ...input } = await call.body(z.object({ ...termFields, version: version(1) }));
			return updateTerm(call.ctx, call.authed!, call.params.id, seen, input);
		},
	},
	{ method: "DELETE", path: "translation-terms/:id", needs: needs("delete"), handler: async (call) => deleteTerm(call.ctx, call.authed!, call.params.id) },
);
