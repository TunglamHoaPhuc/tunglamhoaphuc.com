"use client";

// /quan-tri/khoa-tu/ky/[id]: one holding, from the announcement to the album, on one screen. Saving writes the draft only; publishing saves
// first when something is unsaved. What is typed is also kept in this browser, so a lost connection, a server error or a closed tab costs
// nothing; a save that lost the race to another editor (409) joins the two or loads the newest, and never throws the typing away by itself.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { InstanceDetail, LinkedItem, PreviewLink, PublishResult, Target } from "@/admin/eventSeries/types";
import { emptyTalk, type EventDoc } from "@/libs/eventSeries/document";
import { api, ApiClientError } from "../api";
import { slugOnBlur } from "../content/editorLogic";
import { vietnamToday } from "../content/time";
import { UploadSubject } from "../media/uploadTarget";
import { Alert, Badge, Button, errorText, fieldErrors, Loading, PageHeader, TextField, when } from "../ui";
import { LeaveNotice, useLeaveGuard } from "../useLeaveGuard";
import { AskDelete, at, atPath, Disclosure, goTo, must, StateBadge, useLanding, useSaid, type DocForm, type MediaMap } from "./kit";
import { LinkedItems } from "./LinkedItems";
import { changedKeys, checkForm, clearCopy, keyLabels, mergeDocs, newTalkKey, nextStep, PLACE_LABELS, readCopy, sameDoc, screenOrder, serverErrors, stageReport, STATUS_LABELS, STATUS_TONES, toSend, withEndDate, withStartDate, writeCopy, type LocalCopy, type StageId } from "./logic";
import { PublishPanel, type PanelBusy } from "./PublishPanel";
import { ErrorList, SaveBar, type Message, type Wrong } from "./SaveBar";
import { StageAfter } from "./StageAfter";
import { StageBefore } from "./StageBefore";
import { StageDuring, type AudioState } from "./StageDuring";
import { useTabTitle } from "./useTabTitle";

const STAGES: StageId[] = ["truoc", "trong", "sau"];
const pathOf = (id: string) => `event-instances/${encodeURIComponent(id)}`;
/** Where what a publish, a preview or a removal came to is said. */
const RESULT = at("ket-qua");
/** The form of a stored document: with one empty talk ready to fill when there is none (an empty talk is never sent). */
const formOf = (doc: EventDoc): EventDoc => (doc.talks.length ? doc : { ...doc, talks: [emptyTalk(newTalkKey([]))] });

export function InstanceEditor({ id }: { id: string }) {
	const [detail, setDetail] = useState<InstanceDetail | null>(null);
	const [error, setError] = useState("");
	const [attempt, setAttempt] = useState(0);
	useEffect(() => {
		let alive = true;
		api<InstanceDetail>("GET", pathOf(id))
			.then((data) => alive && (setDetail(data), setError("")))
			.catch((caught) => alive && setError(errorText(caught)));
		return () => {
			alive = false;
		};
	}, [id, attempt]);
	if (detail) return <Editor key={detail.id} first={detail} />;
	if (!error) return <Loading label="Đang mở kỳ…" />;
	return (
		<>
			<PageHeader title="Soạn kỳ" back={<Link href="/quan-tri/khoa-tu" className="tq-back">← Dòng sự kiện và khóa tu</Link>} />
			<Alert kind="error">{error}</Alert>
			<Button variant="secondary" onClick={() => setAttempt((n) => n + 1)}>
				Thử lại
			</Button>
		</>
	);
}

