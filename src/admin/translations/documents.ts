// The shape of a translation (draft and approved copy) and what it must have before it may be approved.
import { z } from "zod";
import { missingStrings, samePlaceholders, type Strings } from "../../libs/translations/interface";
import { textOf, parseSafe } from "../content/html";
import { interfaceItems, type ArticleSource, type Source } from "./source";

const str = (max: number) => z.string().max(max, `Tối đa ${max} ký tự.`).transform((value) => value.normalize("NFC").trim());

export const interfaceDocSchema = z.object({
	strings: z.record(z.string().max(1200), str(2000)),
	/** Source texts whose translation holds a term nobody is sure of yet. */
	unsure: z.array(z.string().max(1200)).max(1000).default([]),
});
export type InterfaceDoc = z.infer<typeof interfaceDocSchema>;

export const articleDocSchema = z.object({
	title: str(400),
	subtitle: str(600),
	kicker: str(200).default(""),
	summary: str(6000),
	intro: str(6000).default(""),
	quoteTitle: str(300).default(""),
	quoteLines: z.array(str(1000)).max(60).default([]),
	quoteAuthor: str(300).default(""),
	milestones: z.array(z.object({ label: str(120), title: str(400), description: str(2000) })).max(60).default([]),
	contentHtml: z.string().max(1_000_000, "Nội dung quá dài."),
	seoTitle: str(300).default(""),
	seoDescription: str(600).default(""),
});
export type ArticleDoc = z.infer<typeof articleDocSchema>;
export type Doc = InterfaceDoc | ArticleDoc;

export const emptyArticle = (source: ArticleSource): ArticleDoc => ({
	title: "",
	subtitle: "",
	kicker: "",
	summary: "",
	intro: "",
	quoteTitle: "",
	quoteLines: (source.quoteLines ?? []).map(() => ""),
	quoteAuthor: "",
	milestones: (source.milestones ?? []).map(() => ({ label: "", title: "", description: "" })),
	contentHtml: "",
	seoTitle: "",
	seoDescription: "",
});

const LABELS: [keyof ArticleSource & keyof ArticleDoc, string][] = [
	["title", "Tiêu đề"],
	["subtitle", "Phụ đề"],
	["kicker", "Dòng nhãn"],
	["summary", "Tóm tắt"],
	["intro", "Lời dẫn"],
	["quoteTitle", "Tên khối lời dạy"],
	["quoteAuthor", "Người nói lời dạy"],
];

const hasText = (html: string) => textOf(parseSafe(html)).trim() !== "";

/** What is still missing, in words for the approver; empty when the document may go out. */
export function problemsOf(source: Source, doc: Doc): string[] {
	if (source.kind === "interface") {
		const { strings, unsure } = doc as InterfaceDoc;
		const items = interfaceItems(source.content);
		const known = items.map((item) => item.source);
		const missing = missingStrings(known, strings);
		const out: string[] = [];
		const broken = missing.filter((key) => strings[key]?.trim() && !samePlaceholders(key, strings[key]));
		const empty = missing.length - broken.length;
		if (empty) out.push(`Còn ${empty} chữ chưa có bản dịch.`);
		if (broken.length) out.push(`${broken.length} chữ thiếu hoặc thừa phần trong ngoặc nhọn, ví dụ "${broken[0]}".`);
		const long = items.filter((item) => item.max !== null && (strings[item.source]?.length ?? 0) > item.max);
		if (long.length) out.push(`${long.length} chữ dài quá mức trang hiện được, ví dụ "${long[0].source.slice(0, 60)}" (tối đa ${long[0].max} ký tự).`);
		const doubtful = unsure.filter((key) => known.includes(key));
		if (doubtful.length) out.push(`Còn ${doubtful.length} chữ đang đánh dấu chưa chắc.`);
		return out;
	}
	const from = source.content;
	const article = doc as ArticleDoc;
	const out = LABELS.filter(([name]) => String(from[name] ?? "").trim() && !String(article[name] ?? "").trim()).map(([, label]) => `Chưa dịch: ${label}.`);
	if ((from.quoteLines ?? []).length && !article.quoteLines.some((line) => line)) out.push("Chưa dịch: Lời dạy.");
	const milestones = from.milestones ?? [];
	const done = milestones.every((item, index) => {
		const translated = article.milestones[index];
		return translated && (["label", "title", "description"] as const).every((name) => !item[name].trim() || translated[name]);
	});
	if (!done) out.push("Chưa dịch đủ: Dấu mốc.");
	if (hasText(from.contentHtml) && !hasText(article.contentHtml)) out.push("Chưa dịch: Nội dung.");
	return out;
}

/** The copy that goes out: only what the public page draws, with no work marks and no text for what the source does not have. */
export function approvedCopy(source: Source, doc: Doc): Record<string, unknown> {
	if (source.kind !== "interface") {
		const article = doc as ArticleDoc;
		return { ...article, milestones: article.milestones.slice(0, source.content.milestones?.length ?? 0), quoteLines: article.quoteLines.filter(Boolean) };
	}
	const { strings } = doc as InterfaceDoc;
	const out: Strings = {};
	for (const { source: key } of interfaceItems(source.content)) out[key] = strings[key];
	return { strings: out };
}
