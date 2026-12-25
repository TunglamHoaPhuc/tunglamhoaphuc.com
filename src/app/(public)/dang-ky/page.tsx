// CK-01.1: đăng ký khóa tu. Chỉ có biểu mẫu khi admin đang mở đăng ký cho ít nhất một buổi; không thì dẫn về lịch tu học.
// Mỗi lần mở là một thẻ biểu mẫu mới, nên trang không bao giờ được lưu đệm (Cache-Control ở next.config.ts).
import type { Metadata } from "next";
import Link from "next/link";
import PlainHero from "@/components/public/PlainHero";
import { courseDays, courseTimes } from "@/lib/dang-ky/format";
import { issueToken } from "@/lib/dang-ky/protect";
import { keepDays, openCourses, saltOfToday } from "@/lib/dang-ky/store";
import { siteDb } from "@/lib/v3-db";
import { pageMetadata } from "@/lib/v3-seo";
import RegisterForm, { type CourseChoice } from "./RegisterForm";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({ title: "Đăng ký khóa tu", description: "Đăng ký tham dự khóa tu tại Tùng Lâm Hòa Phúc.", path: "/dang-ky" });

const AVO = { fontFamily: "'UTM Avo', sans-serif" } as const;

/** Các khóa đang mở cùng thẻ biểu mẫu; rỗng khi không khóa nào mở hoặc D1 chưa sẵn sàng. */
async function load(): Promise<{ courses: CourseChoice[]; days: number; token: string }> {
	const none = { courses: [], days: 0, token: "" };
	const db = await siteDb();
	const now = new Date();
	const open = await openCourses(db, now);
	if (!db || !open.length) return none;
	try {
		const days = await keepDays(db);
		const token = await issueToken(await saltOfToday(db, now), days, now);
		return { courses: open.map((course) => ({ id: course.id, slug: course.slug, title: course.title, days: courseDays(course), times: courseTimes(course), location: course.location })), days, token };
	} catch {
		console.error("[dang-ky] Không mở được biểu mẫu");
		return none;
	}
}

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ khoa?: string | string[] }> }) {
	const wanted = [(await searchParams).khoa].flat()[0] ?? "";
	const { courses, days, token } = await load();
	const chosen = courses.find((course) => course.slug === wanted);
	const missed = wanted !== "" && !chosen;

	return (
		<div className="min-h-screen bg-[#2A1D14] text-[#e3d2c1] selection:bg-[#F2C14E] selection:text-black pb-12 md:pb-16">
			<PlainHero title="Đăng ký khóa tu" />
			<div className="max-w-[860px] mx-auto px-4 md:px-10 mt-6" style={AVO}>
				{missed ? (
					<p role="status" className="mb-6 rounded-2xl border border-[#F2C14E]/40 bg-[#25170E] p-4 text-base">
						Khóa tu Quý vị chọn hiện không nhận đăng ký.
					</p>
				) : null}
				{courses.length ? (
					<RegisterForm courses={courses} selected={chosen?.id ?? (courses.length === 1 && !missed ? courses[0].id : "")} days={days} token={token} />
				) : (
					<div className="text-center flex flex-col items-center gap-5 py-6">
						<p className="text-base md:text-lg leading-relaxed max-w-[52ch]">Hiện chưa có khóa tu nào nhận đăng ký qua trang web. Kính mời Quý vị xem lịch tu học để biết các buổi sắp tới.</p>
						<div className="flex flex-wrap justify-center gap-3">
							<Link href="/lich-tu-hoc" className="inline-flex items-center justify-center min-h-12 px-7 rounded-full bg-[#F2C14E] hover:bg-[#FFDE59] text-[#1A120B] text-base transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFDE59]">
								Xem lịch tu học
							</Link>
							<Link href="/lien-he" className="inline-flex items-center justify-center min-h-12 px-7 rounded-full border border-[#F2C14E]/60 text-[#FFE5A3] hover:border-[#FFDE59] hover:text-white text-base transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFDE59]">
								Liên hệ nhà chùa
							</Link>
						</div>
					</div>
				)}
			</div>
		</div>
	);
}
