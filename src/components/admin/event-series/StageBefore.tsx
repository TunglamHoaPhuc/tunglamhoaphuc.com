"use client";

// "Trước khóa tu": what the calendar needs (kind, sessions with their hours, place, announcement) and the introduction of the holding's page.
import { api } from "../api";
import { useAdmin } from "../AdminProvider";
import { RichEditor } from "../content/RichEditor";
import { useLoader } from "../media/imageTools";
import { PictureField } from "../special/kit";
import { Button, Field, SelectField, TextArea, TextField } from "../ui";
import { at, atPath, KeepFocus, useLanding, useUndo, type DocForm } from "./kit";
import { blankSession, putBack } from "./logic";

type Category = { id: string; name: string };

export function StageBefore({ form }: { form: DocForm }) {
	const { doc, set, update, error, readOnly } = form;
	const { can } = useAdmin();
	const mayList = can("events", "view");
	const categories = useLoader(() => (mayList ? api<{ categories: Category[] }>("GET", "events/categories") : Promise.resolve({ categories: [] })), `kt-event-categories-${mayList}`);
	const options = categories.data?.categories ?? [];
	const linked = doc.linked.some((item) => item.type === "event");
	const oneDay = doc.startDate === doc.endDate;
	const cover = doc.coverMediaId ? { id: doc.coverMediaId, url: form.media[doc.coverMediaId]?.thumbUrl || form.media[doc.coverMediaId]?.url || "" } : null;
	const land = useLanding();
	const undo = useUndo(form.epoch);
	const setSession = (index: number, change: Partial<(typeof doc.sessions)[number]>) => set("sessions", doc.sessions.map((session, i) => (i === index ? { ...session, ...change } : session)));

	function removeSession(index: number) {
		const session = doc.sessions[index];
		update((now) => ({ ...now, sessions: now.sessions.filter((_, i) => i !== index) }));
		if (blankSession(session)) return land([at(`bo-buoi-${Math.min(index, doc.sessions.length - 2)}`), at("them-buoi")]);
		const back = () => update((now) => ({ ...now, sessions: putBack(now.sessions, index, session) }));
		undo.offer(`Đã bỏ buổi ${index + 1}${session.label.trim() ? ` (${session.label.trim()})` : ""}.`, index, back, [atPath(`sessions.${index}.label`), at("them-buoi")]);
	}

	return (
		<fieldset className="tq-kt-fields" disabled={readOnly}>
			<legend className="tq-gal-sr">Trước khóa tu</legend>
			<div className="tq-kt-two">
				<SelectField
					label="Loại sự kiện"
					data-path="eventCategoryId"
					value={doc.eventCategoryId ?? ""}
					onChange={(e) => set("eventCategoryId", e.target.value || null)}
					error={error("eventCategoryId") ?? (categories.error ? `Không tải được danh sách loại. ${categories.error}` : undefined)}
					hint={linked ? "Kỳ này dùng sự kiện đã gắn sẵn, nên loại ở đây không ghi vào lịch." : mayList ? undefined : "Bạn chưa có quyền xem mục Lịch tu học nên chưa chọn được loại."}
				>
					<option value="">Chưa chọn</option>
					{options.map((item) => (
						<option key={item.id} value={item.id}>
							{item.name}
						</option>
					))}
					{doc.eventCategoryId && !options.some((item) => item.id === doc.eventCategoryId) ? <option value={doc.eventCategoryId}>Loại đã chọn trước đó</option> : null}
				</SelectField>
				<TextField label="Địa điểm" data-path="location" value={doc.location} onChange={(e) => set("location", e.target.value)} error={error("location")} maxLength={200} placeholder="Chính điện chùa Tùng Lâm Hòa Phúc" />
			</div>
			<TextArea label="Thông báo" data-path="description" rows={5} value={doc.description} onChange={(e) => set("description", e.target.value)} error={error("description")} maxLength={2000} hint="Vài câu mời đại chúng. Hiện ở lịch tu học và trong lời chia sẻ Facebook." />

			<fieldset className="tq-kt-group" data-path="sessions" tabIndex={-1}>
				<legend className="tq-label">Các buổi</legend>
				{doc.sessions.length === 0 ? <p className="tq-hint">Chưa có buổi nào. Có ngày giờ từng buổi thì người xem thêm được vào lịch của họ và được nhắc trước.</p> : <p className="tq-hint">Mỗi buổi cần có giờ bắt đầu.</p>}
				{doc.sessions.map((session, index) => (
					<div className={`tq-kt-session${oneDay ? " tq-kt-session--day" : ""}`} key={index} role="group" aria-label={`Buổi ${index + 1}`}>
						<TextField label={`Tên buổi ${index + 1}`} data-path={`sessions.${index}.label`} value={session.label} onChange={(e) => setSession(index, { label: e.target.value })} error={error(`sessions.${index}.label`)} maxLength={60} placeholder="Khai khóa" />
						{oneDay && session.date === doc.startDate ? null : (
							<TextField label={`Ngày buổi ${index + 1}`} type="date" data-path={`sessions.${index}.date`} value={session.date} min={doc.startDate} max={doc.endDate} onChange={(e) => setSession(index, { date: e.target.value })} error={error(`sessions.${index}.date`)} />
						)}
						<TextField label={`Bắt đầu buổi ${index + 1}`} type="time" aria-required="true" data-path={`sessions.${index}.start`} value={session.start} onChange={(e) => setSession(index, { start: e.target.value })} error={error(`sessions.${index}.start`)} />
						<TextField label={`Kết thúc buổi ${index + 1}`} type="time" data-path={`sessions.${index}.end`} value={session.end} onChange={(e) => setSession(index, { end: e.target.value })} error={error(`sessions.${index}.end`)} />
						<Button variant="secondary" data-focus={`bo-buoi-${index}`} onClick={() => removeSession(index)} aria-label={`Bỏ buổi ${index + 1}`}>
							Bỏ buổi
						</Button>
					</div>
				))}
				{undo.line}
				{error("sessions") ? <p className="tq-field-error">{error("sessions")}</p> : null}
				<Button
					variant="secondary"
					data-focus="them-buoi"
					data-goto=""
					disabled={doc.sessions.length >= 12}
					onClick={() => {
						// Most often the next session is on the day of the last one.
						const date = doc.sessions[doc.sessions.length - 1]?.date ?? doc.startDate;
						set("sessions", [...doc.sessions, { label: "", date, start: "", end: "" }]);
						// The twelfth switches this button off.
						land([atPath(`sessions.${doc.sessions.length}.label`)], "if-lost");
					}}
				>
					Thêm buổi
				</Button>
			</fieldset>

			<div data-path="coverMediaId">
				<KeepFocus>
					<PictureField label="Ảnh bìa" value={cover} disabled={readOnly} error={error("coverMediaId")} onChange={(value) => {
						if (value) form.addMedia({ [value.id]: { url: value.url, thumbUrl: value.url } });
						set("coverMediaId", value?.id ?? null);
					}} />
				</KeepFocus>
			</div>

			<div data-path="introHtml">
				<Field label="Bài dẫn nhập (không bắt buộc)" error={error("introHtml")} hint="Ý nghĩa ngày lễ, chương trình, điều cần chuẩn bị. Chỉ hiện ở trang của kỳ.">
					{() => <RichEditor key={`intro-${form.epoch}`} initial={doc.introHtml} label="Bài dẫn nhập" readOnly={readOnly} onChange={(value) => set("introHtml", value.html)} />}
				</Field>
			</div>
		</fieldset>
	);
}
