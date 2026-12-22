"use client";

// Một bài pháp thoại: trình phát, năm ý, lời trích, bản chép lời và clip. Bấm mốc giờ nào thì tiếng tua tới đó rồi phát.
// Dùng <audio controls> của trình duyệt: bàn phím, trình đọc màn hình, tốc độ phát và tải nền đều có sẵn. `preload="none"` nên mở trang
// không tải tệp tiếng. Bản chép lời dài nằm trong <details>: thu gọn mà chữ vẫn có trong HTML cho máy tìm kiếm và Ctrl+F.
import { useRef, useState } from "react";
import { Pic } from "./parts";
import { applyPending, playFrom, reload } from "./seek";
import { PlayIcon } from "@/features/tri-tue/icons";

export type TalkLine = { seconds: number | null; mark: string; text: string };
export type TalkView = {
	name: string;
	audioUrl: string;
	points: string[];
	quotes: TalkLine[];
	transcript: TalkLine[];
	/** Bản chép lời dài: lúc đầu thu gọn. */
	long: boolean;
	clips: { youtubeId: string; title: string }[];
	poster: string;
};

export function TalkPlayer({ talk }: { talk: TalkView }) {
	const audio = useRef<HTMLAudioElement>(null);
	const pending = useRef<number | null>(null);
	const [failed, setFailed] = useState(false);
	const playable = Boolean(talk.audioUrl);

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
						onPlay={(event) => {
							for (const other of document.querySelectorAll("audio")) if (other !== event.currentTarget) other.pause();
						}}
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
					<ul className="kt-clips">{talk.clips.map((clip, i) => <Clip key={i} clip={clip} poster={talk.poster} />)}</ul>
				</div>
			) : null}
		</>
	);
}

/** Clip YouTube: chỉ nạp khung của YouTube sau khi bấm (nhẹ trang, và YouTube chưa biết ai xem trang này). */
function Clip({ clip, poster }: { clip: TalkView["clips"][number]; poster: string }) {
	const [open, setOpen] = useState(false);
	const title = clip.title || "Clip pháp thoại";
	return (
		<li>
			<div className="kt-clip">
				{open ? (
					// Trang xem thử đặt no-referrer, mà YouTube không phát khi thiếu nguồn: khung này chỉ gửi tên miền, không gửi địa chỉ có mã.
					<iframe referrerPolicy="strict-origin-when-cross-origin" src={`https://www.youtube-nocookie.com/embed/${clip.youtubeId}?autoplay=1&rel=0`} title={title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen ref={(frame) => frame?.focus()} />
				) : (
					<button type="button" onClick={() => setOpen(true)} aria-label={`Xem clip: ${title}`}>
						<Pic src={poster} width={640} height={360} widths={[360, 640]} sizes="(min-width: 768px) 400px, 100vw" />
						<span className="tt-play"><PlayIcon /></span>
					</button>
				)}
			</div>
			{clip.title ? <p className="kt-clip__title">{clip.title}</p> : null}
		</li>
	);
}
