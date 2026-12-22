// "Thuộc khóa tu …": khối nhỏ ở trang chi tiết lịch, Dòng Chảy và Trí Tuệ khi bài hay sự kiện thuộc một kỳ đang hiện. Không thuộc kỳ nào thì
// không vẽ gì. Dùng lớp Tailwind và màu của chính các trang đó, nên không nạp thêm CSS.
import Link from "next/link";
import type { HoldingRef } from "@/lib/event-series/read";

export function HoldingNote({ holding }: { holding: HoldingRef | null }) {
	if (!holding) return null;
	return (
		<aside aria-label="Khóa tu của bài này" className="w-full rounded-2xl border border-[#F2C14E]/40 bg-[#1F1109]/90 px-5 py-2 text-[#e3d2c1]" style={{ fontFamily: "'UTM Avo', sans-serif" }}>
			<p className="text-base leading-relaxed">
				Thuộc khóa tu{" "}
				<Link href={holding.path} prefetch={false} className="inline-flex min-h-11 items-center font-bold text-[#FFDE59] underline underline-offset-4 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F2C14E]">{holding.title}</Link>
				<span className="whitespace-nowrap"> ({holding.dates})</span>
			</p>
			<p className="text-sm">
				<Link href={holding.seriesPath} prefetch={false} className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-[#FFDE59] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F2C14E]">Xem {holding.seriesTitle} các năm</Link>
			</p>
		</aside>
	);
}
