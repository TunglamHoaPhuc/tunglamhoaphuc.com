"use client";

// What the blocks of the "soạn kỳ" screen share: the form they write to, the folding block, a value to copy, the way to a field that may be
// inside folded blocks, and where the focus goes when what had it is taken away.
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { publicSiteUrl } from "@/config/site";
import type { EventDoc } from "@/libs/eventSeries/document";
import { Badge, Button } from "../ui";
import type { StageReport } from "./logic";

export type MediaMap = Record<string, { url: string; thumbUrl: string }>;

/** The form as the blocks see it. */
export type DocForm = {
	doc: EventDoc;
	set: <K extends keyof EventDoc>(key: K, value: EventDoc[K]) => void;
	/** A change worked out from the document as it is now (something that ends later, such as an upload). */
	update: (change: (doc: EventDoc) => EventDoc) => void;
	/** The message for the field at this path ("talks.0.title"). */
	error: (path: string) => string | undefined;
	readOnly: boolean;
	media: MediaMap;
	addMedia: (media: MediaMap) => void;
	/** Changes when the document was replaced as a whole: the rich text editors, which hold their own content, start again. */
	epoch: number;
};

export function StateBadge({ report }: { report: StageReport }) {
	if (report.state === "done") return <Badge tone="ok">Đủ nội dung</Badge>;
	if (report.state === "empty") return <Badge>Chưa có gì</Badge>;
	if (report.state === "ready") return <Badge tone="ok">Đủ phần cần có</Badge>;
	return <Badge tone="warn">Còn thiếu {report.missing.filter((item) => item.must).length} mục</Badge>;
}

/** What a field that must be filled says of itself, in its label and to a screen reader. */
export const must = (label: string) => ({ label: `${label} (bắt buộc)`, "aria-required": true as const });

/** A block that folds. What is inside stays mounted while folded, so an upload goes on and nothing typed is lost. */
export function Disclosure({ title, badge, open: opened = false, level = 2, name, children }: { title: string; badge?: ReactNode; open?: boolean; level?: 2 | 3; /** Its heading's data-focus. */ name?: string; children: ReactNode }) {
	const id = useId();
	const [open, setOpen] = useState(opened);
	const Heading = level === 2 ? "h2" : "h3";
	return (
		<section className={`tq-kt-disc${level === 3 ? " tq-kt-disc--sub" : ""}`} aria-labelledby={`${id}-t`}>
			<Heading className="tq-kt-disc-head">
				<button type="button" className="tq-kt-disc-btn" data-focus={name} aria-expanded={open} aria-controls={`${id}-b`} onClick={() => setOpen(!open)}>
					<span className="tq-kt-disc-mark" aria-hidden="true" />
					<span className="tq-kt-disc-title" id={`${id}-t`}>
						{title}
					</span>
					{badge}
				</button>
			</Heading>
			<div id={`${id}-b`} className="tq-kt-disc-body" hidden={!open}>
				{children}
			</div>
		</section>
	);
}

/** The names a focus is sent to: a thing marked data-focus, a field by its data-path. */
export const at = (name: string) => `[data-focus="${name}"]`;
export const atPath = (path: string) => `[data-path="${path}"]`;

const usable = (node: Element | null | undefined): node is HTMLElement => node instanceof HTMLElement && node.isConnected && !node.matches(":disabled") && node.getClientRects().length > 0;
/** Nothing has the focus, or something that was just switched off (the browser lets go of it a moment later). */
const focusLost = () => !document.activeElement || document.activeElement === document.body || document.activeElement.matches(":disabled");

type Target = string | Element | null;
/** `land(targets)` gives the focus to the first of them that can take it; with "if-lost", only when nothing has it. */
export type Land = (targets: Target[], when?: "always" | "if-lost") => void;

/**
 * A button that takes itself away, or is off while its work runs, leaves the focus on the page's body: the keyboard and the screen reader
 * start again from the top. Called together with the change of state, `land` moves the focus once that change is on screen.
 */
