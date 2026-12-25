"use client";

// RV-24.6: khung tìm trong sách. Mã này và kết quả chỉ tải khi mở ô tìm; lời văn cả sách ở lại máy chủ (/api/public/sach/<slug>/tim).
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { MAX_Q, MIN_Q, type BookSearch } from "@/lib/books/search";

type Answer = { q: string; data?: BookSearch; error?: string };

const part = (text: string) => encodeURIComponent(text).replace(/-/g, "%2D");
/**
 * Mở chương ngay tại đoạn tìm thấy: trình duyệt tự cuộn tới và tô chữ đó; trình duyệt cũ, hay chữ không khớp, thì mở đầu chương. Kèm vài chữ
 * đứng sau (hoặc trước) để trúng lời văn, không trúng tên chương ở mục lục.
 */
export function toMatch({ href, before, match, after }: Pick<BookSearch["hits"][number], "href" | "before" | "match" | "after">): string {
	const words = (text: string) => text.replace(/…|\.{3}/g, " ").trim().split(/\s+/).filter(Boolean);
	// Chữ dính liền ngay sau hay ngay trước là phần còn lại của cùng một từ: khớp nguyên từ không được, nên không đoán.
	const next = /^\s/.test(after) ? words(after).slice(0, 3).join(" ") : "";
	const previous = /\s$/.test(before) ? words(before).slice(-3).join(" ") : "";
	const text = next ? `${part(match)},-${part(next)}` : previous ? `${part(previous)}-,${part(match)}` : part(match);
	return `${href}#:~:text=${text}`;
}

export default function SearchPanel({ slug, onClose, onPick }: { slug: string; onClose: () => void; onPick: () => void }) {
	const [typed, setTyped] = useState("");
	const [answer, setAnswer] = useState<Answer | null>(null);
	const [retry, setRetry] = useState(0);
	const input = useRef<HTMLInputElement>(null);
	const q = typed.trim().replace(/\s+/g, " ");
	const asked = q.length >= MIN_Q;

	useEffect(() => input.current?.focus(), []);

	// Gõ xong 350 ms mới tìm, như ô tìm của trang danh sách.
	useEffect(() => {
		if (!asked) return;
		const stop = new AbortController();
		const timer = setTimeout(async () => {
			try {
				const response = await fetch(`/api/public/sach/${encodeURIComponent(slug)}/tim?q=${encodeURIComponent(q)}`, { signal: stop.signal });
				const body = (await response.json()) as BookSearch & { message?: string };
				setAnswer(response.ok ? { q, data: body } : { q, error: body.message || "Chưa tìm được. Mời bạn thử lại." });
			} catch {
				if (!stop.signal.aborted) setAnswer({ q, error: "Chưa tìm được. Mời bạn kiểm tra kết nối rồi thử lại." });
			}
		}, 350);
		return () => {
			clearTimeout(timer);
			stop.abort();
		};
	}, [slug, q, asked, retry]);

	const busy = asked && answer?.q !== q;
	const data = asked ? answer?.data : undefined;
	const error = asked && !busy ? answer?.error : undefined;
	const status = !asked ? "Gõ ít nhất hai chữ cái, có dấu hoặc không dấu đều được." : busy ? "Đang tìm…" : error ? "" : !data?.total ? `Không thấy “${q}” trong sách này.` : `Có trong ${data.total} chương${data.total > data.hits.length ? `, hiện ${data.hits.length} chương đầu` : ""}.`;

	return (
		<section
			aria-label="Tìm trong sách"
			className="sach-tim w-full rounded-2xl border border-[#F2C14E]/35 bg-[#1A0F08] p-3 sm:p-4"
			onKeyDown={(event) => {
				if (event.key === "Escape") onClose();
			}}
		>
			<div className="flex items-center gap-2">
				<label htmlFor="sach-tim-o" className="sr-only">
					Từ cần tìm trong sách
				</label>
				<input
					ref={input}
					id="sach-tim-o"
					type="search"
					inputMode="search"
					autoComplete="off"
					maxLength={MAX_Q}
					value={typed}
					onChange={(event) => setTyped(event.target.value)}
					name="q"
					placeholder="Bồ đề tâm, hoặc bo de tam…"
					className="min-w-0 flex-1 min-h-11 rounded-xl border border-[#F2C14E]/40 bg-[#271910] px-4 text-base text-[#FFE5A3] placeholder:text-[#a8977b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F2C14E]"
				/>
				<button type="button" onClick={onClose} aria-label="Đóng ô tìm" title="Đóng" className="min-w-11 min-h-11 flex items-center justify-center rounded-xl border border-[#F2C14E]/30 bg-[#3A2718] text-[#FFE5A3] hover:bg-[#4A3220] cursor-pointer">
					<X className="w-4 h-4" aria-hidden="true" />
				</button>
			</div>
			<p role="status" aria-live="polite" className="pt-2 text-sm text-[#c9b896] empty:hidden">
				{status}
			</p>
			{error && (
				<div role="alert" className="flex flex-wrap items-center gap-3 pt-2 text-sm text-[#FFE5A3]">
					<span>{error}</span>
					<button
						type="button"
						onClick={() => {
							setAnswer(null);
							setRetry((n) => n + 1);
						}}
						className="min-h-11 rounded-xl border border-[#F2C14E]/40 bg-[#3A2718] px-4 font-bold hover:bg-[#4A3220] cursor-pointer"
					>
						Thử lại
					</button>
				</div>
			)}
			{!!data?.hits.length && (
				<ul aria-busy={busy} className="mt-2 max-h-[55svh] space-y-1 overflow-y-auto overscroll-contain">
					{data.hits.map((hit) => (
						<li key={hit.href}>
							{/* Thẻ a thường: chuyển trang bằng router không cuộn tới đoạn chữ. Khung đóng sau khi trình duyệt đã nhận cú bấm. */}
							<a href={toMatch(hit)} onClick={() => setTimeout(onPick, 0)} className="block rounded-xl px-3 py-2.5 hover:bg-[#332014] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#F2C14E]">
								<span className="block text-sm font-bold text-[#F2C14E]">
									{hit.volume && `${hit.volume}: `}
									{hit.title}
									{hit.count > 1 && <span className="font-normal text-[#c9b896]"> ({hit.count} chỗ)</span>}
								</span>
								<span className="block text-sm leading-relaxed text-[#e3d2c1] [overflow-wrap:anywhere]">
									{hit.before}
									<mark>{hit.match}</mark>
									{hit.after}
								</span>
							</a>
						</li>
					))}
				</ul>
			)}
		</section>
	);
}
