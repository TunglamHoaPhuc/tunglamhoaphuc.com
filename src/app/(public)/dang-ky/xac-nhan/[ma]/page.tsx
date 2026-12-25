// CK-01.1: trang xác nhận, mở bằng mã ngẫu nhiên 256 bit chỉ người gửi biểu mẫu nhận được. Chỉ hiện mã đăng ký và thông tin buổi tu; không họ tên,
// điện thoại hay email, để ai lỡ có đường dẫn cũng không biết là của ai. Không lưu đệm, không cho máy tìm kiếm, không gửi địa chỉ này đi nơi khác.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AddToCalendar } from "@/components/public/AddToCalendar";
import PlainHero from "@/components/public/PlainHero";
import { entryEnded } from "@/lib/calendar/calendar-entry";
import { courseDays, courseTimes } from "@/lib/dang-ky/format";
import { isConfirmCode } from "@/lib/dang-ky/protect";
import { STATUS_TEXT } from "@/lib/dang-ky/rules";
import { readConfirmation } from "@/lib/dang-ky/store";
import { canonicalUrl } from "@/lib/site-url";
import { siteDb } from "@/lib/v3-db";
import { liveCalendarEntry } from "@/lib/v3-live";

export const dynamic = "force-dynamic";

// Địa chỉ của trang này không được lặp lại ở đâu: canonical là trang biểu mẫu (bố cục gốc mặc định cho mỗi trang tự trỏ về mình).
export const metadata: Metadata = { title: "Xác nhận đăng ký khóa tu", alternates: { canonical: canonicalUrl("/dang-ky") }, robots: { index: false, follow: false }, referrer: "no-referrer" };

const AVO = { fontFamily: "'UTM Avo', sans-serif" } as const;
const SECOND =
	"inline-flex items-center justify-center min-h-12 px-7 rounded-full border border-[#F2C14E]/60 text-[#FFE5A3] hover:border-[#FFDE59] hover:text-white text-base transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFDE59]";

export default async function ConfirmationPage({ params }: { params: Promise<{ ma: string }> }) {
	const { ma } = await params;
	const found = isConfirmCode(ma) ? await readConfirmation(await siteDb(), ma) : null;
	if (!found) notFound();
	const { code, status, course, live } = found;
	const cancelled = status === "cancelled";
	const entry = live && !cancelled ? await liveCalendarEntry(course.id).catch(() => null) : null;
	const facts = [
		["Khóa tu", course.title],
		["Thời gian", [courseDays(course), courseTimes(course)].filter(Boolean).join(" · ")],
		["Địa điểm", course.location],
		["Trạng thái", STATUS_TEXT[status] ?? STATUS_TEXT.new],
	].filter(([, value]) => value);

	return (
		<div className="min-h-screen bg-[#2A1D14] text-[#e3d2c1] selection:bg-[#F2C14E] selection:text-black pb-12 md:pb-16">
			<PlainHero title={cancelled ? "Đăng ký đã hủy" : "Đã nhận đăng ký"} />
			<div className="max-w-[860px] mx-auto px-4 md:px-10 mt-6 flex flex-col gap-8" style={AVO}>
				<div className="text-center flex flex-col items-center gap-2">
					<p className="text-base text-[#cbb898]">Mã đăng ký</p>
					<p className="text-3xl sm:text-4xl tracking-wider text-[#FFDE59] whitespace-nowrap" translate="no">
						{code}
					</p>
					{cancelled ? null : <p className="text-base leading-relaxed max-w-[46ch]">Quý vị lưu lại mã này, ví dụ bằng ảnh chụp màn hình, để nhà chùa tra cứu khi cần.</p>}
				</div>

				<dl className="m-0 border-t border-[#F2C14E]/30">
					{facts.map(([name, value]) => (
						<div key={name} className="grid grid-cols-1 sm:grid-cols-[10rem_minmax(0,1fr)] gap-x-6 gap-y-0.5 py-3.5 border-b border-[#F2C14E]/15">
							<dt className="text-base text-[#cbb898]">{name}</dt>
							<dd className="m-0 min-w-0 break-words text-base text-[#FFF3D6] leading-relaxed">{value}</dd>
						</div>
					))}
				</dl>
				{live ? null : <p className="text-base leading-relaxed">Buổi tu này hiện không còn trên lịch. Quý vị vui lòng liên hệ nhà chùa để biết thêm.</p>}

				<div className="flex flex-wrap items-center gap-3">
					{entry ? (
						<AddToCalendar
							entry={entry}
							ended={entryEnded(entry)}
							className="inline-flex items-center justify-center gap-2 min-h-12 px-7 rounded-full bg-[#F2C14E] hover:bg-[#FFDE59] text-[#1A120B] text-base cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFDE59]"
						/>
					) : null}
					{live ? (
						<Link href={`/lich-tu-hoc/${encodeURIComponent(course.slug)}`} prefetch={false} className={SECOND}>
							Xem chi tiết buổi tu
						</Link>
					) : null}
					<Link href="/lien-he" prefetch={false} className={SECOND}>
						Liên hệ nhà chùa
					</Link>
				</div>
			</div>
		</div>
	);
}