export function useLanding(): Land {
	const queue = useRef<{ targets: Target[]; lostOnly: boolean }[]>([]);
	const [turn, setTurn] = useState(0);
	useEffect(() => {
		for (const { targets, lostOnly } of queue.current.splice(0)) {
			if (lostOnly && !focusLost()) continue;
			for (const target of targets) {
				const node = typeof target === "string" ? document.querySelector(target) : target;
				if (!usable(node)) continue;
				node.focus();
				break;
			}
		}
	}, [turn]);
	return useCallback((targets, when = "always") => {
		queue.current.push({ targets, lostOnly: when === "if-lost" });
		setTurn((n) => n + 1);
	}, []);
}

/** Around a shared piece that swaps its own buttons: when a press in it leaves the focus nowhere, its first button gets it. */
export function KeepFocus({ children }: { children: ReactNode }) {
	const box = useRef<HTMLDivElement>(null);
	const onClick = () => void window.setTimeout(() => focusLost() && box.current?.querySelector<HTMLElement>("button:not(:disabled)")?.focus(), 60);
	return (
		<div ref={box} onClick={onClick}>
			{children}
		</div>
	);
}

/** A question in the page flow. The button that changes nothing has the focus, and Escape is the same answer. */
export function Ask({ children, yes, no, yesName, noName, busy, disabled, onYes, onNo }: { children: ReactNode; yes: string; no: string; /** The buttons' full names, where the words on them say too little. */ yesName?: string; noName?: string; busy?: boolean; disabled?: boolean; onYes: () => void; onNo: () => void }) {
	const box = useRef<HTMLDivElement>(null);
	useEffect(() => box.current?.querySelector<HTMLElement>("[data-safe]")?.focus(), []);
	return (
		<div
			ref={box}
			className="tq-alert tq-alert--warning"
			role="alert"
			onKeyDown={(event) => {
				if (event.key !== "Escape") return;
				event.stopPropagation();
				onNo();
			}}
		>
			{children}
			<div className="tq-actions">
				<Button variant="danger" busy={busy} disabled={disabled} aria-label={yesName} onClick={onYes}>
					{yes}
				</Button>
				<Button variant="secondary" data-safe="" aria-label={noName} onClick={onNo}>
					{no}
				</Button>
			</div>
		</div>
	);
}

/** Deleting, asked about first. */
export function AskDelete({ what, busy, onConfirm }: { what: string; busy: boolean; onConfirm: () => void }) {
	const [asking, setAsking] = useState(false);
	const land = useLanding();
	if (!asking) {
		return (
			<Button variant="danger" data-focus="xoa" onClick={() => setAsking(true)}>
				Xóa {what}
			</Button>
		);
	}
	return (
		<Ask
			yes="Chuyển vào thùng rác"
			no="Không xóa"
			busy={busy}
			onYes={onConfirm}
			onNo={() => {
				setAsking(false);
				land([at("xoa")]);
			}}
		>
			<p className="tq-kt-ask">Chuyển {what} vào thùng rác? Có thể khôi phục từ thùng rác sau.</p>
		</Ask>
	);
}

type Gone = { text: string; index: number; back: () => void; to: Target[]; epoch: number };
/**
 * What was just taken out of a list, with the way to put it back: "Đã bỏ buổi 2. Hoàn tác". `offer` shows the line and gives its button the
 * focus; `to` is where the focus goes once the thing is back.
 */
export function useUndo(epoch: number) {
	const id = useId();
	const land = useLanding();
	const [gone, setGone] = useState<Gone | null>(null);
	// The document was replaced as a whole: what was taken out belonged to the one before.
	const shown = gone && gone.epoch === epoch ? gone : null;
	return {
		index: shown ? shown.index : -1,
		offer: (text: string, index: number, back: () => void, to: Target[]) => {
			setGone({ text, index, back, to, epoch });
			land([at(id)]);
		},
		line: shown ? (
			<p className="tq-kt-undo">
				<span id={`${id}-t`}>{shown.text}</span>{" "}
				<button
					type="button"
					data-focus={id}
					aria-describedby={`${id}-t`}
					onClick={() => {
						shown.back();
						setGone(null);
						land(shown.to);
					}}
				>
					Hoàn tác
				</button>
			</p>
		) : null,
	};
}

