"use client";

import { useState } from "react";
import { api } from "../api";
import { useAdmin } from "../AdminProvider";
import { at, useLanding } from "../event-series/kit";
import { useLoader } from "../media/imageTools";
import { LoadError } from "../ops/common";
import { dateVn, Feedback } from "../special/kit";
import { Badge, Button, EmptyState, errorText, Loading, Pager, SelectField, TextField, when } from "../ui";

type Status = "new" | "confirmed" | "cancelled";
type Item = {
	id: number;
	code: string;
	eventId: string;
	eventTitle: string;
	eventDate: string;
	fullName: string;
	dharmaName: string;
	phone: string;
	email: string;
	participants: number;
	note: string;
	status: Status;
	createdAt: string;
	version: number;
	reminder: "" | "claimed" | "sent" | "failed" | "unknown";
};
type Course = { id: string; title: string; startDate: string; endDate: string; open: boolean; registrations: number; people: number };
type Result = { rows: Item[]; total: number; page: number; pageSize: number };

const STATUS: Record<Status, string> = { new: "Mới", confirmed: "Đã xác nhận", cancelled: "Đã hủy" };
const REMINDER: Record<Item["reminder"], { text: string; tone: "neutral" | "ok" | "warn" | "danger" } | null> = {
	"": null,
	claimed: { text: "Chưa rõ thư nhắc đã đi", tone: "warn" },
	unknown: { text: "Chưa rõ thư nhắc đã đi", tone: "warn" },
	sent: { text: "Đã gửi thư nhắc", tone: "ok" },
	failed: { text: "Thư nhắc bị từ chối", tone: "danger" },
};
const EMPTY = { eventId: "", status: "" as "" | Status, q: "" };

/** Chosen, then saved: with the arrow keys a closed list goes through every value on its way, and none of those may be saved. */
function StatusPicker({ row, busy, onSave }: { row: Item; busy: boolean; onSave: (status: Status) => void }) {
	const [status, setStatus] = useState(row.status);
	return (
		<>
			<select className="tq-input" aria-label={`Trạng thái của ${row.fullName}`} value={status} disabled={busy} onChange={(event) => setStatus(event.target.value as Status)}>
				{Object.entries(STATUS).map(([value, label]) => (
					<option key={value} value={value}>
						{label}
					</option>
				))}
			</select>
			{status === row.status ? null : (
				<Button disabled={busy} aria-label={`Lưu trạng thái của ${row.fullName}`} onClick={() => onSave(status)}>
					Lưu
				</Button>
			)}
		</>
	);
}

