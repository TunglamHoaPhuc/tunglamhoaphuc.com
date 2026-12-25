"use client";

// What the three pages of the screen Sách share: the state of a book in words, the boxes of the reader groups, a failed load.
import type { ReactNode } from "react";
import type { BookItem } from "@/admin/books/types";
import { READER_GROUPS, type ReaderGroup } from "@/libs/books/document";
import { Alert, Badge, Button, PageHeader } from "../ui";

export function BookBadges({ book }: { book: Pick<BookItem, "status" | "hasChanges"> }) {
	return (
		<>
			{book.status === "published" ? <Badge tone="ok">Đang hiện trên trang</Badge> : book.status === "hidden" ? <Badge>Đã gỡ khỏi trang</Badge> : <Badge>Bản nháp</Badge>}
			{book.status === "published" && book.hasChanges ? <Badge tone="warn">Có phần chưa xuất bản</Badge> : null}
		</>
	);
}

export function GroupBoxes({ legend, value, disabled, onChange }: { legend: string; value: ReaderGroup[]; disabled?: boolean; onChange: (value: ReaderGroup[]) => void }) {
	return (
		<fieldset className="tq-sach-groups" disabled={disabled}>
			<legend className="tq-label">{legend}</legend>
			{READER_GROUPS.map((group) => (
				<label key={group.key} className="tq-check">
					<input type="checkbox" checked={value.includes(group.key)} onChange={(event) => onChange(event.target.checked ? [...value, group.key] : value.filter((key) => key !== group.key))} />
					{group.name}
				</label>
			))}
		</fieldset>
	);
}

export function LoadFailed({ title, back, error, onRetry }: { title: string; back?: ReactNode; error: string; onRetry: () => void }) {
	return (
		<>
			<PageHeader title={title} back={back} />
			<Alert kind="error">{error}</Alert>
			<Button variant="secondary" onClick={onRetry}>
				Thử lại
			</Button>
		</>
	);
}
