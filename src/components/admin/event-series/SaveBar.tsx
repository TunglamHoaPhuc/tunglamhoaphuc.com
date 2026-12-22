"use client";

// The bar at the foot of the "soạn kỳ" screen: what the last save came to, what is unsaved, and "Lưu nháp". It covers the foot of the window,
// so it tells the page how high it is (--kt-bar-h on <html>): what is scrolled to, and the foot of an open picture picker, stop above it.
import { useEffect, useRef } from "react";
import { Button } from "../ui";
import { nextError, placeOf } from "./logic";

export type Message = { kind: "success" | "error" | "warning"; text: string };
/** The errors of the form as [path, message], down the screen. */
export type Wrong = [string, string][];

export function ErrorList({ wrong, onGo }: { wrong: Wrong; onGo: (path: string) => void }) {
	return (
		<ul>
			{wrong.map(([path, message]) => (
				<li key={path}>
					<button type="button" onClick={() => onGo(path)}>
						{placeOf(path).label}: {message}
					</button>
				</li>
			))}
		</ul>
	);
}

type Props = {
	note: Message | null;
	wrong: Wrong;
	/** The error last gone to: "Tới chỗ kế tiếp" goes on from there. */
	last: () => string;
	text: string;
	saving: boolean;
	waiting: boolean;
	onGo: (path: string) => void;
	onSave: () => void;
};

export function SaveBar({ note, wrong, last, text, saving, waiting, onGo, onSave }: Props) {
	const bar = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const node = bar.current;
		if (!node) return;
		const page = document.documentElement;
		// Inside the admin's zoom a length is drawn smaller than it is written: the larger of the two numbers is enough for both sides.
		const tell = () => page.style.setProperty("--kt-bar-h", `${Math.ceil(Math.max(node.offsetHeight, node.getBoundingClientRect().height))}px`);
		tell();
		const watcher = new ResizeObserver(tell);
		watcher.observe(node, { box: "border-box" });
		return () => {
			watcher.disconnect();
			page.style.removeProperty("--kt-bar-h");
		};
	}, []);
	const errors = note?.kind === "error" && wrong.length > 0;
	return (
		<div className="tq-kt-bar" role="region" aria-label="Lưu nháp" ref={bar}>
			{note ? (
				<div className={`tq-kt-bar-note tq-kt-bar-note--${note.kind}`} data-many={errors && wrong.length > 1 ? "" : undefined} role={note.kind === "error" ? "alert" : "status"}>
					<p>{note.text}</p>
					{errors ? <ErrorList wrong={wrong} onGo={onGo} /> : null}
					{errors && wrong.length > 1 ? (
						<button type="button" className="tq-kt-bar-next" onClick={() => onGo(nextError(wrong.map(([path]) => path), last()) ?? "")}>
							Tới chỗ kế tiếp
						</button>
					) : null}
				</div>
			) : null}
			<div className="tq-kt-bar-row">
				<span className="tq-kt-bar-text">{text}</span>
				<Button variant="secondary" onClick={() => onGo("duyet")}>
					Tới phần duyệt
				</Button>
				<Button busy={saving} disabled={waiting} onClick={onSave}>
					Lưu nháp
				</Button>
			</div>
		</div>
	);
}