export function RegistrationList() {
	const { can } = useAdmin();
	const [draft, setDraft] = useState(EMPTY);
	// Applied by "Lọc", not at every key: each look at the list is written in the activity log.
	const [query, setQuery] = useState({ ...EMPTY, page: 1 });
	const [busy, setBusy] = useState<number | "csv" | null>(null);
	const [asking, setAsking] = useState<number | null>(null);
	const [message, setMessage] = useState<{ /** The row it is about; none: said above the list. */ id?: number; error?: string; notice?: string }>({});
	const land = useLanding();
	const courses = useLoader(() => api<{ events: Course[] }>("GET", "registrations/options"), "registration-options");
	const list = useLoader(() => api<Result>("POST", "registrations/search", query), JSON.stringify(query));

	const events = courses.data?.events ?? [];
	const chosen = events.find((event) => event.id === query.eventId);
	const result = list.data;
	const filtered = !!(query.eventId || query.status || query.q);

	async function act(id: number, work: () => Promise<unknown>, notice: string, gone = false) {
		setBusy(id);
		setMessage({});
		try {
			await work();
			setAsking(null);
			setMessage(gone ? { notice } : { id, notice });
			land([at(gone ? "dk-ket-qua" : `dk-ket-qua-${id}`)]);
			list.reload();
			courses.reload();
		} catch (caught) {
			setMessage({ id, error: errorText(caught) });
			land([at(`dk-ket-qua-${id}`)]);
			list.reload();
		} finally {
			setBusy(null);
		}
	}

	async function download() {
		setBusy("csv");
		setMessage({});
		try {
			const file = await api<{ filename: string; csv: string; count: number }>("POST", "registrations/export", { eventId: query.eventId, status: query.status, q: query.q });
			const url = URL.createObjectURL(new Blob([file.csv], { type: "text/csv;charset=utf-8" }));
			const link = document.createElement("a");
			link.href = url;
			link.download = file.filename;
			document.body.appendChild(link);
			link.click();
			link.remove();
			setTimeout(() => URL.revokeObjectURL(url), 10_000);
			setMessage({ notice: `Đã tạo tệp CSV gồm ${file.count} đăng ký. Tệp chứa thông tin cá nhân: hãy xóa khi dùng xong.` });
		} catch (caught) {
			setMessage({ error: errorText(caught) });
		} finally {
			setBusy(null);
		}
	}

	return (
		<>
			<form
				className="tq-toolbar"
				role="search"
				aria-label="Lọc đăng ký"
				onSubmit={(event) => {
					event.preventDefault();
					setAsking(null);
					setMessage({});
					setQuery({ ...draft, q: draft.q.trim(), page: 1 });
				}}
			>
				<SelectField label="Khóa tu" value={draft.eventId} onChange={(event) => setDraft({ ...draft, eventId: event.target.value })}>
					<option value="">Tất cả các khóa</option>
					{events.map((event) => (
						<option key={event.id} value={event.id}>
							{dateVn(event.startDate)} · {event.title}
							{event.registrations ? ` (${event.registrations})` : ""}
						</option>
					))}
				</SelectField>
				<SelectField label="Trạng thái" value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value as "" | Status })}>
					<option value="">Tất cả</option>
					{Object.entries(STATUS).map(([value, label]) => (
						<option key={value} value={value}>
							{label}
						</option>
					))}
				</SelectField>
				<TextField label="Tìm" type="search" value={draft.q} maxLength={100} onChange={(event) => setDraft({ ...draft, q: event.target.value })} placeholder="Họ tên, điện thoại, email, mã" autoComplete="off" />
				<div className="tq-actions tq-dk-filter-actions">
					<Button type="submit">Lọc</Button>
					{can("registrations", "create") ? (
						<Button variant="secondary" busy={busy === "csv"} disabled={!result?.total} onClick={download}>
							Xuất CSV
						</Button>
					) : null}
				</div>
			</form>

			<div data-focus="dk-ket-qua" tabIndex={-1}>
				{message.id === undefined ? <Feedback notice={message.notice} error={message.error} /> : null}
			</div>
			{courses.error ? <LoadError error={courses.error} onRetry={courses.reload} /> : null}
			{chosen ? (
				<p className="tq-dk-sum">
					<strong>{chosen.title}</strong>, {chosen.startDate === chosen.endDate ? dateVn(chosen.startDate) : `${dateVn(chosen.startDate)} – ${dateVn(chosen.endDate)}`}: {chosen.registrations} đăng ký còn hiệu lực, {chosen.people} người.{" "}
					{chosen.open ? "Đang nhận đăng ký." : "Không nhận đăng ký."}
				</p>
			) : null}

			{list.error ? (
				<LoadError error={list.error} onRetry={list.reload} />
			) : !result ? (
				<Loading />
			) : result.rows.length === 0 ? (
				<EmptyState>{filtered ? "Không có đăng ký nào khớp." : "Chưa có đăng ký nào. Để nhận đăng ký, mở một buổi trong Lịch tu học và chọn “Mở đăng ký”."}</EmptyState>
			) : (
				<>
					<p className="tq-muted" aria-live="polite">
						{result.total} đăng ký
					</p>
					<ul className="tq-dk-list" aria-busy={list.loading || undefined}>
						{result.rows.map((row) => {
							const mail = REMINDER[row.reminder];
							return (
								<li key={row.id} className="tq-dk-row">
									<div className="tq-dk-who">
										<strong>{row.fullName}</strong>
										{row.dharmaName ? <span>Pháp danh {row.dharmaName}</span> : null}
										<span className="tq-dk-code">{row.code}</span>
									</div>
									<div className="tq-dk-contact">
										<a href={`tel:${row.phone}`}>{row.phone.replace(/^(\d{4})(\d{3})(\d+)$/, "$1 $2 $3")}</a>
										{row.email ? <a href={`mailto:${row.email}`}>{row.email}</a> : <span className="tq-muted">Không có email</span>}
									</div>
									<div className="tq-dk-what">
										{query.eventId ? null : (
											<span>
												{row.eventTitle}, {dateVn(row.eventDate)}
											</span>
										)}
										<span>{row.participants} người</span>
										<span className="tq-muted">Đăng ký {when(row.createdAt)}</span>
										{mail ? <Badge tone={mail.tone}>{mail.text}</Badge> : null}
									</div>
									<div className="tq-dk-do">
										{can("registrations", "update") ? (
											<StatusPicker
												key={row.version}
												row={row}
												busy={busy !== null}
												onSave={(status) => void act(row.id, () => api("PATCH", `registrations/${row.id}`, { status, version: row.version }), `${row.fullName}: ${STATUS[status].toLocaleLowerCase("vi")}.`)}
											/>
										) : (
											<Badge tone={row.status === "confirmed" ? "ok" : row.status === "cancelled" ? "warn" : "neutral"}>{STATUS[row.status]}</Badge>
										)}
										{can("registrations", "delete") && asking !== row.id ? (
											<Button variant="secondary" disabled={busy !== null} data-focus={`dk-xoa-${row.id}`} aria-label={`Xóa đăng ký của ${row.fullName}`} onClick={() => (setAsking(row.id), land([at(`dk-giu-${row.id}`)]))}>
												Xóa
											</Button>
										) : null}
									</div>
									{message.id === row.id ? (
										<div className="tq-dk-note" data-focus={`dk-ket-qua-${row.id}`} tabIndex={-1}>
											<Feedback notice={message.notice} error={message.error} />
										</div>
									) : null}
									{row.note ? <p className="tq-dk-note">Ghi chú: {row.note}</p> : null}
									{asking === row.id ? (
										<div className="tq-alert tq-alert--warning tq-dk-ask" role="alert">
											<p>Xóa hẳn đăng ký của {row.fullName}? Thông tin bị xóa khỏi hệ thống và không lấy lại được.</p>
											<span className="tq-actions">
												<Button variant="danger" busy={busy === row.id} onClick={() => act(row.id, () => api("DELETE", `registrations/${row.id}`), "Đã xóa hẳn đăng ký.", true)}>
													Xóa hẳn
												</Button>
												<Button variant="secondary" data-focus={`dk-giu-${row.id}`} disabled={busy === row.id} onClick={() => (setAsking(null), land([at(`dk-xoa-${row.id}`)]))}>
													Giữ lại
												</Button>
											</span>
										</div>
									) : null}
								</li>
							);
						})}
					</ul>
					<Pager page={result.page} pageSize={result.pageSize} total={result.total} onPage={(page) => setQuery({ ...query, page })} />
				</>
			)}
		</>
	);
}
