"use client";

// /quan-tri/sach/chuong/[id]: the name and the text of one chapter, saved as a draft; the site gets it when the book is published.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import type { BookDetail, ChapterDetail } from "@/admin/books/types";
import { api, ApiClientError } from "../api";
import { useAdmin } from "../AdminProvider";
import { RichEditor } from "../content/RichEditor";
import { AskDelete, at, atPath, must, useLanding } from "../event-series/kit";
import { useTabTitle } from "../event-series/useTabTitle";
import { useLoader } from "../media/imageTools";
import { Feedback } from "../special/kit";
import { Alert, Badge, Button, errorText, Field, fieldErrors, Loading, PageHeader, TextField } from "../ui";
import { LeaveNotice, useLeaveGuard } from "../useLeaveGuard";
import { LoadFailed } from "./parts";

/** About as much text as one page of the reader carries within 60 KB compressed: 25,600 characters measure 54 KB (RV-24.2). */
const LONG = 28_000;

export function ChapterEditor({ id }: { id: string }) {
	const loaded = useLoader(() => api<ChapterDetail>("GET", `book-chapters/${encodeURIComponent(id)}`), `chapter-${id}`);
	if (loaded.error) return <LoadFailed title="Chương" error={loaded.error} onRetry={loaded.reload} />;
	// While it loads again the page goes away, so that it starts over from what the server has.
	if (!loaded.data || loaded.loading) return <Loading />;
	return <ChapterForm start={loaded.data} onReload={loaded.reload} />;
}

function ChapterForm({ start, onReload }: { start: ChapterDetail; onReload: () => void }) {
	const router = useRouter();
	const { can } = useAdmin();
	const readOnly = !can("books", "update");
	const [chapter, setChapter] = useState(start);
	const [title, setTitle] = useState(start.title);
	const [slug, setSlug] = useState(start.slug);
	const [bodyHtml, setBody] = useState(start.bodyHtml);
	const [dirty, setDirty] = useState(false);
	const [busy, setBusy] = useState("");
	const [error, setError] = useState("");
	const [notice, setNotice] = useState("");
	const [conflict, setConflict] = useState(false);
	const [fields, setFields] = useState<Record<string, string>>({});
	const guard = useLeaveGuard(dirty);
	const land = useLanding();
	useTabTitle(title);
	const book = `/quan-tri/sach/${encodeURIComponent(chapter.bookId)}`;
	/** Counts what is typed: what comes in while a save is on its way is not saved yet. */
	const typed = useRef(0);
	const change = () => {
		typed.current++;
		setDirty(true);
		setNotice("");
	};

	async function save(event: FormEvent) {
		event.preventDefault();
		setBusy("save");
		setError("");
		setNotice("");
		setFields({});
		try {
			const sent = typed.current;
			const saved = await api<ChapterDetail>("PUT", `book-chapters/${encodeURIComponent(chapter.id)}`, { version: chapter.version, title: title.trim(), ...(chapter.slugLocked ? {} : { slug }), bodyHtml });
			setChapter(saved);
			if (typed.current === sent) {
				setSlug(saved.slug);
				setDirty(false);
			}
			setNotice("Đã lưu nháp. Trang công khai đổi sau khi xuất bản sách.");
			land([at("luu-chuong")], "if-lost");
		} catch (caught) {
			const wrong = fieldErrors(caught);
			setFields(wrong);
			setError(errorText(caught));
			setConflict(caught instanceof ApiClientError && caught.code === "conflict");
			land([...["title", "slug"].filter((key) => wrong[key]).map(atPath), at("chuong-loi")]);
		} finally {
			setBusy("");
		}
	}
	async function remove() {
		setBusy("delete");
		try {
			await api<BookDetail>("DELETE", `book-chapters/${encodeURIComponent(chapter.id)}`);
			setDirty(false);
			router.replace(book);
		} catch (caught) {
			setError(errorText(caught));
			setBusy("");
			land([at("chuong-loi")]);
		}
	}
	return (
		<div className="tq-kt">
			<PageHeader
				title={title || "Chương"}
				back={
					<Link href={book} className="tq-back">
						← {chapter.bookTitle}, {chapter.volumeTitle}
					</Link>
				}
			>
				{chapter.onSite ? <Badge tone="ok">Đã có trên trang</Badge> : <Badge>Chưa lên trang</Badge>}
			</PageHeader>
			<LeaveNotice guard={guard} />
			<form className="tq-panel" onSubmit={save} noValidate aria-label="Nội dung chương">
				<div data-focus="chuong-loi" tabIndex={-1}>
					<Feedback error={error} notice={notice}>
						{conflict ? (
							<Button
								variant="secondary"
								onClick={() => {
									setDirty(false);
									onReload();
								}}
							>
								Bỏ phần vừa nhập và tải bản mới nhất
							</Button>
						) : null}
					</Feedback>
				</div>
				{readOnly ? <Alert kind="info">Bạn chỉ xem được chương này.</Alert> : null}
				<fieldset className="tq-kt-fields" disabled={readOnly}>
					<legend className="tq-gal-sr">Chương</legend>
					<TextField {...must("Tên chương")} data-path="title" value={title} maxLength={300} error={fields.title} onChange={(event) => (setTitle(event.target.value), change())} />
					<TextField
						label="Đường dẫn của chương"
						data-path="slug"
						disabled={chapter.slugLocked}
						value={slug}
						maxLength={160}
						error={fields.slug}
						onChange={(event) => (setSlug(event.target.value), change())}
						hint={chapter.slugLocked ? "Chương đã từng hiện trên trang nên đường dẫn được giữ nguyên." : "Phần cuối của địa chỉ trang chương."}
					/>
					<div data-path="bodyHtml">
						<Field label="Nội dung chương" error={fields.bodyHtml} hint={bodyHtml.length > LONG ? undefined : "Mỗi chương là một trang riêng. Chương vừa phải thì trang mở nhanh hơn trên điện thoại."}>
							{() => <RichEditor initial={start.bodyHtml} label="Nội dung chương" readOnly={readOnly} onChange={(value) => (setBody(value.html), change())} />}
						</Field>
						{bodyHtml.length > LONG ? <Alert kind="warning">Chương này dài {bodyHtml.length.toLocaleString("vi-VN")} ký tự, trang sẽ mở chậm trên điện thoại. Nên tách thành hai chương.</Alert> : null}
					</div>
				</fieldset>
				{readOnly ? null : (
					<Button type="submit" data-focus="luu-chuong" busy={busy === "save"} disabled={!dirty || !!busy}>
						Lưu nháp chương
					</Button>
				)}
			</form>
			<nav className="tq-actions" aria-label="Chương trước và sau">
				{chapter.prevId ? (
					<Link className="tq-btn tq-btn--secondary" href={`/quan-tri/sach/chuong/${encodeURIComponent(chapter.prevId)}`}>
						Chương trước
					</Link>
				) : null}
				{chapter.nextId ? (
					<Link className="tq-btn tq-btn--secondary" href={`/quan-tri/sach/chuong/${encodeURIComponent(chapter.nextId)}`}>
						Chương sau
					</Link>
				) : null}
			</nav>
			{can("books", "delete") ? (
				<div className="tq-kt-step tq-kt-step--apart">
					{chapter.onSite ? <p className="tq-hint">Xóa rồi, chương vẫn còn trên trang cho tới lần xuất bản sau của sách.</p> : null}
					<AskDelete what="chương" busy={busy === "delete"} onConfirm={() => void remove()} />
				</div>
			) : null}
		</div>
	);
}
