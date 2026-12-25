"use client";

// /quan-tri/sach: the books written here, a new one (it needs a name only), and the reader groups of the five books the site already carries.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { BookDetail, BookItem, OldGroups } from "@/admin/books/types";
import type { ReaderGroup } from "@/libs/books/document";
import { api } from "../api";
import { useAdmin } from "../AdminProvider";
import { at, atPath, Disclosure, must, useLanding } from "../event-series/kit";
import { useLoader } from "../media/imageTools";
import { Feedback } from "../special/kit";
import { Alert, Button, EmptyState, errorText, fieldErrors, Loading, PageHeader, TextField } from "../ui";
import { LeaveNotice, useLeaveGuard } from "../useLeaveGuard";
import { BookBadges, GroupBoxes, LoadFailed } from "./parts";

export function BookList() {
	const { can } = useAdmin();
	const list = useLoader(() => api<{ books: BookItem[] }>("GET", "books"), "books");
	const [creating, setCreating] = useState(false);
	const land = useLanding();
	if (list.error) return <LoadFailed title="Sách" error={list.error} onRetry={list.reload} />;
	const books = list.data?.books;
	return (
		<div className="tq-kt">
			<PageHeader title="Sách">
				{can("books", "create") ? (
					<Button data-focus="tao-sach" aria-expanded={creating} onClick={() => (setCreating(!creating), creating ? undefined : land([atPath("title")]))}>
						Thêm sách
					</Button>
				) : null}
			</PageHeader>
			<p className="tq-muted">Mỗi sách gồm quyển và chương, viết và lưu nháp ở đây. Trang công khai chỉ hiện bản đã xuất bản, trên cùng kệ với các sách đang có.</p>
			{creating ? <NewBook onCancel={() => (setCreating(false), land([at("tao-sach")]))} /> : null}
			{!books ? (
				<Loading />
			) : books.length === 0 ? (
				<EmptyState>Chưa có sách nào được soạn ở đây.{can("books", "create") ? " Bấm “Thêm sách” để bắt đầu." : ""}</EmptyState>
			) : (
				<ul className="tq-kt-list" aria-label="Các sách">
					{books.map((book) => (
						<li key={book.id} className="tq-kt-row tq-kt-row--big">
							{book.coverUrl ? <img className="tq-sach-cover" src={book.coverUrl} alt="" width={48} height={68} loading="lazy" /> : null}
							<span className="tq-kt-row-text">
								<Link className="tq-kt-row-link" href={`/quan-tri/sach/${encodeURIComponent(book.id)}`}>
									{book.title}
								</Link>
								<span className="tq-muted">
									{book.chapterCount ? `${book.chapterCount} chương` : "Chưa có chương nào"}
									{book.author ? `, ${book.author}` : ""}
								</span>
							</span>
							<span className="tq-actions">
								<BookBadges book={book} />
							</span>
						</li>
					))}
				</ul>
			)}
			<OldBooks />
		</div>
	);
}

function NewBook({ onCancel }: { onCancel: () => void }) {
	const router = useRouter();
	const [title, setTitle] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [wrong, setWrong] = useState("");
	const land = useLanding();
	async function create(event: FormEvent) {
		event.preventDefault();
		if (!title.trim()) {
			setWrong("Nhập tên sách.");
			return land([atPath("title")]);
		}
		setBusy(true);
		setError("");
		setWrong("");
		try {
			const made = await api<BookDetail>("POST", "books", { title: title.trim() });
			router.push(`/quan-tri/sach/${encodeURIComponent(made.id)}`);
		} catch (caught) {
			setWrong(fieldErrors(caught).title ?? "");
			setError(errorText(caught));
			setBusy(false);
			land([atPath("title")]);
		}
	}
	return (
		<form className="tq-panel" onSubmit={create} noValidate aria-labelledby="sach-moi">
			<h2 className="tq-h2" id="sach-moi">
				Sách mới
			</h2>
			{error ? <Alert kind="error">{error}</Alert> : null}
			<TextField {...must("Tên sách")} data-path="title" value={title} maxLength={300} error={wrong} onChange={(event) => setTitle(event.target.value)} hint="Sách mới là bản nháp, chưa hiện trên trang." />
			<div className="tq-actions">
				<Button type="submit" busy={busy}>
					Tạo sách
				</Button>
				<Button variant="secondary" onClick={onCancel}>
					Đóng
				</Button>
			</div>
		</form>
	);
}

/** The five books in the code of the public site: only their reader groups are set here. */
function OldBooks() {
	const loaded = useLoader(() => api<OldGroups>("GET", "book-groups"), "book-groups");
	return (
		<Disclosure title="Nhóm độc giả của năm sách đang có sẵn trên trang">
			{loaded.error ? <Alert kind="error">{loaded.error}</Alert> : loaded.data ? <OldBooksForm start={loaded.data} /> : <Loading />}
		</Disclosure>
	);
}

function OldBooksForm({ start }: { start: OldGroups }) {
	const { can } = useAdmin();
	const [state, setState] = useState(start);
	const [groups, setGroups] = useState<Record<string, ReaderGroup[]>>(start.draft ?? start.live);
	const [dirty, setDirty] = useState(false);
	const [busy, setBusy] = useState("");
	const [error, setError] = useState("");
	const [notice, setNotice] = useState("");
	const guard = useLeaveGuard(dirty);
	const land = useLanding();

	async function run(kind: "save" | "publish") {
		setBusy(kind);
		setError("");
		setNotice("");
		try {
			const now = kind === "save" ? await api<OldGroups>("PUT", "book-groups", { books: groups }) : await api<OldGroups>("POST", "book-groups/publish");
			setState(now);
			setDirty(false);
			setNotice(kind === "save" ? "Đã lưu nháp. Trang công khai chưa đổi." : "Đã xuất bản nhóm độc giả.");
		} catch (caught) {
			setError(errorText(caught));
		} finally {
			setBusy("");
			land([at("nhom-ket-qua")], "if-lost");
		}
	}
	return (
		<>
			<p className="tq-hint">Nội dung năm sách này nằm sẵn trong trang công khai, không sửa ở đây. Chọn nhóm để người đọc lọc được sách. Nhóm không có sách nào thì không hiện.</p>
			<LeaveNotice guard={guard} />
			{state.books.map((book) => (
				<GroupBoxes
					key={book.slug}
					legend={book.title}
					value={groups[book.slug] ?? []}
					disabled={!can("books", "update") || !!busy}
					onChange={(value) => {
						setGroups((old) => ({ ...old, [book.slug]: value }));
						setDirty(true);
						setNotice("");
					}}
				/>
			))}
			<div data-focus="nhom-ket-qua" tabIndex={-1}>
				<Feedback error={error} notice={notice} />
				{state.draft && !dirty && !notice ? <Alert kind="info">Có bản nháp chưa xuất bản.</Alert> : null}
			</div>
			<div className="tq-actions">
				{can("books", "update") ? (
					<Button variant="secondary" busy={busy === "save"} disabled={!dirty || !!busy} onClick={() => void run("save")}>
						Lưu nháp
					</Button>
				) : null}
				{can("books", "publish") ? (
					<Button busy={busy === "publish"} disabled={dirty || !state.draft || !!busy} onClick={() => void run("publish")}>
						Xuất bản nhóm
					</Button>
				) : null}
			</div>
		</>
	);
}
