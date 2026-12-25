"use client";

// /quan-tri/ban-dich/thuat-ngu: the agreed rendering of each term. It starts empty: the temple fills it in.
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Term, TermInput } from "@/admin/translations/terms";
import type { Lang } from "@/libs/translations/interface";
import { api } from "../api";
import { useAdmin } from "../AdminProvider";
import { useDebounced, useLoader } from "../media/imageTools";
import { Alert, Button, EmptyState, errorText, fieldErrors, Loading, PageHeader, TextArea, TextField } from "../ui";
import { HTML_LANG, LANG_LABELS } from "./kit";

const EMPTY: TermInput = { vi: "", en: "", zh: "", ja: "", bo: "", note: "", reviewer: "" };
const LANG_FIELDS: Lang[] = ["en", "zh", "ja", "bo"];

export function TermTable() {
	const { can } = useAdmin();
	const [word, setWord] = useState("");
	const query = useDebounced(word.trim(), 300);
	const list = useLoader(() => api<{ terms: Term[] }>("GET", `translation-terms?${new URLSearchParams({ q: query })}`), query);
	/** "new", or the id of the term being edited. */
	const [editing, setEditing] = useState("");
	const [said, setSaid] = useState("");
	const terms = list.data?.terms ?? [];
	const done = (message: string) => {
		setEditing("");
		setSaid(message);
		list.reload();
	};
	return (
		<>
			<PageHeader title="Bảng thuật ngữ" back={<Link className="tq-back" href="/quan-tri/ban-dich">← Bản dịch</Link>}>
				{can("translations", "create") ? (
					<Button aria-expanded={editing === "new"} onClick={() => (setSaid(""), setEditing(editing === "new" ? "" : "new"))}>
						Thêm thuật ngữ
					</Button>
				) : null}
			</PageHeader>
			<p className="tq-muted">Cách dịch đã chốt của từng thuật ngữ, để mọi bản dịch dùng giống nhau. Bảng này chỉ dùng trong admin, không hiện trên trang.</p>
			{said ? <Alert kind="success">{said}</Alert> : null}
			{editing === "new" ? <TermForm onDone={done} onCancel={() => setEditing("")} /> : null}
			<TextField label="Tìm thuật ngữ" type="search" value={word} maxLength={200} onChange={(event) => setWord(event.target.value)} />
			{list.error ? (
				<>
					<Alert kind="error">{list.error}</Alert>
					<Button variant="secondary" onClick={list.reload}>
						Thử lại
					</Button>
				</>
			) : !list.data ? (
				<Loading />
			) : terms.length === 0 ? (
				<EmptyState>{query ? "Không có thuật ngữ nào khớp." : "Chưa có thuật ngữ nào."}</EmptyState>
			) : (
				<ul className="tq-bd-list" aria-label="Các thuật ngữ">
					{terms.map((term) =>
						editing === term.id ? (
							<li key={term.id}>
								<TermForm term={term} onDone={done} onCancel={() => setEditing("")} />
							</li>
						) : (
							<li key={term.id} className="tq-bd-row">
								<div style={{ flex: "1 1 220px", minWidth: 0, overflowWrap: "anywhere" }}>
									<strong lang="vi">{term.vi}</strong>
									{LANG_FIELDS.filter((lang) => term[lang]).map((lang) => (
										<div key={lang}>
											<span className="tq-muted">{LANG_LABELS[lang]}: </span>
											<span lang={HTML_LANG[lang]}>{term[lang]}</span>
										</div>
									))}
									{term.note ? <div className="tq-muted">Ghi chú: {term.note}</div> : null}
									<div className="tq-muted">{term.reviewer ? `Người duyệt: ${term.reviewer}` : "Chưa có người duyệt"}</div>
								</div>
								{can("translations", "update") ? (
									<Button variant="secondary" aria-label={`Sửa ${term.vi}`} onClick={() => (setSaid(""), setEditing(term.id))}>
										Sửa
									</Button>
								) : null}
							</li>
						),
					)}
				</ul>
			)}
		</>
	);
}

function TermForm({ term, onDone, onCancel }: { term?: Term; onDone: (message: string) => void; onCancel: () => void }) {
	const { can } = useAdmin();
	const box = useRef<HTMLFormElement>(null);
	const [input, setInput] = useState<TermInput>(() => (term ? (Object.fromEntries(Object.keys(EMPTY).map((name) => [name, term[name as keyof TermInput]])) as TermInput) : EMPTY));
	const [busy, setBusy] = useState("");
	const [error, setError] = useState("");
	const [fields, setFields] = useState<Record<string, string>>({});
	const [removing, setRemoving] = useState(false);
	useEffect(() => box.current?.querySelector("input")?.focus(), []);
	const bind = (name: keyof TermInput) => ({ value: input[name], error: fields[name], onChange: (event: { target: { value: string } }) => setInput({ ...input, [name]: event.target.value }) });

	async function run(name: string, work: () => Promise<unknown>, message: string) {
		setBusy(name);
		setError("");
		setFields({});
		try {
			await work();
			onDone(message);
		} catch (caught) {
			setError(errorText(caught));
			setFields(fieldErrors(caught));
			setBusy("");
		}
	}
	const save = (event: FormEvent) => {
		event.preventDefault();
		void run("save", () => (term ? api("PUT", `translation-terms/${encodeURIComponent(term.id)}`, { ...input, version: term.version }) : api("POST", "translation-terms", input)), term ? "Đã lưu thuật ngữ." : "Đã thêm thuật ngữ.");
	};
	return (
		<form ref={box} className="tq-panel" onSubmit={save} noValidate aria-label={term ? `Sửa thuật ngữ ${term.vi}` : "Thuật ngữ mới"}>
			{error ? <Alert kind="error">{error}</Alert> : null}
			<TextField label="Thuật ngữ tiếng Việt" maxLength={200} {...bind("vi")} />
			<div className="tq-bd-terms">
				{LANG_FIELDS.map((lang) => (
					<TextField key={lang} label={LANG_LABELS[lang]} lang={HTML_LANG[lang]} maxLength={300} {...bind(lang)} />
				))}
			</div>
			<div style={{ height: 16 }} />
			<TextArea label="Ghi chú" rows={2} maxLength={1000} {...bind("note")} />
			<TextField label="Người duyệt" hint="Tên người đã chốt cách dịch này." maxLength={160} {...bind("reviewer")} />
			<div className="tq-actions">
				<Button type="submit" busy={busy === "save"} disabled={!!busy}>
					Lưu
				</Button>
				<Button variant="secondary" onClick={onCancel}>
					Đóng
				</Button>
				{term && can("translations", "delete") && !removing ? (
					<Button variant="danger" onClick={() => setRemoving(true)}>
						Xóa
					</Button>
				) : null}
			</div>
			{term && removing ? (
				<div className="tq-alert tq-alert--warning" role="alert" style={{ marginTop: 12 }}>
					<p style={{ margin: "0 0 8px" }}>Xóa hẳn “{term.vi}” khỏi bảng thuật ngữ?</p>
					<div className="tq-actions">
						<Button variant="danger" busy={busy === "remove"} onClick={() => run("remove", () => api("DELETE", `translation-terms/${encodeURIComponent(term.id)}`), "Đã xóa thuật ngữ.")}>
							Xóa thuật ngữ
						</Button>
						<Button variant="secondary" onClick={() => setRemoving(false)}>
							Giữ lại
						</Button>
					</div>
				</div>
			) : null}
		</form>
	);
}
