"use client";

// The table of contents of a book: volumes and chapters to add, rename, move and delete. Every press is saved at once, as a draft.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { BookDetail, ChapterDetail, VolumeRow } from "@/admin/books/types";
import { api } from "../api";
import { useAdmin } from "../AdminProvider";
import { AskDelete, at, useLanding, useSaid } from "../event-series/kit";
import { Badge, Button, errorText, TextField } from "../ui";

type Run = (kind: string, write: () => Promise<BookDetail>, done: string) => Promise<boolean>;
type Order = { id: string; chapters: string[] }[];

const orderOf = (book: BookDetail): Order => book.volumes.map((volume) => ({ id: volume.id, chapters: volume.chapters.map((chapter) => chapter.id) }));
function swapped<T>(list: T[], from: number, to: number): T[] {
	const next = [...list];
	[next[from], next[to]] = [next[to], next[from]];
	return next;
}

export function Outline({ book, busy, run }: { book: BookDetail; busy: string; run: Run }) {
	const { can } = useAdmin();
	const edit = can("books", "update");
	const land = useLanding();
	const { say, line } = useSaid();
	const several = book.volumes.length > 1;

	async function reorder(volumes: Order, said: string, focus: string[]) {
		if (await run("order", () => api<BookDetail>("PUT", `books/${encodeURIComponent(book.id)}/order`, { version: book.version, volumes }), "Đã lưu thứ tự vào bản nháp.")) {
			say(said);
			land(focus.map(at));
		}
	}
	const moveVolume = (from: number, to: number) => reorder(swapped(orderOf(book), from, to), `${book.volumes[from].title} nay đứng thứ ${to + 1}.`, [`${to < from ? "len" : "xuong"}-${book.volumes[from].id}`, `${to < from ? "xuong" : "len"}-${book.volumes[from].id}`]);
	const moveChapter = (volume: number, from: number, to: number) => {
		const { id, title } = book.volumes[volume].chapters[from];
		return reorder(orderOf(book).map((item, index) => (index === volume ? { ...item, chapters: swapped(item.chapters, from, to) } : item)), `${title} nay đứng thứ ${to + 1}.`, [`${to < from ? "len" : "xuong"}-${id}`, `${to < from ? "xuong" : "len"}-${id}`]);
	};
	const changeVolume = (id: string, title: string, to: string) =>
		reorder(orderOf(book).map((item) => ({ id: item.id, chapters: item.id === to ? [...item.chapters.filter((other) => other !== id), id] : item.chapters.filter((other) => other !== id) })), `${title} đã chuyển sang ${book.volumes.find((volume) => volume.id === to)?.title}.`, [`quyen-${id}`]);

	return (
		<section className="tq-panel" aria-labelledby="sach-muc-luc" aria-busy={!!busy}>
			<h2 className="tq-h2" id="sach-muc-luc">
				Mục lục
			</h2>
			{line}
			{book.volumes.length === 0 ? <p>Sách chưa có quyển nào.</p> : null}
			{book.volumes.map((volume, v) => (
				<div key={volume.id} className="tq-sach-volume" role="group" aria-label={volume.title}>
					<div className="tq-sach-volume-head">
						<h3>{volume.title}</h3>
						{edit && several ? <Movers id={volume.id} name={volume.title} first={v === 0} last={v === book.volumes.length - 1} busy={!!busy} onMove={(by) => void moveVolume(v, v + by)} /> : null}
					</div>
					{volume.chapters.length === 0 ? <p className="tq-muted">Quyển này chưa có chương nào.</p> : null}
					<ol className="tq-kt-list">
						{volume.chapters.map((chapter, c) => (
							<li key={chapter.id} className="tq-kt-row">
								<span className="tq-kt-row-text">
									<Link className="tq-kt-row-link" href={`/quan-tri/sach/chuong/${encodeURIComponent(chapter.id)}`}>
										{c + 1}. {chapter.title}
									</Link>
								</span>
								<span className="tq-actions">
									{chapter.length === 0 ? <Badge tone="warn">Chưa có chữ</Badge> : !chapter.onSite && book.status === "published" ? <Badge tone="warn">Chưa lên trang</Badge> : null}
									{edit && several ? (
										<VolumePicker key={volume.id} chapter={chapter} from={volume.id} volumes={book.volumes} busy={!!busy} onMove={(to) => void changeVolume(chapter.id, chapter.title, to)} />
									) : null}
									{edit ? <Movers id={chapter.id} name={chapter.title} first={c === 0} last={c === volume.chapters.length - 1} busy={!!busy} onMove={(by) => void moveChapter(v, c, c + by)} /> : null}
								</span>
							</li>
						))}
					</ol>
					{edit ? <NewChapter volume={volume} /> : null}
					{edit ? <VolumeTools volume={volume} busy={busy} run={run} canDelete={can("books", "delete") && several} /> : null}
				</div>
			))}
			{edit ? <NewVolume book={book} busy={busy} run={run} /> : null}
		</section>
	);
}

