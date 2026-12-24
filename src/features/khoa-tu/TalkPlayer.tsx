"use client";

// Một bài pháp thoại: video cả bài, trình phát, năm ý, lời trích, bản chép lời và clip. Bấm mốc giờ nào thì tiếng tua tới đó rồi phát.
// Dùng <audio controls> của trình duyệt: bàn phím, trình đọc màn hình, tốc độ phát và tải nền đều có sẵn. `preload="none"` nên mở trang
// không tải tệp tiếng. Bản chép lời dài nằm trong <details>: thu gọn mà chữ vẫn có trong HTML cho máy tìm kiếm và Ctrl+F.
import { useEffect, useRef, useState } from "react";
import { Pic } from "./parts";
import { applyPending, playFrom, reload } from "./seek";
import { audioStarts, videoStarts } from "./sound";
import { PlayIcon } from "@/features/tri-tue/icons";

export type TalkLine = { seconds: number | null; mark: string; text: string };
export type TalkView = {
	name: string;
	audioUrl: string;
	/** Mã YouTube của video cả bài, hoặc rỗng. */
	videoId: string;
	points: string[];
	quotes: TalkLine[];
	transcript: TalkLine[];
	/** Bản chép lời dài: lúc đầu thu gọn. */
	long: boolean;
	clips: { youtubeId: string; title: string }[];
	poster: string;
	/** Bề rộng thật của ảnh bìa, khi biết. */
	posterWidth?: number | null;
};

export function TalkPlayer({ talk }: { talk: TalkView }) {
	const audio = useRef<HTMLAudioElement>(null);
	const pending = useRef<number | null>(null);
	const [failed, setFailed] = useState(false);
	const playable = Boolean(talk.audioUrl);
	/** Có cả hai thì ghi nhãn, để người xem biết video và âm thanh là cùng một bài. */
	const both = playable && Boolean(talk.videoId);

	const seek = (seconds: number) => {
		const player = audio.current;
		if (!player) return;
		if (!failed) return playFrom(player, pending, seconds);
		setFailed(false);
		reload(player, pending, seconds);
	};

	const retry = () => {
		const player = audio.current;
		if (!player) return;
		player.focus(); // nút "Thử lại" sắp biến mất: tiêu điểm sang trình phát, không rơi về đầu trang
		setFailed(false);
		reload(player, pending);
	};

	const time = ({ seconds, mark }: TalkLine) => {
		if (!mark) return null;
		if (!playable || seconds === null) return <span className="kt-time">{mark}</span>;
		return <button type="button" className="kt-time" onClick={() => seek(seconds)} aria-label={`Nghe từ ${mark}`}>{mark}</button>;
	};

	return (
		<>
			{talk.videoId ? (
				<div className="kt-video">
					{both ? <h4 className="kt-h4">Xem cả bài</h4> : null}
					<YouTube id={talk.videoId} title={`Video cả bài: ${talk.name}`} label={`Xem video cả bài: ${talk.name}`} poster={talk.poster} originalWidth={talk.posterWidth} width={960} height={540} widths={[360, 640, 960, 1280]} sizes="(min-width: 1280px) 1240px, 100vw" />
				</div>
			) : null}

			{both ? <h4 className="kt-h4 kt-listen">Nghe cả bài</h4> : null}
			{talk.audioUrl ? (
				<div className="kt-player">
					<audio
						ref={audio}
						controls
						preload="none"
						src={talk.audioUrl}
						aria-label={`Pháp âm: ${talk.name}`}
						onLoadedMetadata={(event) => applyPending(event.currentTarget, pending)}
						onPlaying={() => setFailed(false)}
						onPlay={(event) => audioStarts(event.currentTarget, document.querySelectorAll("audio"))}
						onError={() => setFailed(true)}
					/>
					{failed ? (
						<div className="kt-failed">
							<p role="alert">Chưa nghe được tệp âm thanh này.</p>
							<button type="button" className="kt-time" onClick={retry}>Thử lại</button>
						</div>
					) : null}
				</div>
			) : null}

			{talk.points.length > 0 || talk.quotes.length > 0 ? (
				<div className="kt-talk__cols">
					{talk.points.length > 0 ? (
						<div>
							<h4 className="kt-h4">Ý cốt lõi</h4>
							<ol className="kt-points">{talk.points.map((point, i) => <li key={i}>{point}</li>)}</ol>
						</div>
					) : null}
					{talk.quotes.length > 0 ? (
						<div>
							<h4 className="kt-h4">Lời trích</h4>
							{talk.quotes.map((quote, i) => (
								<figure key={i} className="kt-quote">
									<blockquote>{quote.text}</blockquote>
									{quote.mark ? <figcaption>{time(quote)}</figcaption> : null}
								</figure>
							))}
						</div>
					) : null}
				</div>
			) : null}

			{talk.transcript.length > 0 ? (
				<details className="kt-transcript" open={!talk.long}>
					<summary><h4 className="kt-h4">Bản chép lời</h4></summary>
					{talk.transcript.map((line, i) => (
						<div key={i} className="kt-line">
							{time(line)}
							<p>{line.text}</p>
						</div>
					))}
				</details>
			) : null}

			{talk.clips.length > 0 ? (
				<div>
					<h4 className="kt-h4">Clip ngắn</h4>
					<ul className="kt-clips">{talk.clips.map((clip, i) => <Clip key={i} clip={clip} poster={talk.poster} posterWidth={talk.posterWidth} />)}</ul>
				</div>
			) : null}
		</>
	);
}

function Clip({ clip, poster, posterWidth }: { clip: TalkView["clips"][number]; poster: string; posterWidth?: number | null }) {
	const title = clip.title || "Clip pháp thoại";
	return (
		<li>
			<YouTube id={clip.youtubeId} title={title} label={`Xem clip: ${title}`} poster={poster} originalWidth={posterWidth} width={640} height={360} widths={[360, 640, 960, 1280]} sizes="(min-width: 768px) 400px, 100vw" />
			{clip.title ? <p className="kt-clip__title">{clip.title}</p> : null}
		</li>
	);
}

type YouTubeProps = { id: string; /** Tên của khung sau khi mở. */ title: string; /** Tên của nút trước khi mở. */ label: string; poster: string; originalWidth?: number | null; width: number; height: number; widths: readonly number[]; sizes: string };

/** Hàm cố định, để trang vẽ lại thì khung không giành tiêu điểm lần nữa. */
const focusFrame = (frame: HTMLIFrameElement | null) => frame?.focus();

/** Video YouTube: chỉ nạp khung của YouTube sau khi bấm (nhẹ trang, và YouTube chưa biết ai xem trang này). Tiếng khác phát thì trở về ảnh bìa. */
function YouTube({ id, title, label, poster, ...picture }: YouTubeProps) {
	const [open, setOpen] = useState(false);
	useEffect(() => (open ? videoStarts(document.querySelectorAll("audio"), () => setOpen(false)) : undefined), [open]);
	return (
		<div className="kt-clip">
			{open ? (
				// Trang xem thử đặt no-referrer, mà YouTube không phát khi thiếu nguồn: khung này chỉ gửi tên miền, không gửi địa chỉ có mã.
				<iframe referrerPolicy="strict-origin-when-cross-origin" src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`} title={title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen ref={focusFrame} />
			) : (
				<button type="button" onClick={() => setOpen(true)} aria-label={label}>
					<Pic src={poster} {...picture} />
					<span className="tt-play"><PlayIcon /></span>
				</button>
			)}
		</div>
	);
}
