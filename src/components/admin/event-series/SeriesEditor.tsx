"use client";

// /quan-tri/khoa-tu/[id]: the holdings of one occasion by year, the form that makes this year's (with the frame of an earlier one when wanted),
// and the occasion's own name, words, picture and state.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { InstanceDetail, SeriesDetail } from "@/admin/eventSeries/types";
import { dateRange } from "@/libs/eventSeries/document";
import { api, ApiClientError } from "../api";
import { useAdmin } from "../AdminProvider";
import { useLoader } from "../media/imageTools";
import { Feedback, PictureField, type Picture } from "../special/kit";
import { Alert, Badge, Button, errorText, fieldErrors, Loading, PageHeader, SelectField, TextArea, TextField } from "../ui";
import { LeaveNotice, useLeaveGuard } from "../useLeaveGuard";
import { AskDelete, at, atPath, Disclosure, KeepFocus, must, OutLink, useLanding } from "./kit";
import { byYear, lastDayLike, STATUS_LABELS, STATUS_TONES } from "./logic";
import { useTabTitle } from "./useTabTitle";

const back = (
	<Link href="/quan-tri/khoa-tu" className="tq-back">
		← Dòng sự kiện và khóa tu
	</Link>
);

export function SeriesEditor({ id }: { id: string }) {
	const loaded = useLoader(() => api<SeriesDetail>("GET", `event-series/${encodeURIComponent(id)}`), `event-series-${id}`);
	if (loaded.error) {
		return (
			<>
				<PageHeader title="Dòng sự kiện" back={back} />
				<Alert kind="error">{loaded.error}</Alert>
				<Button variant="secondary" onClick={loaded.reload}>
					Thử lại
				</Button>
			</>
		);
	}
	if (!loaded.data) return <Loading />;
	return <SeriesScreen key={loaded.data.version} series={loaded.data} onReload={loaded.reload} />;
}

function SeriesScreen({ series, onReload }: { series: SeriesDetail; onReload: () => void }) {
	const { can } = useAdmin();
	const [title, setTitle] = useState(series.title);
	const [typing, setTyping] = useState({ holding: false, info: false });
	const guard = useLeaveGuard(typing.holding || typing.info);
	const years = byYear(series.instances);
	useTabTitle(title);
	return (
		<div className="tq-kt">
			<PageHeader title={title} back={back}>
				{series.status === "published" ? null : <Badge>Đang ẩn</Badge>}
				{series.status === "published" && series.liveCount > 0 ? (
					<OutLink className="tq-btn tq-btn--secondary" to={series.publicPath}>
						Xem dòng thời gian
					</OutLink>
				) : null}
			</PageHeader>
			<LeaveNotice guard={guard} />
			<section className="tq-panel" aria-labelledby="kt-cac-ky">
				<h2 className="tq-h2" id="kt-cac-ky">
					Các kỳ ({series.instances.length})
				</h2>
				{years.length === 0 ? <p>Chưa có kỳ nào. Tạo kỳ đầu tiên ở ngay bên dưới.</p> : null}
				{years.map(({ year, rows }) => (
					<div key={year} className="tq-kt-year">
						<h3>{year}</h3>
						<ul className="tq-kt-list">
							{rows.map((row) => (
								<li key={row.id} className="tq-kt-row">
									<span className="tq-kt-row-text">
										<Link className="tq-kt-row-link" href={`/quan-tri/khoa-tu/ky/${encodeURIComponent(row.id)}`}>
											{row.title}
										</Link>
										<span className="tq-muted">{dateRange(row)}</span>
									</span>
									<span className="tq-actions">
										<Badge tone={STATUS_TONES[row.status]}>{STATUS_LABELS[row.status]}</Badge>
										{row.status === "published" && row.hasChanges ? <Badge tone="warn">Có phần chưa xuất bản</Badge> : null}
									</span>
								</li>
							))}
						</ul>
					</div>
				))}
				{can("eventSeries", "create") ? <NewInstance series={series} onTyping={(holding) => setTyping((old) => (old.holding === holding ? old : { ...old, holding }))} /> : null}
			</section>
			<SeriesInfo series={series} onReload={onReload} onTitle={setTitle} onTyping={(info) => setTyping((old) => (old.info === info ? old : { ...old, info }))} />
		</div>
	);
}