/** Chosen, then moved: with the arrow keys a closed list goes through every volume on its way. */
function VolumePicker({ chapter, from, volumes, busy, onMove }: { chapter: { id: string; title: string }; from: string; volumes: VolumeRow[]; busy: boolean; onMove: (to: string) => void }) {
	const [to, setTo] = useState(from);
	return (
		<>
			<select className="tq-input tq-sach-move" data-focus={`quyen-${chapter.id}`} aria-label={`Quyển của ${chapter.title}`} value={to} disabled={busy} onChange={(event) => setTo(event.target.value)}>
				{volumes.map((other) => (
					<option key={other.id} value={other.id}>
						{other.title}
					</option>
				))}
			</select>
			{to === from ? null : (
				<Button disabled={busy} aria-label={`Chuyển ${chapter.title} sang quyển đã chọn`} onClick={() => onMove(to)}>
					Chuyển
				</Button>
			)}
		</>
	);
}

function Movers({ id, name, first, last, busy, onMove }: { id: string; name: string; first: boolean; last: boolean; busy: boolean; onMove: (by: -1 | 1) => void }) {
	return (
		<>
			<Button variant="secondary" data-focus={`len-${id}`} aria-label={`Đưa ${name} lên`} disabled={first || busy} onClick={() => onMove(-1)}>
				Lên
			</Button>
			<Button variant="secondary" data-focus={`xuong-${id}`} aria-label={`Đưa ${name} xuống`} disabled={last || busy} onClick={() => onMove(1)}>
				Xuống
			</Button>
		</>
	);
}

/** A new chapter needs a name; its page opens next, to write the text. */
function NewChapter({ volume }: { volume: VolumeRow }) {
	const router = useRouter();
	const [title, setTitle] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	async function add(event: FormEvent) {
		event.preventDefault();
		if (!title.trim()) return setError("Nhập tên chương.");
		setBusy(true);
		setError("");
		try {
			const made = await api<ChapterDetail>("POST", `book-volumes/${encodeURIComponent(volume.id)}/chapters`, { title: title.trim() });
			router.push(`/quan-tri/sach/chuong/${encodeURIComponent(made.id)}`);
		} catch (caught) {
			setError(errorText(caught));
			setBusy(false);
		}
	}
	return (
		<form className="tq-sach-add" onSubmit={add} noValidate>
			<TextField label={`Chương mới của ${volume.title}`} value={title} maxLength={300} error={error} onChange={(event) => setTitle(event.target.value)} />
			<Button type="submit" busy={busy}>
				Thêm chương
			</Button>
		</form>
	);
}

function VolumeTools({ volume, busy, run, canDelete }: { volume: VolumeRow; busy: string; run: Run; canDelete: boolean }) {
	const [open, setOpen] = useState(false);
	const [title, setTitle] = useState(volume.title);
	const land = useLanding();
	const url = `book-volumes/${encodeURIComponent(volume.id)}`;
	if (!open) {
		return (
			<Button variant="secondary" data-focus={`sua-${volume.id}`} aria-label={`Đổi tên hoặc xóa ${volume.title}`} onClick={() => (setTitle(volume.title), setOpen(true))}>
				Đổi tên hoặc xóa quyển
			</Button>
		);
	}
	async function rename(event: FormEvent) {
		event.preventDefault();
		if (await run("volume", () => api<BookDetail>("PUT", url, { version: volume.version, title: title.trim() }), "Đã đổi tên quyển trong bản nháp.")) {
			setOpen(false);
			land([at(`sua-${volume.id}`)]);
		}
	}
	return (
		<>
			<form className="tq-sach-add" onSubmit={rename} noValidate>
				<TextField label="Tên quyển" value={title} maxLength={300} onChange={(event) => setTitle(event.target.value)} />
				<Button type="submit" busy={busy === "volume"} disabled={!title.trim() || !!busy}>
					Lưu tên
				</Button>
				<Button variant="secondary" onClick={() => (setOpen(false), land([at(`sua-${volume.id}`)]))}>
					Đóng
				</Button>
			</form>
			{!canDelete ? null : volume.chapters.length ? <p className="tq-hint">Muốn xóa quyển, hãy chuyển hoặc xóa các chương của quyển trước.</p> : <AskDelete what="quyển" busy={busy === "delete-volume"} onConfirm={() => void run("delete-volume", () => api<BookDetail>("DELETE", url), "Đã chuyển quyển vào thùng rác.")} />}
		</>
	);
}

function NewVolume({ book, busy, run }: { book: BookDetail; busy: string; run: Run }) {
	const [title, setTitle] = useState("");
	const name = title || `Quyển ${book.volumes.length + 1}`;
	const land = useLanding();
	async function add(event: FormEvent) {
		event.preventDefault();
		if (await run("volume", () => api<BookDetail>("POST", `books/${encodeURIComponent(book.id)}/volumes`, { title: name.trim() }), `Đã thêm ${name.trim()}.`)) {
			setTitle("");
			land([at("them-quyen")]);
		}
	}
	return (
		<form className="tq-sach-add tq-sach-volume" onSubmit={add} noValidate>
			<TextField label="Quyển mới" value={title} placeholder={`Quyển ${book.volumes.length + 1}`} maxLength={300} onChange={(event) => setTitle(event.target.value)} hint="Sách một quyển thì không cần thêm. Để trống sẽ dùng tên gợi ý." />
			<Button type="submit" variant="secondary" data-focus="them-quyen" busy={busy === "volume"} disabled={!!busy}>
				Thêm quyển
			</Button>
		</form>
	);
}