/** A line a screen reader is told of: it is on the page from the start, and the same words said again are new words to it. */
export function useSaid() {
	const [said, setSaid] = useState({ text: "", turn: 0 });
	const say = useCallback((text: string) => setSaid((old) => ({ text, turn: old.turn + 1 })), []);
	const line = (
		<span className="tq-kt-said" role="status">
			<span key={said.turn}>{said.text}</span>
		</span>
	);
	return { say, line };
}

/** Opens the folded blocks around the field at `path` (or the nearest thing that has a path), brings it into view and gives it the focus. */
export function goTo(root: HTMLElement | null, path: string): void {
	if (!root) return;
	let found: HTMLElement | null = null;
	for (let parts = path.split("."); parts.length && !found; parts = parts.slice(0, -1)) found = root.querySelector<HTMLElement>(`[data-path="${CSS.escape(parts.join("."))}"]`);
	if (!found) return;
	const target = found;
	for (let up: HTMLElement | null = target; up && up !== root; up = up.parentElement) if (up.hidden && up.id) root.querySelector<HTMLElement>(`[aria-controls="${CSS.escape(up.id)}"]`)?.click();
	// The blocks open at the next render.
	window.setTimeout(() => {
		// A group may name the thing to press in it ("Thêm buổi").
		const named = target.querySelector<HTMLElement>("[data-goto]:not(:disabled)");
		const field = named ?? (target.matches("input, select, textarea, button, a[href], [tabindex]") ? target : (target.querySelector<HTMLElement>("input:not([type=file]):not(:disabled), select:not(:disabled), textarea:not(:disabled), button:not(:disabled)") ?? target));
		const bar = root.querySelector(".tq-kt-bar")?.getBoundingClientRect().height ?? 0;
		// Centred, a block taller than the screen would show its middle.
		const seen = named ?? target;
		seen.scrollIntoView({ block: seen.getBoundingClientRect().height > window.innerHeight - bar - 40 ? "start" : "center" });
		field.focus({ preventScroll: true });
	}, 60);
}

/**
 * A link that opens in a new tab. The admin's own host has no public pages, so a path is made an address of the public site; only a whole
 * https address (the preview, Facebook, YouTube) goes as it is.
 */
export function OutLink({ to, className, label, children }: { to: string; className?: string; label?: string; children: ReactNode }) {
	const publicHref = to.startsWith("https://") ? to : publicSiteUrl(to);
	return (
		<a className={className} href={publicHref} target="_blank" rel="noopener noreferrer" aria-label={label}>
			{children}
		</a>
	);
}

/** A value to take away: shown whole, copied with one press; when the browser refuses, it is left selected to copy by hand. */
export function CopyField({ label, value, button, rows, hint, name }: { label: string; value: string; button: string; rows?: number; hint?: string; /** Its button's data-focus. */ name?: string }) {
	const id = useId();
	const field = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
	const { say, line } = useSaid();
	async function copy() {
		try {
			await navigator.clipboard.writeText(value);
			say("Đã chép.");
		} catch {
			field.current?.focus();
			field.current?.select();
			say("Trình duyệt không cho chép tự động. Chữ đã được chọn sẵn, hãy bấm Ctrl+C hoặc giữ để chép.");
		}
	}
	const shared = { id, ref: field, className: "tq-input", readOnly: true, value, "aria-describedby": hint ? `${id}-h` : undefined };
	return (
		<div className="tq-field tq-kt-copy">
			<label className="tq-label" htmlFor={id}>
				{label}
			</label>
			{rows ? <textarea {...shared} rows={rows} /> : <input {...shared} onFocus={(event) => event.target.select()} />}
			{hint ? (
				<p className="tq-hint" id={`${id}-h`}>
					{hint}
				</p>
			) : null}
			<div className="tq-actions tq-kt-gap">
				<Button variant="secondary" data-focus={name} onClick={() => void copy()}>
					{button}
				</Button>
				{line}
			</div>
		</div>
	);
}