function NewInstance({ series, onTyping }: { series: SeriesDetail; onTyping: (typing: boolean) => void }) {
	const router = useRouter();
	const [open, setOpen] = useState(series.instances.length === 0);
	const [title, setTitle] = useState("");
	const [named, setNamed] = useState(false);
	const [startDate, setStart] = useState("");
	/** Empty until the person sets it: then the holding lasts as long as the one it is copied from, or one day. */
	const [typedEnd, setEnd] = useState("");
	const [copyFrom, setCopyFrom] = useState(byYear(series.instances)[0]?.rows[0].id ?? "");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [fields, setFields] = useState<Record<string, string>>({});
	const land = useLanding();
	/** To the first field that is wrong, or else to `other`. */
	const toWrong = (wrong: Record<string, string>, other: string) => land([...["startDate", "endDate", "title", "copyFrom"].filter((key) => wrong[key]).map((key) => atPath(`moi.${key}`)), at(other)]);
	const endDate = typedEnd || lastDayLike(startDate, series.instances.find((row) => row.id === copyFrom));

	async function create(event: FormEvent) {
		event.preventDefault();
		const wrong = { ...(title.trim() ? {} : { title: "Nhập tên kỳ." }), ...(startDate ? {} : { startDate: "Chọn ngày bắt đầu." }), ...(endDate && endDate < startDate ? { endDate: "Ngày kết thúc không được trước ngày bắt đầu." } : {}) };
		setFields(wrong);
		if (Object.keys(wrong).length) return toWrong(wrong, "luu-ky-moi");
		setBusy(true);
		setError("");
		try {
			const made = await api<InstanceDetail>("POST", `event-series/${encodeURIComponent(series.id)}/instances`, { title: title.trim(), startDate, endDate, ...(copyFrom ? { copyFrom } : {}) });
			onTyping(false);
			router.push(`/quan-tri/khoa-tu/ky/${encodeURIComponent(made.id)}`);
		} catch (caught) {
			setError(errorText(caught));
			const refused = fieldErrors(caught);
			setFields(refused);
			setBusy(false);
			toWrong(refused, "luu-ky-moi");
		}
	}
	if (!open) return <Button data-focus="mo-ky-moi" onClick={() => (setOpen(true), land([atPath("moi.startDate")]))}>Tạo kỳ mới</Button>;
	return (
		<form className="tq-kt-group" onSubmit={create} noValidate aria-labelledby="kt-ky-moi">
			<h3 id="kt-ky-moi">Kỳ mới</h3>
			{error ? <Alert kind="error">{error}</Alert> : null}
			<div className="tq-kt-two">
				<TextField
					{...must("Ngày bắt đầu")}
					data-path="moi.startDate"
					type="date"
					value={startDate}
					error={fields.startDate}
					onChange={(e) => {
						const day = e.target.value;
						setStart(day);
						if (typedEnd && typedEnd < day) setEnd("");
						if (!named) setTitle(day ? `${series.title} ${day.slice(0, 4)}` : "");
						onTyping(true);
					}}
				/>
				<TextField label="Ngày kết thúc" data-path="moi.endDate" type="date" value={endDate} min={startDate} error={fields.endDate} onChange={(e) => setEnd(e.target.value)} />
			</div>
			<TextField
				{...must("Tên kỳ")}
				data-path="moi.title"
				value={title}
				maxLength={160}
				error={fields.title}
				placeholder={`${series.title} 2026`}
				hint="Tự điền theo năm, sửa được."
				onChange={(e) => {
					setTitle(e.target.value);
					setNamed(e.target.value.trim() !== "");
					onTyping(true);
				}}
			/>
			{series.instances.length ? (
				<SelectField label="Chép khung từ kỳ trước" data-path="moi.copyFrom" value={copyFrom} error={fields.copyFrom} onChange={(e) => setCopyFrom(e.target.value)} hint="Chép loại sự kiện, địa điểm, các buổi, bài dẫn nhập và thẻ. Không chép pháp thoại, ảnh, bài tin.">
					<option value="">Không chép, bắt đầu trống</option>
					{byYear(series.instances).flatMap((year) =>
						year.rows.map((row) => (
							<option key={row.id} value={row.id}>
								{row.title}
							</option>
						)),
					)}
				</SelectField>
			) : null}
			<div className="tq-actions">
				<Button type="submit" data-focus="luu-ky-moi" busy={busy}>
					Tạo kỳ và soạn nội dung
				</Button>
				{series.instances.length ? (
					<Button
						variant="secondary"
						onClick={() => {
							setOpen(false);
							onTyping(false);
							land([at("mo-ky-moi")]);
						}}
					>
						Đóng
					</Button>
				) : null}
			</div>
		</form>
	);
}

