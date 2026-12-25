// Cuối trang chi tiết (RV-30.7), sau "Tìm hiểu thêm" có sẵn: pháp thoại chung chủ đề, các chủ đề của bài, rồi bốn trụ cột. Phần nào không có
// gì hợp thì không vẽ. Dùng lớp Tailwind và màu của chính các trang đó, nên không nạp thêm CSS.
import Link from "next/link";
import type { ReactNode } from "react";
import type { TopicRef, TalkCard as Talk } from "@/lib/topics/read";
import { PILLARS, type PillarPath } from "@/lib/topics/pillars";
import { dmy } from "@/lib/wisdom";
import { TalkCard } from "./TalkCard";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F2C14E]";

const Heading = ({ children }: { children: ReactNode }) => (
	<h2 className="border-b border-[#c8aa6e]/30 pb-3 text-2xl font-normal uppercase text-[#ffde59] sm:text-4xl" style={{ fontFamily: "'UTM ClassizismAntiqua', 'UTM Niagara', serif" }}>{children}</h2>
);

/** `current`: trụ cột của trang đang xem. */
export function EndBlock({ topics = [], talks = [], current }: { topics?: TopicRef[]; talks?: Talk[]; current: PillarPath }) {
	return (
		<div className="flex w-full flex-col gap-12 pb-12 text-left text-[#e3d2c1]" style={{ fontFamily: "'UTM Avo', sans-serif" }}>
			{talks.length ? (
				<section>
					<Heading>Pháp thoại liên quan</Heading>
					<ul className="mt-6 grid list-none grid-cols-1 gap-x-6 gap-y-8 p-0 sm:grid-cols-2 lg:grid-cols-3">
						{talks.map((talk) => <li key={talk.slug}><TalkCard talk={talk} when={talk.date ? dmy(talk.date) : undefined} /></li>)}
					</ul>
				</section>
			) : null}
			{topics.length ? (
				<nav aria-label="Chủ đề của trang này" className="flex flex-wrap items-center gap-3">
					<span className="text-base">Chủ đề:</span>
					{topics.map((topic) => (
						<Link key={topic.slug} href={topic.path} prefetch={false} className={`inline-flex min-h-11 items-center rounded-full border border-[#F2C14E]/50 px-4 text-base text-[#FFE5A3] transition-colors hover:border-[#FFDE59] hover:text-[#FFDE59] ${FOCUS}`}>{topic.title}</Link>
					))}
				</nav>
			) : null}
			<nav aria-label="Bốn trụ cột">
				<Heading>Bốn trụ cột</Heading>
				<ul className="mt-6 grid list-none grid-cols-2 gap-3 p-0 sm:gap-4 lg:grid-cols-4">
					{PILLARS.map((pillar) => (
						<li key={pillar.path}>
							<Link href={pillar.path} prefetch={false} aria-current={pillar.path === current ? "true" : undefined} className={`flex h-full min-h-20 flex-col items-center justify-center gap-3 rounded-xl border bg-[#1F1109]/60 px-3 py-5 text-center text-base font-bold leading-snug transition-colors hover:border-[#FFDE59] hover:text-[#FFDE59] sm:text-lg ${pillar.path === current ? "border-[#F2C14E] text-[#FFDE59]" : "border-[#F2C14E]/25 text-[#FFE5A3]"} ${FOCUS}`}>
								{/* eslint-disable-next-line @next/next/no-img-element -- biểu tượng tĩnh của trang */}
								<img src={pillar.icon} width={56} height={56} alt="" loading="lazy" decoding="async" className="h-14 w-14 object-contain" />
								{pillar.title}
							</Link>
						</li>
					))}
				</ul>
			</nav>
		</div>
	);
}
