"use client";

import { useState } from "react";
import type { ArticleDoc } from "@/admin/translations/documents";
import type { ArticleSource } from "@/admin/translations/source";
import type { Lang } from "@/libs/translations/interface";
import { RichEditor } from "../content/RichEditor";
import { Button, TextArea } from "../ui";
import { HTML_LANG, LANG_LABELS } from "./kit";

type Props = { source: ArticleSource; doc: ArticleDoc; lang: Lang; readOnly: boolean; onChange: (doc: ArticleDoc) => void };
type Name = "title" | "subtitle" | "kicker" | "summary" | "intro" | "quoteTitle" | "quoteAuthor" | "seoTitle" | "seoDescription";

const FIELDS: [Name, string, number, number][] = [
	["title", "Tiêu đề", 1, 400],
	["subtitle", "Phụ đề", 2, 600],
	["kicker", "Dòng nhãn", 1, 200],
	["summary", "Tóm tắt", 4, 6000],
	["intro", "Lời dẫn", 4, 6000],
];
const SEO: [Name, string, number, number][] = [
	["seoTitle", "Tiêu đề cho máy tìm kiếm (để trống thì dùng tiêu đề)", 1, 300],
	["seoDescription", "Mô tả cho máy tìm kiếm (để trống thì dùng tóm tắt)", 2, 600],
];

export function ArticleFields({ source, doc, lang, readOnly, onChange }: Props) {
	/** The body the editor starts from; replaced only by "Chép bản gốc vào ô dịch". */
	const [body, setBody] = useState({ html: doc.contentHtml, round: 0 });
	const pair = (key: string, label: string, original: string, value: string, set: (value: string) => void, rows: number, max: number) => (
		<div key={key} className="tq-bd-pair">
			<p className="tq-bd-source" lang="vi">
				<span className="tq-bd-source-label">{label}, tiếng Việt</span>
				{original || "(để trống)"}
			</p>
			<TextArea label={`${label}, ${LANG_LABELS[lang].replace("T", "t")}`} lang={HTML_LANG[lang]} rows={rows} maxLength={max} readOnly={readOnly} value={value} onChange={(event) => set(event.target.value)} />
		</div>
	);
	const simple = (list: [Name, string, number, number][], always: boolean) => list.flatMap(([name, label, rows, max]) => (always || source[name]?.trim() ? [pair(name, label, source[name] ?? "", doc[name], (value) => onChange({ ...doc, [name]: value }), rows, max)] : []));
	const lines = source.quoteLines ?? [];
	const milestones = source.milestones ?? [];
	return (
		<>
			<section className="tq-panel" aria-labelledby="bd-mo-dau">
				<h2 className="tq-h2" id="bd-mo-dau">
					Tiêu đề và lời mở đầu
				</h2>
				{simple(FIELDS, false)}
			</section>
			{lines.length ? (
				<section className="tq-panel" aria-labelledby="bd-loi-day">
					<h2 className="tq-h2" id="bd-loi-day">
						Lời dạy
					</h2>
					{simple([["quoteTitle", "Tên khối", 1, 300]], false)}
					{pair("lines", "Các dòng, mỗi dòng một câu", lines.join("\n"), doc.quoteLines.join("\n"), (value) => onChange({ ...doc, quoteLines: value.split("\n") }), Math.min(12, lines.length + 1), 6000)}
					{simple([["quoteAuthor", "Người nói", 1, 300]], false)}
				</section>
			) : null}
			{milestones.length ? (
				<section className="tq-panel" aria-labelledby="bd-dau-moc">
					<h2 className="tq-h2" id="bd-dau-moc">
						Dấu mốc
					</h2>
					{milestones.flatMap((item, index) => {
						const mine = doc.milestones[index] ?? { label: "", title: "", description: "" };
						const set = (part: Partial<typeof mine>) => onChange({ ...doc, milestones: milestones.map((_, at) => ({ ...(doc.milestones[at] ?? { label: "", title: "", description: "" }), ...(at === index ? part : {}) })) });
						const no = `Mốc ${index + 1}`;
						return [
							...(item.label.trim() ? [pair(`${index}-l`, `${no}, thời gian`, item.label, mine.label, (label) => set({ label }), 1, 120)] : []),
							...(item.title.trim() ? [pair(`${index}-t`, `${no}, tên`, item.title, mine.title, (title) => set({ title }), 1, 400)] : []),
							...(item.description.trim() ? [pair(`${index}-d`, `${no}, nội dung`, item.description, mine.description, (description) => set({ description }), 3, 2000)] : []),
						];
					})}
				</section>
			) : null}
			{source.contentHtml.trim() ? (
				<section className="tq-panel" aria-labelledby="bd-noi-dung">
					<h2 className="tq-h2" id="bd-noi-dung">
						Nội dung
					</h2>
					<details className="tq-bd-group" open>
						<summary>Bản gốc tiếng Việt</summary>
						<div lang="vi">
							<RichEditor initial={source.contentHtml} readOnly label="Nội dung bản gốc tiếng Việt" onChange={() => undefined} />
						</div>
					</details>
					{!readOnly && !doc.contentHtml.trim() ? (
						<div className="tq-actions" style={{ margin: "12px 0" }}>
							<Button
								variant="secondary"
								onClick={() => {
									setBody({ html: source.contentHtml, round: body.round + 1 });
									onChange({ ...doc, contentHtml: source.contentHtml });
								}}
							>
								Chép bản gốc vào ô dịch
							</Button>
							<span className="tq-muted">Giữ ảnh và cách trình bày, rồi thay từng đoạn bằng bản dịch.</span>
						</div>
					) : null}
					<div lang={HTML_LANG[lang]} style={{ marginTop: 16 }}>
						<RichEditor key={body.round} initial={body.html} readOnly={readOnly} label={`Nội dung ${LANG_LABELS[lang].replace("T", "t")}`} onChange={({ html }) => onChange({ ...doc, contentHtml: html })} />
					</div>
				</section>
			) : null}
			<section className="tq-panel" aria-labelledby="bd-seo">
				<h2 className="tq-h2" id="bd-seo">
					Máy tìm kiếm
				</h2>
				{simple(SEO, true)}
			</section>
		</>
	);
}