function SeriesInfo({ series, onReload, onTitle, onTyping }: { series: SeriesDetail; onReload: () => void; onTitle: (title: string) => void; onTyping: (typing: boolean) => void }) {
	const router = useRouter();
	const { can } = useAdmin();
	const [version, setVersion] = useState(series.version);
	const [info, setInfo] = useState({ title: series.title, slug: series.slug, description: series.description, status: series.status });
	const [cover, setCover] = useState<Picture | null>(series.coverMediaId ? { id: series.coverMediaId, url: series.coverUrl ?? "" } : null);
	const [busy, setBusy] = useState("");
	const [error, setError] = useState("");
	const [notice, setNotice] = useState("");
	const [conflict, setConflict] = useState(false);
	const [fields, setFields] = useState<Record<string, string>>({});
	const land = useLanding();
	// Holdings on the site change with their series, so then only someone who may publish edits it.
	const lockedLive = series.liveCount > 0 && !can("eventSeries", "publish");
	const editable = can("eventSeries", "update") && !lockedLive;
	const put = (part: Partial<typeof info>) => {
		setInfo((old) => ({ ...old, ...part }));
		setNotice("");
		onTyping(true);
	};

	async function save(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setBusy("save");
		setError("");
		setNotice("");
		setFields({});
		try {
			const saved = await api<SeriesDetail>("PUT", `event-series/${encodeURIComponent(series.id)}`, { version, ...info, coverMediaId: cover?.id ?? null });
			setVersion(saved.version);
			setInfo({ title: saved.title, slug: saved.slug, description: saved.description, status: saved.status });
			setNotice("Đã lưu thông tin dòng.");
			onTitle(saved.title);
			onTyping(false);
		} catch (caught) {
			if (caught instanceof ApiClientError && caught.code === "conflict") {
				setConflict(true);
				land([at("dong-xung-dot")]);
			} else if (caught instanceof ApiClientError && caught.code === "slug_locked") {
				// said at the field it is about, which gets the focus
				setFields({ slug: errorText(caught) });
				land([atPath("slug")]);
			} else {
				const wrong = fieldErrors(caught);
				setError(errorText(caught));
				setFields(wrong);
				land(["title", "slug", "description", "status"].filter((key) => wrong[key]).map((key) => atPath(key)));
			}
		} finally {
			setBusy("");
			land([at("luu-dong")], "if-lost");
		}
	}
	async function remove() {
		setBusy("delete");
		setError("");
		try {
			await api("DELETE", `event-series/${encodeURIComponent(series.id)}`);
			onTyping(false);
			router.replace("/quan-tri/khoa-tu");
		} catch (caught) {
			setError(errorText(caught));
			setBusy("");
			land([at("dong-ket-qua")]);
		}
	}

	return (
		<Disclosure title="Thông tin dòng sự kiện">
			{conflict ? (
				<div className="tq-alert tq-alert--warning" role="alert" data-focus="dong-xung-dot" tabIndex={-1}>
					<p className="tq-kt-ask">Người khác vừa sửa dòng này nên phần của bạn chưa được lưu. Chữ bạn nhập vẫn còn ở dưới; hãy chép lại chỗ cần giữ trước khi tải bản mới.</p>
					<Button
						variant="secondary"
						onClick={() => {
							onTyping(false);
							onReload();
						}}
					>
						Tải bản mới nhất
					</Button>
				</div>
			) : null}
			<form onSubmit={save} noValidate>
				<div data-focus="dong-ket-qua" tabIndex={-1}>
					<Feedback error={error} notice={notice} />
				</div>
				{editable ? null : <Alert kind="info">{lockedLive && can("eventSeries", "update") ? "Dòng này đang có kỳ hiện trên trang. Chỉ người có quyền xuất bản mới sửa được." : "Bạn chỉ xem được thông tin dòng này."}</Alert>}
				<fieldset className="tq-kt-fields" disabled={!editable}>
					<legend className="tq-gal-sr">Thông tin dòng sự kiện</legend>
					<TextField {...must("Tên dòng")} data-path="title" value={info.title} maxLength={160} error={fields.title} onChange={(e) => put({ title: e.target.value })} />
					<TextField label="Đường dẫn của dòng" data-path="slug" disabled={series.slugLocked} value={info.slug} maxLength={120} error={fields.slug} onChange={(e) => put({ slug: e.target.value })} hint={series.slugLocked ? "Dòng đã có kỳ từng hiện trên trang nên đường dẫn được giữ nguyên, để link đã chia sẻ không hỏng." : `Trang của dòng: /khoa-tu/${info.slug}`} />
					<TextArea label="Giới thiệu" data-path="description" rows={4} value={info.description} maxLength={2000} error={fields.description} onChange={(e) => put({ description: e.target.value })} />
					<KeepFocus>
						<PictureField
							label="Ảnh bìa của dòng"
							value={cover}
							disabled={!editable}
							error={fields.coverMediaId}
							onChange={(value) => {
								setCover(value);
								put({});
							}}
						/>
					</KeepFocus>
					<SelectField label="Trạng thái" data-path="status" value={info.status} error={fields.status} onChange={(e) => put({ status: e.target.value as typeof info.status })} hint="Ẩn dòng thì mọi kỳ của dòng cũng không mở được trên trang.">
						<option value="published">Hiện trên trang</option>
						<option value="draft">Ẩn</option>
					</SelectField>
				</fieldset>
				{editable ? (
					<Button type="submit" data-focus="luu-dong" busy={busy === "save"}>
						Lưu thông tin dòng
					</Button>
				) : null}
			</form>
			{can("eventSeries", "delete") ? (
				<div className="tq-kt-step tq-kt-step--apart">
					{series.instances.length ? <p className="tq-hint">Muốn xóa dòng này, hãy xóa các kỳ của nó trước.</p> : <AskDelete what="dòng sự kiện" busy={busy === "delete"} onConfirm={() => void remove()} />}
				</div>
			) : null}
		</Disclosure>
	);
}
