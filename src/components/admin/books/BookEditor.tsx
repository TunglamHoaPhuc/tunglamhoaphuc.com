"use client";

// /quan-tri/sach/[id]: publishing, the table of contents (volumes and chapters, in order) and what the book says of itself. A text is
// written on its chapter's own page.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import type { BookDetail } from "@/admin/books/types";
import type { BookMeta, BookPdf } from "@/libs/books/document";
import { api, ApiClientError } from "../api";
import { useAdmin } from "../AdminProvider";
import { AskDelete, at, atPath, Disclosure, KeepFocus, must, OutLink, useLanding } from "../event-series/kit";
import { useTabTitle } from "../event-series/useTabTitle";
import { formatBytes, postForm, useLoader } from "../media/imageTools";
import { Feedback, PictureField, type Picture } from "../special/kit";
import { Alert, Button, errorText, fieldErrors, Loading, PageHeader, TextArea, TextField, when } from "../ui";
import { LeaveNotice, useLeaveGuard } from "../useLeaveGuard";
import { Outline } from "./Outline";
import { BookBadges, GroupBoxes, LoadFailed } from "./parts";

const back = (
	<Link href="/quan-tri/sach" className="tq-back">
		← Sách
	</Link>
);

export function BookEditor({ id }: { id: string }) {
	const loaded = useLoader(() => api<BookDetail>("GET", `books/${encodeURIComponent(id)}`), `book-${id}`);
	if (loaded.error) return <LoadFailed title="Sách" back={back} error={loaded.error} onRetry={loaded.reload} />;
	// While it loads again the page goes away, so that it starts over from what the server has.
	if (!loaded.data || loaded.loading) return <Loading />;
	return <BookScreen start={loaded.data} onReload={loaded.reload} />;
}

function BookScreen({ start, onReload }: { start: BookDetail; onReload: () => void }) {
	const router = useRouter();
	const { can } = useAdmin();
	const [book, setBook] = useState(start);
	const [dirty, setDirty] = useState(false);
	const [busy, setBusy] = useState("");
	const [error, setError] = useState("");
	const [notice, setNotice] = useState("");
	const guard = useLeaveGuard(dirty);
	const land = useLanding();
	const url = `books/${encodeURIComponent(book.id)}`;
	useTabTitle(book.title);

	/** One write of the page: what came back is the book as it is now. `true` when it went through. */
	async function run(kind: string, write: () => Promise<BookDetail>, done: string): Promise<boolean> {
		setBusy(kind);
		setError("");
		setNotice("");
		try {
			setBook(await write());
			setNotice(done);
			return true;
		} catch (caught) {
			setError(errorText(caught));
			land([at("sach-ket-qua")]);
			return false;
		} finally {
			setBusy("");
		}
	}
	async function place(kind: "publish" | "unpublish") {
		await run(kind, () => api<BookDetail>("POST", `${url}/${kind}`, { version: book.version }), kind === "publish" ? "Đã xuất bản. Trang công khai hiện bản này trong vòng một phút." : "Đã gỡ sách khỏi trang.");
		land([at("sach-ket-qua")]);
	}
	async function remove() {
		setBusy("delete");
		try {
			await api("DELETE", url);
			setDirty(false);
			router.replace("/quan-tri/sach");
		} catch (caught) {
			setError(errorText(caught));
			setBusy("");
			land([at("sach-ket-qua")]);
		}
	}

	return (
		<div className="tq-kt">
			<PageHeader title={book.title} back={back}>
				<BookBadges book={book} />
				{book.status === "published" ? (
					<OutLink className="tq-btn tq-btn--secondary" to={book.publicPath}>
						Xem trên trang
					</OutLink>
				) : null}
			</PageHeader>
			<LeaveNotice guard={guard} />
			<section className="tq-panel" aria-labelledby="sach-xuat-ban">
				<h2 className="tq-h2" id="sach-xuat-ban">
					Xuất bản
				</h2>
				<div data-focus="sach-ket-qua" tabIndex={-1}>
					<Feedback error={error} notice={notice}>
						{error ? (
							<Button variant="secondary" onClick={() => guard.ask(onReload, true)}>
								Tải bản mới nhất
							</Button>
						) : null}
					</Feedback>
				</div>
				<p>
					{book.publishedAt ? `Lần xuất bản gần nhất: ${when(book.publishedAt)}.` : "Sách chưa từng lên trang."} {book.hasChanges && book.publishedAt ? "Từ đó tới nay có phần đã sửa, trang công khai chưa đổi." : ""}
				</p>
				{can("books", "publish") ? (
					<>
						{dirty ? <p className="tq-hint">Hãy lưu nháp thông tin sách trước khi xuất bản.</p> : null}
						<div className="tq-actions">
							<Button busy={busy === "publish"} disabled={!!busy || dirty || (book.status === "published" && !book.hasChanges)} onClick={() => void place("publish")}>
								{book.status === "published" ? "Xuất bản phần đã sửa" : "Xuất bản sách"}
							</Button>
							{book.status === "published" ? (
								<Button variant="secondary" busy={busy === "unpublish"} disabled={!!busy || dirty} onClick={() => void place("unpublish")}>
									Gỡ khỏi trang
								</Button>
							) : null}
						</div>
					</>
				) : (
					<p className="tq-hint">Bạn soạn và lưu nháp được. Nhờ người có quyền xuất bản để đưa sách lên trang.</p>
				)}
			</section>
			<Outline book={book} busy={busy} run={run} />
			<BookInfo book={book} onSaved={setBook} onReload={onReload} dirty={dirty} onDirty={setDirty} />
			{can("books", "delete") ? (
				<div className="tq-kt-step tq-kt-step--apart">
					<AskDelete what="sách" busy={busy === "delete"} onConfirm={() => void remove()} />
				</div>
			) : null}
		</div>
	);
}

