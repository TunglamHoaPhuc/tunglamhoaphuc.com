"use client";
// Một pháp thoại liên quan ở cuối trang (RV-30.7). Bài có video: ảnh bìa là nút phát, khung YouTube chỉ nạp sau khi bấm. Bài khác: cả thẻ dẫn tới bài.
import Link from "next/link";
import { useEffect, useState } from "react";
import { PlayIcon } from "@/features/tri-tue/icons";
import { videoStarts } from "@/features/khoa-tu/sound";
import { imageSources } from "@/lib/image-sources";
import type { TalkCard as Talk } from "@/lib/topics/read";

const DEFAULT_IMAGE = "/images/hero/toan-canh-chua-1280.webp";
const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F2C14E]";
const focusFrame = (frame: HTMLIFrameElement | null) => frame?.focus();

const Poster = ({ talk }: { talk: Talk }) => (
	// eslint-disable-next-line @next/next/no-img-element -- srcset và kích thước do imageSources tính sẵn
	<img {...imageSources(talk.image?.src ?? DEFAULT_IMAGE, 640, [360, 640, 960], "(min-width: 1024px) 380px, (min-width: 640px) 46vw, calc(100vw - 32px)")} width={640} height={360} alt="" loading="lazy" decoding="async" style={{ objectPosition: talk.image?.position || "center 20%" }} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:transition-none" />
);

/** `when`: ngày đã viết sẵn ở máy chủ (`dmy` nằm cùng mã đọc D1, không được vào gói của trình duyệt). */
export function TalkCard({ talk, when }: { talk: Talk; when?: string }) {
	const [open, setOpen] = useState(false);
	useEffect(() => (open ? videoStarts(document.querySelectorAll("audio"), () => setOpen(false)) : undefined), [open]);
	const frame = "relative aspect-video w-full overflow-hidden rounded-xl border border-[#F2C14E]/30 bg-[#1A120B]";
	const text = (
		<>
			<span className="block text-sm font-bold text-[#E5A93C]">
				{talk.kind}
				{when ? <span className="font-normal text-[#c9b896]"> · {when}</span> : null}
			</span>
			<span className="mt-1 block text-lg font-bold leading-snug text-[#FFE5A3] transition-colors group-hover:text-[#FFDE59]">{talk.title}</span>
		</>
	);
	if (!talk.videoId)
		return (
			<Link href={talk.href} prefetch={false} className={`group block rounded-xl ${FOCUS}`}>
				<span className={`${frame} block`}><Poster talk={talk} /></span>
				<span className="block pt-3">{text}</span>
			</Link>
		);
	return (
		<div>
			<div className={frame}>
				{open ? (
					<iframe referrerPolicy="strict-origin-when-cross-origin" src={`https://www.youtube-nocookie.com/embed/${talk.videoId}?autoplay=1&rel=0`} title={`Video: ${talk.title}`} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen ref={focusFrame} className="absolute inset-0 h-full w-full border-0" />
				) : (
					<button type="button" onClick={() => setOpen(true)} aria-label={`Xem video: ${talk.title}`} className={`group absolute inset-0 h-full w-full cursor-pointer rounded-xl focus-visible:outline-3 focus-visible:-outline-offset-4 focus-visible:outline-[#F2C14E]`}>
						<Poster talk={talk} />
						<span className="absolute inset-0 m-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#F2C14E] text-2xl text-[#1c130d] transition-colors group-hover:bg-[#FFDE59]"><PlayIcon /></span>
					</button>
				)}
			</div>
			<Link href={talk.href} prefetch={false} className={`group mt-3 block rounded-md ${FOCUS}`}>{text}</Link>
		</div>
	);
}