function Editor({ first }: { first: InstanceDetail }) {
	const router = useRouter();
	const id = first.id;
	const root = useRef<HTMLDivElement>(null);
	const [detail, setDetail] = useState(first);
	/** The document as last saved, in the form's own words: what "unsaved" is measured against. */
	const [base, setBase] = useState(first.doc);
	/** The same as the server stored it (texts trimmed, HTML cleaned): what another editor's version is measured against. */
	const [held, setHeld] = useState(first.doc);
	const [doc, setDoc] = useState(() => formOf(first.doc));
	const [slug, setSlug] = useState(first.slug);
	const [media, setMedia] = useState<MediaMap>(first.media);
	const [known, setKnown] = useState<LinkedItem[]>(first.linkedItems);
	const [epoch, setEpoch] = useState(0);
	const [busy, setBusy] = useState<PanelBusy>("");
	/** After a refused save the form is checked as it is typed, so an error goes as soon as it is put right. */
	const [checking, setChecking] = useState(false);
	const [refused, setRefused] = useState<Record<string, string>>({});
	const [bar, setBar] = useState<Message | null>(null);
	const [panel, setPanel] = useState<Message | null>(null);
	const [result, setResult] = useState<Target[] | null>(null);
	const [preview, setPreview] = useState<PreviewLink | null>(null);
	const [conflict, setConflict] = useState<InstanceDetail | null>(null);
	const [audio, setAudio] = useState<Record<string, AudioState>>({});
	const [uploading, setUploading] = useState(false);
	const [copyFailed, setCopyFailed] = useState(false);
	const [found, setFound] = useState<LocalCopy | null>(() => {
		const copy = first.rights.update ? readCopy(window.localStorage, id) : null;
		return copy && !sameDoc(copy.doc, first.doc) ? copy : null;
	});

	const readOnly = !detail.rights.update;
	const slugDirty = !detail.slugLocked && slug !== detail.slug;
	const dirty = !readOnly && (slugDirty || !sameDoc(doc, base));
	const audioStates = Object.values(audio);
	const sending = uploading || audioStates.includes("uploading");
	const guard = useLeaveGuard(dirty || sending);
	const errors = useMemo(() => ({ ...refused, ...(checking ? checkForm(doc) : {}) }), [refused, checking, doc]);
	const step = nextStep(doc, { today: vietnamToday(), dirty, status: detail.status, hasChanges: detail.hasChanges });
	const [openStage] = useState<StageId>(() => (step.place === "trong" || step.place === "sau" ? step.place : "truoc"));

	// What a request that comes back later must compare with.
	const now = useRef({ doc, slug, held, detail });
	useEffect(() => {
		now.current = { doc, slug, held, detail };
	});
	const working = useRef(false);
	/** The person chose to drop what was typed: nothing is kept in the browser any more. */
	const dropped = useRef(false);

	const update = useCallback((change: (doc: EventDoc) => EventDoc) => {
		dropped.current = false;
		setDoc(change);
		setBar(null);
		setRefused((old) => (Object.keys(old).length ? {} : old));
	}, []);
	const set: DocForm["set"] = useCallback((key, value) => update((old) => ({ ...old, [key]: value })), [update]);
	const addMedia = useCallback((more: MediaMap) => setMedia((old) => ({ ...old, ...more })), []);
	const onAudio = useCallback((key: string, state: AudioState) => setAudio((old) => ({ ...old, [key]: state })), []);
	const form: DocForm = { doc, set, update, error: (path) => errors[path], readOnly, media, addMedia, epoch };
	const land = useLanding();
	const { say: sayLink, line: linkStatus } = useSaid();
	useTabTitle(doc.title);
	/** The error last gone to. */
	const last = useRef("");
	const go = (path: string) => {
		last.current = path;
		goTo(root.current, path);
	};
	/** What a piece of work came to, said at the top of "Duyệt và xuất bản": the focus goes there, or it would be out of sight on a phone. */
	const tell = (message: Message) => {
		setPanel(message);
		land([RESULT]);
	};

	// The copy in this browser: a second after the typing stops, and at once when the page is hidden (a phone may never come back to it).
	useEffect(() => {
		if (!dirty || found) return;
		const keep = () => dropped.current || setCopyFailed(!writeCopy(window.localStorage, id, { base, doc, savedAt: Date.now() }));
		const timer = window.setTimeout(keep, 1000);
		const onHide = () => document.visibilityState === "hidden" && keep();
		document.addEventListener("visibilitychange", onHide);
		return () => {
			window.clearTimeout(timer);
			document.removeEventListener("visibilitychange", onHide);
		};
	}, [dirty, found, id, base, doc]);

	/** Takes the server's answer: its version, state and rights. The typing is left alone. */
	const adopt = useCallback((next: InstanceDetail) => {
		setDetail(next);
		setMedia((old) => ({ ...old, ...next.media }));
		setKnown((old) => [...next.linkedItems, ...old]);
		now.current = { ...now.current, detail: next };
	}, []);

	/** Puts a whole document on screen, the rich text editors included. */
	function replace(next: InstanceDetail, shown: EventDoc) {
		adopt(next);
		setBase(next.doc);
		setHeld(next.doc);
		setDoc(formOf(shown));
		setSlug(next.slug);
		setEpoch((n) => n + 1);
		setConflict(null);
		setRefused({});
		setChecking(false);
	}

	/** A 409: what the server holds now is fetched, so the person is told what differs; when it cannot be, the error says it. */
	async function clash(): Promise<void> {
		try {
			setConflict(await api<InstanceDetail>("GET", pathOf(id)));
			setBar({ kind: "warning", text: "Chưa lưu được: người khác vừa sửa kỳ này. Xem cách xử lý ở đầu trang." });
		} catch (caught) {
			setBar({ kind: "error", text: `Người khác vừa sửa kỳ này nên chưa lưu được. ${errorText(caught)} Chữ bạn nhập vẫn còn trên màn hình.` });
		}
	}

	// Once the block about the other editor is on the page, not before.
	useEffect(() => {
		if (conflict) goTo(root.current, "xung-dot");
	}, [conflict]);

	/** Saves the draft; true when the server now holds what is on screen. */
	async function write(): Promise<boolean> {
		const shown = now.current;
		const { doc: sent, path } = toSend(shown.doc);
		const wrong = Object.keys(checkForm(shown.doc)).sort(screenOrder);
		setRefused({});
		if (wrong.length) {
			setChecking(true);
			go(wrong[0]);
			return false;
		}
		const newSlug = !shown.detail.slugLocked && shown.slug !== shown.detail.slug ? { slug: shown.slug } : {};
		try {
			const saved = await api<InstanceDetail>("PUT", pathOf(id), { version: shown.detail.version, ...newSlug, doc: sent });
			adopt(saved);
			setBase(sent);
			setHeld(saved.doc);
			if (now.current.slug === shown.slug) setSlug(saved.slug);
			now.current = { ...now.current, held: saved.doc };
			setChecking(false);
			setConflict(null);
			if (sameDoc(now.current.doc, sent)) {
				clearCopy(window.localStorage, id);
				setCopyFailed(false);
			}
			return true;
		} catch (caught) {
			if (caught instanceof ApiClientError && caught.code === "conflict") {
				await clash();
				return false;
			}
			const fields = serverErrors(fieldErrors(caught), path);
			setRefused(fields);
			setBar({ kind: "error", text: `Chưa lưu được. ${errorText(caught)} Chữ bạn nhập vẫn còn trên màn hình.` });
			const firstField = Object.keys(fields).sort(screenOrder)[0];
			if (firstField) go(firstField);
			return false;
		}
	}

	/** One piece of work at a time. */
	async function run(kind: PanelBusy, work: () => Promise<void>) {
		if (working.current) return;
		working.current = true;
		// The button pressed is off while the work runs and loses the focus: it gets it back, unless the outcome took it elsewhere.
		const from = document.activeElement;
		setBusy(kind);
		setBar(null);
		setPanel(null);
		try {
			await work();
		} finally {
			working.current = false;
			setBusy("");
			land([from, RESULT], "if-lost");
		}
	}

	const save = () =>
		run("save", async () => {
			if (!dirty) return setBar({ kind: "success", text: "Không có thay đổi để lưu." });
			if (await write()) setBar(sending || audioStates.includes("waiting") ? { kind: "warning", text: "Đã lưu nháp, trừ tệp chưa tải lên xong." } : { kind: "success", text: "Đã lưu nháp. Trang công khai chưa đổi." });
		});

	const makePreview = (renew: boolean) =>
		run("preview", async () => {
			if (dirty && !(await write())) return setPanel({ kind: "error", text: "Chưa tạo được link vì bản nháp chưa lưu được. Xem lỗi ở thanh dưới cùng." });
			try {
				setPreview(await api<PreviewLink>("POST", `${pathOf(id)}/preview-link`, renew ? { renew: true } : {}));
				if (renew) return tell({ kind: "success", text: "Đã thu hồi link cũ. Ô bên dưới là link mới." });
				sayLink("Đã tạo link xem thử.");
				land([at("chep-link")]);
			} catch (caught) {
				tell({ kind: "error", text: errorText(caught) });
			}
		});

	const change = (kind: "publish" | "unpublish") =>
		run(kind, async () => {
			if (kind === "publish") {
				if (sending) return tell({ kind: "warning", text: "Còn tệp đang tải lên. Đợi tải xong rồi hãy bấm Xuất bản." });
				if (audioStates.includes("waiting")) return tell({ kind: "warning", text: "Có tệp âm thanh đã chọn nhưng chưa tải lên. Vào Trong khóa tu và bấm Tải lên, hoặc bỏ chọn tệp đó." });
				if (dirty && !(await write())) return setPanel({ kind: "error", text: "Chưa xuất bản vì bản nháp chưa lưu được. Xem lỗi ở thanh dưới cùng." });
			}
			try {
				const done = await api<PublishResult>("POST", `${pathOf(id)}/${kind}`, { version: now.current.detail.version });
				adopt(done.instance);
				setResult(done.targets);
				// The server ends every preview link with the removal: the one on screen would open nothing.
				if (kind === "unpublish") setPreview(null);
				tell({ kind: "success", text: kind === "publish" ? "Đã xuất bản. Mọi người xem được trang của kỳ." : "Đã gỡ kỳ khỏi trang. Link xem thử đã gửi trước đây không mở được nữa; cần xem thử thì tạo link mới." });
			} catch (caught) {
				if (caught instanceof ApiClientError && caught.code === "conflict") {
					setPanel({ kind: "error", text: "Người khác vừa sửa kỳ này. Xem cách xử lý ở đầu trang." });
					return clash();
				}
				const partly = caught instanceof ApiClientError ? (caught.extra?.targets as Target[] | undefined) : undefined;
				if (partly?.length) setResult(partly);
				const fields = serverErrors(fieldErrors(caught), toSend(now.current.doc).path);
				setRefused(fields);
				tell({ kind: "error", text: `${errorText(caught)}${partly?.length ? " Những nơi đã xong được liệt kê bên dưới; bấm lại để làm tiếp phần còn thiếu, không sinh bài trùng." : ""}` });
				// The parts that were finished moved the version on: without it the next press would be refused.
				const fresh = await api<InstanceDetail>("GET", pathOf(id)).catch(() => null);
				if (fresh && sameDoc(fresh.doc, now.current.held)) adopt(fresh);
				// What was refused may be in a folded block.
				const firstField = Object.keys(fields).sort(screenOrder)[0];
				if (firstField) go(firstField);
			}
		});

	const remove = () =>
		run("delete", async () => {
			try {
				await api("DELETE", pathOf(id));
				clearCopy(window.localStorage, id);
				router.replace(`/quan-tri/khoa-tu/${encodeURIComponent(detail.series.id)}`);
			} catch (caught) {
				tell({ kind: "error", text: errorText(caught) });
			}
		});

	// Ctrl+S saves, as in the article editor.
	const saveRef = useRef(save);
	useEffect(() => {
		saveRef.current = save;
	});
	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "s") return;
			event.preventDefault();
			if (!readOnly) void saveRef.current();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [readOnly]);

	const wrong: Wrong = Object.entries(errors).sort(([a], [b]) => screenOrder(a, b));
	/** The errors stay named while they are being put right, one after the other. */
	const note: Message | null = bar ?? (checking && wrong.length ? { kind: "error", text: `Chưa lưu được. Có ${wrong.length} chỗ cần sửa.` } : null);
	const merged = conflict ? mergeDocs(base, doc, conflict.doc, held) : null;
	const theirs = conflict ? changedKeys(held, conflict.doc) : [];

	const screen = (
		<div className="tq-kt" ref={root}>
			<PageHeader
				title={doc.title || "Kỳ chưa có tên"}
				back={
					<Link href={`/quan-tri/khoa-tu/${encodeURIComponent(detail.series.id)}`} className="tq-back">
						← {detail.series.title}
					</Link>
				}
			>
				<Badge tone={STATUS_TONES[detail.status]}>{STATUS_LABELS[detail.status]}</Badge>
				{detail.status === "published" && detail.hasChanges ? <Badge tone="warn">Có phần chưa xuất bản</Badge> : null}
			</PageHeader>
			<LeaveNotice
				guard={{
					...guard,
					leave: () => {
						dropped.current = true;
						clearCopy(window.localStorage, id);
						guard.leave();
					},
				}}
			>
				{[dirty ? "Nếu tiếp tục, những gì bạn vừa nhập sẽ mất." : "", sending ? `${dirty ? "Tệp" : "Nếu tiếp tục, tệp"} chưa tải xong sẽ không được tải.` : ""].filter(Boolean).join(" ")}
			</LeaveNotice>

			{found ? (
				<div className="tq-alert tq-alert--warning" role="alert" data-testid="kt-copy">
					<p className="tq-kt-ask">Máy này còn giữ phần bạn nhập lúc {when(new Date(found.savedAt).toISOString())} mà chưa lưu.</p>
					<div className="tq-actions">
						<Button
							onClick={() => {
								replace(detail, mergeDocs(found.base, found.doc, base).doc);
								setFound(null);
								setBar({ kind: "warning", text: "Đã lấy lại phần chưa lưu. Hãy xem lại rồi bấm Lưu nháp." });
								land([atPath("title")]);
							}}
						>
							Lấy lại phần đó
						</Button>
						<Button
							variant="secondary"
							onClick={() => {
								clearCopy(window.localStorage, id);
								setFound(null);
								land([atPath("title")]);
							}}
						>
							Bỏ, dùng bản đã lưu
						</Button>
					</div>
				</div>
			) : null}

			{conflict && merged ? (
				<div className="tq-alert tq-alert--warning" role="alert" data-path="xung-dot" tabIndex={-1} data-testid="kt-conflict">
					<p className="tq-kt-ask">
						<strong>Người khác vừa sửa kỳ này sau khi bạn mở.</strong> {theirs.length ? `Họ đã đổi: ${keyLabels(theirs)}.` : "Nội dung họ lưu giống bản bạn đã mở."}
					</p>
					<p className="tq-kt-ask">{merged.both.length ? `Cả hai cùng đổi: ${keyLabels(merged.both)}. Nếu gộp, bản của bạn thay bản của họ ở những phần này.` : "Hai bên sửa những phần khác nhau nên gộp được, không ai mất chữ."}</p>
					<div className="tq-actions">
						<Button
							onClick={() => {
								const mine = slugDirty && !conflict.slugLocked ? slug : conflict.slug;
								replace(conflict, merged.doc);
								setSlug(mine);
								setBar({ kind: "warning", text: "Đã gộp hai bản trên màn hình. Hãy xem lại rồi bấm Lưu nháp." });
								land([atPath("title")]);
							}}
						>
							Gộp với phần tôi vừa sửa
						</Button>
						<Button
							variant="danger"
							onClick={() => {
								clearCopy(window.localStorage, id);
								replace(conflict, conflict.doc);
								setBar(null);
								land([atPath("title")]);
							}}
						>
							Bỏ phần của tôi, lấy bản mới nhất
						</Button>
					</div>
				</div>
			) : null}

			{readOnly ? <Alert kind="info">Bạn chỉ xem được kỳ này. Muốn sửa, hãy nhờ quản trị viên cấp quyền cập nhật mục Dòng sự kiện và khóa tu.</Alert> : null}

			{note?.kind === "error" && wrong.length > 1 ? (
				// On a phone the bar has no room for the list (see .tq-kt-errors).
				<section className="tq-alert tq-alert--error tq-kt-errors" aria-label="Các chỗ cần sửa">
					<p className="tq-kt-ask">Các chỗ cần sửa:</p>
					<ErrorList wrong={wrong} onGo={go} />
				</section>
			) : null}

			<nav className="tq-kt-map" aria-label="Các phần của kỳ">
				{/* Someone who may only look is not told what to do. */}
				{readOnly ? null : step.text ? (
					<p className="tq-kt-next">
						<span>Việc cần làm tiếp</span>
						<button type="button" className="tq-btn tq-btn--primary" onClick={() => go(step.path ?? "duyet")}>
							{step.text}
						</button>
					</p>
				) : (
					<p className="tq-kt-next">
						<span>{step.later.length ? "Kỳ này đang hiện trên trang." : "Kỳ này đã đủ nội dung và đang hiện trên trang."}</span>
					</p>
				)}
				{!readOnly && step.later.length ? <p className="tq-kt-later">Có thể bổ sung sau: {step.later.join(", ")}.</p> : null}
				<ul>
					{STAGES.map((stage) => {
						const report = stageReport(doc, stage);
						const lacks = [...report.missing].sort((a, b) => Number(b.must) - Number(a.must));
						return (
							<li key={stage} data-state={report.state}>
								<div className="tq-kt-map-head">
									<strong>{PLACE_LABELS[stage]}</strong> <StateBadge report={report} />
								</div>
								{lacks.length && !readOnly ? (
									<ul className="tq-kt-lacks">
										{lacks.slice(0, 5).map((item) => (
											<li key={item.path}>
												<button type="button" onClick={() => go(item.path)}>
													{item.text}
												</button>
												{item.must ? null : <span className="tq-muted"> (nên có)</span>}
											</li>
										))}
										{lacks.length > 5 ? <li className="tq-muted">và {lacks.length - 5} mục nữa</li> : null}
									</ul>
								) : null}
							</li>
						);
					})}
				</ul>
			</nav>

			<section className="tq-panel" aria-labelledby="kt-chung">
				<h2 className="tq-h2" id="kt-chung">
					{PLACE_LABELS.chung}
				</h2>
				<fieldset className="tq-kt-fields" disabled={readOnly}>
					<legend className="tq-gal-sr">{PLACE_LABELS.chung}</legend>
					<TextField {...must("Tên kỳ")} data-path="title" value={doc.title} onChange={(e) => set("title", e.target.value)} error={errors.title} maxLength={160} />
					<div className="tq-kt-two">
						<TextField {...must("Ngày bắt đầu")} type="date" data-path="startDate" value={doc.startDate} onChange={(e) => update((old) => withStartDate(old, e.target.value))} error={errors.startDate} />
						<TextField {...must("Ngày kết thúc")} type="date" data-path="endDate" value={doc.endDate} min={doc.startDate} onChange={(e) => update((old) => withEndDate(old, e.target.value))} error={errors.endDate} />
					</div>
					<TextField
						label="Đường dẫn của kỳ"
						data-path="slug"
						value={slug}
						disabled={detail.slugLocked}
						maxLength={120}
						onChange={(e) => {
							setSlug(e.target.value);
							setBar(null);
						}}
						onBlur={() => setSlug((old) => slugOnBlur(old, old !== detail.slug))}
						error={errors.slug}
						hint={detail.slugLocked ? "Kỳ đã từng hiện trên trang nên đường dẫn được giữ nguyên, để link đã chia sẻ không hỏng." : `Trang của kỳ: /khoa-tu/${detail.series.slug}/${slug || "…"}`}
					/>
				</fieldset>
			</section>

			<Disclosure title={PLACE_LABELS.truoc} badge={<StateBadge report={stageReport(doc, "truoc")} />} open={openStage === "truoc"}>
				<StageBefore form={form} />
			</Disclosure>
			<Disclosure title={PLACE_LABELS.trong} badge={<StateBadge report={stageReport(doc, "trong")} />} open={openStage === "trong"}>
				<StageDuring form={form} instanceId={id} aiAvailable={detail.aiAvailable} onAudio={onAudio} />
			</Disclosure>
			<Disclosure title={PLACE_LABELS.sau} badge={<StateBadge report={stageReport(doc, "sau")} />} open={openStage === "sau"}>
				<StageAfter form={form} onUploading={setUploading} />
			</Disclosure>
			<Disclosure title={PLACE_LABELS.gan} badge={<Badge>{doc.linked.length ? `${doc.linked.length} mục` : "Không bắt buộc"}</Badge>}>
				<LinkedItems form={form} instanceId={id} known={known} onKnown={(item) => setKnown((old) => [item, ...old])} />
			</Disclosure>

			<PublishPanel detail={detail} saved={base} doc={doc} dirty={dirty} busy={busy} result={result} preview={preview} message={panel} linkStatus={linkStatus} onGo={go} onPreview={(renew) => void makePreview(renew)} onPublish={() => void change("publish")} onUnpublish={() => void change("unpublish")} />

			{detail.rights.delete && detail.status !== "published" ? (
				<section className="tq-panel" aria-labelledby="kt-xoa">
					<h2 className="tq-h2" id="kt-xoa">
						Xóa kỳ
					</h2>
					<AskDelete what="kỳ" busy={busy === "delete"} onConfirm={() => void remove()} />
				</section>
			) : null}

			{readOnly ? null : (
				<SaveBar
					note={note}
					wrong={wrong}
					last={() => last.current}
					text={busy === "save" ? "Đang lưu…" : dirty ? (copyFailed ? "Chưa lưu. Máy này không giữ được bản dự phòng, hãy lưu ngay." : "Có thay đổi chưa lưu") : sending ? "Đang tải tệp lên" : "Mọi thay đổi đã lưu"}
					saving={busy === "save"}
					waiting={busy !== ""}
					onGo={go}
					onSave={() => void save()}
				/>
			)}
		</div>
	);
	// Every picture sent from this screen is filed under the month and the name of the holding.
	return (
		<UploadSubject day={doc.startDate} name={doc.title}>
			{screen}
		</UploadSubject>
	);
}