function BookInfo({ book, onSaved, onReload, dirty, onDirty }: { book: BookDetail; onSaved: (book: BookDetail) => void; onReload: () => void; dirty: boolean; onDirty: (dirty: boolean) => void }) {
	const { can } = useAdmin();
	const editable = can("books", "update");
	const [meta, setMeta] = useState<BookMeta>(book.meta);
	const [slug, setSlug] = useState(book.slug);
	const [cover, setCover] = useState<Picture | null>(book.meta.coverMediaId ? { id: book.meta.coverMediaId, url: book.coverUrl ?? "" } : null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [notice, setNotice] = useState("");
	const [conflict, setConflict] = useState(false);
	const [fields, setFields] = useState<Record<string, string>>({});
	const land = useLanding();
	/** Counts what is typed: a save that comes back late must not write over it. */
	const typed = useRef(0);
	const put = (part: Partial<BookMeta>) => {
		typed.current++;
		setMeta((old) => ({ ...old, ...part }));
		setNotice("");
		onDirty(true);
	};

	async function save(event: FormEvent) {
		event.preventDefault();
		setBusy(true);
		setError("");
		setNotice("");
		setFields({});
		try {
			const sent = typed.current;
			const saved = await api<BookDetail>("PUT", `books/${encodeURIComponent(book.id)}`, { version: book.version, ...(book.slugLocked ? {} : { slug }), meta });
			onSaved(saved);
			if (typed.current === sent) {
				setMeta(saved.meta);
				setSlug(saved.slug);
				onDirty(false);
			}
			setNotice("Đã lưu nháp. Trang công khai đổi sau khi xuất bản.");
			land([at("luu-sach")], "if-lost");
		} catch (caught) {
			const named = fieldErrors(caught);
			// The server names a field of the book "meta.title"; the form calls it "title".
			const wrong = Object.fromEntries(Object.entries(named).map(([key, message]) => [key.replace(/^meta\./, ""), message]));
			setFields(wrong);
			setError(errorText(caught));
			setConflict(caught instanceof ApiClientError && caught.code === "conflict");
			land([...["title", "slug", "subtitle", "author", "description"].filter((key) => wrong[key]).map(atPath), at("sach-loi")]);
		} finally {
			setBusy(false);
		}
	}
	return (
		<Disclosure title="Thông tin sách" open>
			<form onSubmit={save} noValidate>
				<div data-focus="sach-loi" tabIndex={-1}>
					<Feedback error={error} notice={notice}>
						{conflict ? (
							<Button
								variant="secondary"
								onClick={() => {
									onDirty(false);
									onReload();
								}}
							>
								Bỏ phần vừa nhập và tải bản mới nhất
							</Button>
						) : null}
					</Feedback>
				</div>
				{editable ? null : <Alert kind="info">Bạn chỉ xem được sách này.</Alert>}
				<fieldset className="tq-kt-fields" disabled={!editable}>
					<legend className="tq-gal-sr">Thông tin sách</legend>
					<TextField {...must("Tên sách")} data-path="title" value={meta.title} maxLength={300} error={fields.title} onChange={(event) => put({ title: event.target.value })} />
					<TextField label="Tên phụ" data-path="subtitle" value={meta.subtitle} maxLength={300} error={fields.subtitle} onChange={(event) => put({ subtitle: event.target.value })} />
					<TextField label="Tác giả" data-path="author" value={meta.author} maxLength={200} error={fields.author} onChange={(event) => put({ author: event.target.value })} />
					<TextArea label="Giới thiệu" data-path="description" rows={4} value={meta.description} maxLength={4000} error={fields.description} onChange={(event) => put({ description: event.target.value })} />
					<TextField
						label="Đường dẫn của sách"
						data-path="slug"
						disabled={book.slugLocked}
						value={slug}
						maxLength={160}
						error={fields.slug}
						onChange={(event) => {
							setSlug(event.target.value);
							put({});
						}}
						hint={book.slugLocked ? "Sách đã từng hiện trên trang nên đường dẫn được giữ nguyên, để link đã chia sẻ không hỏng." : `Trang của sách: /tri-tue-phat-phap/${slug}. Dùng đúng đường dẫn của một sách có sẵn thì sách ở đây thay cho sách đó.`}
					/>
					<KeepFocus>
						<PictureField
							label="Ảnh bìa"
							value={cover}
							disabled={!editable}
							error={fields.coverMediaId}
							onChange={(value) => {
								setCover(value);
								put({ coverMediaId: value?.id ?? null });
							}}
						/>
					</KeepFocus>
					<GroupBoxes legend="Nhóm độc giả" value={meta.audiences} disabled={!editable} onChange={(audiences) => put({ audiences })} />
					<PdfField meta={meta} disabled={!editable} onChange={put} />
				</fieldset>
				{editable ? (
					<Button type="submit" data-focus="luu-sach" busy={busy} disabled={!dirty}>
						Lưu nháp thông tin sách
					</Button>
				) : null}
			</form>
		</Disclosure>
	);
}

function PdfField({ meta, disabled, onChange }: { meta: BookMeta; disabled: boolean; onChange: (part: Partial<BookMeta>) => void }) {
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	async function upload(input: HTMLInputElement) {
		const file = input.files?.[0];
		if (!file) return;
		setError("");
		if (file.size > 24 * 1024 * 1024) return setError("Tệp PDF lớn hơn 24 MB. Hãy nén lại rồi tải lên.");
		setBusy(true);
		try {
			const form = new FormData();
			form.append("file", file, file.name);
			onChange({ pdf: await postForm<BookPdf>("POST", "books/pdf", form) });
		} catch (caught) {
			setError(errorText(caught));
		} finally {
			setBusy(false);
			input.value = "";
		}
	}
	return (
		<div className="tq-field tq-sach-pdf" role="group" aria-labelledby="sach-pdf">
			<span className="tq-label" id="sach-pdf">
				Tệp PDF
			</span>
			<p className="tq-kt-url">{meta.pdf ? `${meta.pdf.name} (${formatBytes(meta.pdf.size)})` : "Chưa có tệp."}</p>
			{disabled ? null : (
				<div className="tq-actions">
					<input type="file" accept="application/pdf,.pdf" aria-label={meta.pdf ? "Chọn tệp PDF khác" : "Chọn tệp PDF"} disabled={busy} onChange={(event) => void upload(event.target)} />
					{meta.pdf ? (
						<Button variant="secondary" disabled={busy} onClick={() => onChange({ pdf: null, pdfAllowed: false })}>
							Gỡ tệp
						</Button>
					) : null}
				</div>
			)}
			<p className="tq-hint" role="status">
				{busy ? "Đang tải tệp lên…" : "Tối đa 24 MB. Tệp tải lên rồi vẫn cần lưu nháp và xuất bản."}
			</p>
			{error ? <Alert kind="error">{error}</Alert> : null}
			<label className="tq-check">
				<input type="checkbox" checked={meta.pdfAllowed} disabled={!meta.pdf && !meta.pdfAllowed} onChange={(event) => onChange({ pdfAllowed: event.target.checked })} />
				Cho tải PDF. Chỉ bật khi nhà chùa đã có quyền phát hành toàn văn sách này.
			</label>
		</div>
	);
}
