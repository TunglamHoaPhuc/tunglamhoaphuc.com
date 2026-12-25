"use client";

// CK-01.1: biểu mẫu đăng ký. Lỗi hiện ngay dưới ô và ở đầu biểu mẫu, không cửa sổ bật. Nút gửi chỉ bật khi trang đã sẵn sàng, để trình duyệt không
// bao giờ tự gửi biểu mẫu với thông tin nằm trong địa chỉ. Máy chủ kiểm lại mọi thứ.
import { useId, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { keepNote, LIMITS, readRegistration, type Errors, type Field } from "@/lib/dang-ky/rules";
import type { Reply } from "@/lib/dang-ky/submit";

export type CourseChoice = { id: string; slug: string; title: string; days: string; times: string; location: string };

const INPUT =
	"w-full min-h-12 rounded-xl bg-[#1A120B] border border-[#F2C14E]/45 px-4 py-2.5 text-base text-[#FFF3D6] hover:border-[#F2C14E]/80 focus:outline-2 focus:outline-offset-1 focus:outline-[#FFDE59] aria-invalid:border-[#FF9B85]";
const ERROR = "text-sm leading-snug text-[#FFB4A2]";
const HINT = "text-sm leading-snug text-[#cbb898]";
/** Thứ tự các ô trên trang: ô sai đầu tiên được đưa con trỏ tới. */
const ORDER: Field[] = ["eventId", "fullName", "dharmaName", "phone", "email", "participants", "note", "consent"];

const never = () => () => undefined;

type A11y = { id: string; "aria-invalid"?: true; "aria-describedby"?: string };

function Row({ label, error, hint, optional, wide, children }: { label: string; error?: string; hint?: string; optional?: boolean; wide?: boolean; children: (a11y: A11y) => ReactNode }) {
	const id = useId();
	const note = error || hint;
	return (
		<div className={`flex flex-col gap-1.5 min-w-0 ${wide ? "sm:col-span-2" : ""}`}>
			<label htmlFor={id} className="text-base text-[#FFE5A3]">
				{label}
				{optional ? <span className="text-[#cbb898]"> (không bắt buộc)</span> : null}
			</label>
			{children({ id, ...(error ? { "aria-invalid": true } : {}), ...(note ? { "aria-describedby": `${id}-note` } : {}) })}
			{note ? (
				<p id={`${id}-note`} className={error ? ERROR : HINT}>
					{note}
				</p>
			) : null}
		</div>
	);
}

export default function RegisterForm({ courses, selected, days, token }: { courses: CourseChoice[]; selected: string; days: number; token: string }) {
	const form = useRef<HTMLFormElement>(null);
	const the = useRef(token);
	const ready = useSyncExternalStore(never, () => true, () => false);
	const [eventId, setEventId] = useState(selected);
	const [consent, setConsent] = useState(false);
	const [errors, setErrors] = useState<Errors>({});
	const [message, setMessage] = useState("");
	const [busy, setBusy] = useState(false);
	const courseError = useId();
	const consentError = useId();

	const clear = (field: Field) => setErrors((old) => (old[field] ? { ...old, [field]: undefined } : old));
	const text = (name: Exclude<Field, "eventId" | "consent">) => ({ name, className: INPUT, onChange: () => clear(name) });

	/** Báo lỗi rồi đưa con trỏ tới ô sai đầu tiên; không ô nào sai thì tới câu báo. */
	function show(next: Errors, words: string) {
		setErrors(next);
		setMessage(words);
		const first = ORDER.find((name) => next[name]);
		requestAnimationFrame(() => form.current?.querySelector<HTMLElement>(first ? `[name="${first}"]` : "[data-thong-bao]")?.focus());
	}

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (busy) return;
		const typed = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
		const body = { eventId, fullName: typed.fullName, dharmaName: typed.dharmaName, phone: typed.phone, email: typed.email, participants: typed.participants, note: typed.note, consent };
		const checked = readRegistration(body);
		if (checked.errors) return show(checked.errors, "Còn ô chưa đúng. Quý vị xem lại các ô được đánh dấu.");
		setBusy(true);
		setErrors({});
		setMessage("");
		try {
			const response = await fetch("/api/dang-ky", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", cache: "no-store", body: JSON.stringify({ ...body, website: typed.website ?? "", the: the.current }) });
			const reply = (await response.json()) as Reply;
			// Giữ nút ở trạng thái đang gửi cho tới khi trang xác nhận mở.
			if (reply.ok) return window.location.assign(reply.den);
			if (reply.the) the.current = reply.the;
			show(reply.loi ?? {}, reply.thongBao);
		} catch {
			show({}, "Chưa gửi được vì mất kết nối. Quý vị kiểm tra mạng rồi bấm gửi lại; gửi lại không tạo thêm đăng ký.");
		}
		setBusy(false);
	}

	return (
		<form ref={form} method="post" onSubmit={submit} noValidate className="flex flex-col gap-8">
			{message ? (
				<p role="alert" tabIndex={-1} data-thong-bao className="rounded-xl border border-[#FF9B85]/70 bg-[#3a1c14] px-4 py-3 text-base text-[#FFE1D8]">
					{message}
				</p>
			) : null}

			<fieldset className="min-w-0 border-0 p-0 m-0" aria-describedby={errors.eventId ? courseError : undefined}>
				<legend className="text-xl text-[#FFDE59] mb-3 p-0">Khóa tu</legend>
				<div className="flex flex-col gap-3">
					{courses.map((course) => (
						<label
							key={course.id}
							className="flex items-start gap-3.5 rounded-2xl border border-[#F2C14E]/35 bg-[#25170E] p-4 cursor-pointer hover:border-[#F2C14E]/80 has-checked:border-[#FFDE59] has-checked:bg-[#33200f] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-[#FFDE59]"
						>
							<input
								type="radio"
								name="eventId"
								value={course.id}
								checked={eventId === course.id}
								onChange={() => {
									setEventId(course.id);
									clear("eventId");
								}}
								className="mt-0.5 h-5 w-5 shrink-0 accent-[#F2C14E]"
							/>
							<span className="flex flex-col gap-1 min-w-0 break-words">
								<span className="text-base text-[#FFF3D6] leading-snug">{course.title}</span>
								<span className="text-sm text-[#e3d2c1] leading-relaxed">
									{course.days}
									{course.times ? ` · ${course.times}` : ""}
								</span>
								{course.location ? <span className="text-sm text-[#cbb898] leading-relaxed">{course.location}</span> : null}
							</span>
						</label>
					))}
				</div>
				{errors.eventId ? (
					<p id={courseError} className={`${ERROR} mt-2`}>
						{errors.eventId}
					</p>
				) : null}
			</fieldset>

			<fieldset className="relative min-w-0 border-0 p-0 m-0">
				<legend className="text-xl text-[#FFDE59] mb-3 p-0">Người đăng ký</legend>
				<div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
					<Row label="Họ và tên" error={errors.fullName}>
						{(a11y) => <input {...a11y} {...text("fullName")} autoComplete="name" maxLength={LIMITS.name} required />}
					</Row>
					<Row label="Pháp danh" error={errors.dharmaName} optional>
						{(a11y) => <input {...a11y} {...text("dharmaName")} autoComplete="off" maxLength={LIMITS.dharmaName} />}
					</Row>
					<Row label="Số điện thoại" error={errors.phone}>
						{(a11y) => <input {...a11y} {...text("phone")} type="tel" inputMode="tel" autoComplete="tel" maxLength={24} required />}
					</Row>
					<Row label="Email" error={errors.email} optional>
						{(a11y) => <input {...a11y} {...text("email")} type="email" inputMode="email" autoComplete="email" spellCheck={false} maxLength={LIMITS.email} />}
					</Row>
					<Row label="Số người tham dự" error={errors.participants} hint="Tính cả người đăng ký.">
						{(a11y) => <input {...a11y} {...text("participants")} type="number" inputMode="numeric" autoComplete="off" min={1} max={LIMITS.participants} defaultValue={1} required />}
					</Row>
					<Row label="Ghi chú" error={errors.note} optional wide>
						{(a11y) => <textarea {...a11y} name="note" className={`${INPUT} min-h-28 resize-y`} rows={3} maxLength={LIMITS.note} autoComplete="off" onChange={() => clear("note")} />}
					</Row>
				</div>
				{/* Ô bẫy: người dùng và trình đọc màn hình không gặp, chỉ máy gửi rác mới điền. */}
				<div aria-hidden="true" className="absolute top-0 left-0 h-px w-px overflow-hidden opacity-0 pointer-events-none">
					<input type="text" name="website" tabIndex={-1} autoComplete="off" aria-label="Để trống ô này" />
				</div>
			</fieldset>

			<div className="flex flex-col gap-2">
				<label className="flex items-start gap-3.5 cursor-pointer text-base leading-relaxed min-h-12">
					<input
						type="checkbox"
						name="consent"
						checked={consent}
						aria-invalid={errors.consent ? true : undefined}
						aria-describedby={errors.consent ? consentError : undefined}
						onChange={(event) => {
							setConsent(event.target.checked);
							clear("consent");
						}}
						className="mt-0.5 h-5 w-5 shrink-0 accent-[#F2C14E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFDE59]"
					/>
					<span>Tôi đồng ý để nhà chùa dùng thông tin trên. {keepNote(days)}</span>
				</label>
				{errors.consent ? (
					<p id={consentError} className={ERROR}>
						{errors.consent}
					</p>
				) : null}
				<p className={HINT}>
					Muốn xem lại, sửa hay xóa thông tin đã gửi, Quý vị{" "}
					<Link href="/lien-he" prefetch={false} className="text-[#F2C14E] underline underline-offset-4 hover:text-white">
						liên hệ nhà chùa
					</Link>
					.
				</p>
			</div>

			<div className="flex flex-col gap-3">
				<button
					type="submit"
					disabled={!ready || busy}
					className="w-full sm:w-auto sm:self-start min-h-12 px-9 rounded-full bg-[#F2C14E] hover:bg-[#FFDE59] active:translate-y-px text-[#1A120B] text-base cursor-pointer transition-colors disabled:cursor-default disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFDE59]"
				>
					{busy ? "Đang gửi…" : "Gửi đăng ký"}
				</button>
				<noscript>
					<p className={HINT}>Biểu mẫu cần JavaScript. Quý vị vui lòng bật JavaScript hoặc liên hệ nhà chùa để đăng ký.</p>
				</noscript>
			</div>
		</form>
	);
}
