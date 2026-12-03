"use client";

// /quan-tri/trang-tri-tue: one card per block of the Trí Tuệ Phật Pháp page, each with its own draft
// (Lưu nháp / Xuất bản / Bỏ nháp / Xem thử bản nháp). Feedback is a block in the card, never a pop-up.
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { TRI_TUE_DEFAULTS, type FeaturedSetting, type HeaderSetting, type InviteSetting, type Kind, type KindBlockSetting, type Pin, type ReadingCardSetting, type SectionId } from "@/libs/triTueSettings";
import { api } from "../api";
import { useAdmin } from "../AdminProvider";
import { useLoader } from "../media/imageTools";
import { Feedback, moved, MoveButtons, PictureField, PositionSelect } from "../special/kit";
import { Alert, Badge, Button, errorText, fieldErrors, Loading, PageHeader, SelectField, TextArea, TextField, when } from "../ui";
import { BLOCK_GROUPS, groupStatus, layoutRows, previewUrl, SECTION_LABELS, warningsFor } from "./logic";
import { PinPicker } from "./PinPicker";

type BlockState = { block: string; key: string; label: string; live: unknown; draft: unknown; hasDraft: boolean };
type PageData = {
	blocks: BlockState[];
	media: Record<string, string>;
	defaults?: Partial<typeof TRI_TUE_DEFAULTS>;
	counts?: Partial<Record<Kind, number>>;
	warnings?: { block: string; message: string }[];
	pinTitles?: Record<string, string>;
};

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const asObject = <T,>(value: unknown, fallback: T): T => (isObject(value) ? ({ ...fallback, ...value } as T) : fallback);

type Ctx = { data: PageData; reload: () => void; notes: Record<string, string>; setNote: (block: string, text: string) => void; titles: Record<string, string>; onTitle: (key: string, title: string) => void };

/** The card of one block: status, warnings, the form (children), a text preview, and the draft buttons. */
function BlockPanel({ state, ctx, value, preview, children, errors, onErrors, extra, hideTitle }: { hideTitle?: boolean; state: BlockState; ctx: Ctx; value: () => unknown; preview: ReactNode; children: ReactNode; errors: Record<string, string>; onErrors: (fields: Record<string, string>) => void; extra?: ReactNode }) {
	const { can } = useAdmin();
	const [busy, setBusy] = useState("");
	const [error, setError] = useState("");
	// The notice lives in the page, not in the card: a save remakes the card to show what the server holds, the notice stays.
	const notice = ctx.notes[state.block] ?? "";
	const setNotice = (text: string) => ctx.setNote(state.block, text);
	const canEdit = can("pageTriTue", "update");
	const canPublish = can("pageTriTue", "publish");
	const warnings = warningsFor(ctx.data.warnings, state.block);

	async function run(key: string, action: () => Promise<unknown>, message: string, reload = true) {
		setBusy(key);
		setError("");
		setNotice("");
		onErrors({});
		try {
			await action();
			if (message) setNotice(message);
			if (reload) ctx.reload();
		} catch (caught) {
			setError(errorText(caught));
			onErrors(fieldErrors(caught));
		} finally {
			setBusy("");
		}
	}
	const send = (publish: boolean) => api("PUT", `tri-tue/${state.block}`, { value: value(), publish });
	async function openPreview() {
		// Opened at once (inside the click) so the browser does not block it; its address follows.
		const tab = window.open("about:blank", "_blank");
		await run(
			"preview",
			async () => {
				try {
					const link = await api<{ token: string; expiresAt: string; path: string }>("POST", "tri-tue/preview-token", {});
					const url = previewUrl(link);
					if (!url) throw new Error("Máy chủ không trả địa chỉ xem thử.");
					if (tab) {
						tab.opener = null; // rel=noopener: the public page cannot reach back into the admin
						tab.location.href = url;
					} else window.location.assign(url);
					setNotice(link.expiresAt ? `Đã mở bản xem thử; liên kết dùng được tới ${when(link.expiresAt)}.` : "Đã mở bản xem thử.");
				} catch (caught) {
					tab?.close();
					throw caught;
				}
			},
			"",
			false,
		);
	}
	return (
		<section className="tq-panel tq-tt-card" aria-labelledby={`tt-${state.block}`} data-block={state.block}>
			<h2 className={hideTitle ? "tq-h2 tq-tt-sr" : "tq-h2"} id={`tt-${state.block}`} tabIndex={-1}>
				{state.label}{" "}
				{state.hasDraft ? <Badge tone="warn">Đang có bản nháp chưa xuất bản</Badge> : state.live ? <Badge tone="ok">Đã xuất bản</Badge> : <Badge>Đang dùng nội dung mặc định của trang</Badge>}
			</h2>
			{warnings.map((message) => (
				<Alert key={message} kind="warning">
					{message}
				</Alert>
			))}
			<Feedback error={error || (Object.keys(errors).length ? "Có mục chưa hợp lệ, xem các dòng báo lỗi bên dưới." : "")} notice={notice} />
			{extra}
			<fieldset className="tq-tt-fields" disabled={!canEdit}>
				{children}
			</fieldset>
			<details className="tq-panel tq-tt-preview">
				<summary>Xem trước chữ</summary>
				<div style={{ marginTop: 8 }}>{preview}</div>
			</details>
			<div className="tq-actions">
				{canEdit ? (
					<Button variant="secondary" busy={busy === "draft"} onClick={() => void run("draft", () => send(false), "Đã lưu bản nháp. Trang công khai chưa đổi.")}>
						Lưu nháp
					</Button>
				) : null}
				{canPublish ? (
					<Button busy={busy === "publish"} onClick={() => void run("publish", () => send(true), "Đã xuất bản. Trang Trí Tuệ Phật Pháp sẽ đổi trong vòng vài phút.")}>
						Xuất bản
					</Button>
				) : null}
				{canEdit && state.hasDraft ? (
					<Button variant="secondary" busy={busy === "discard"} onClick={() => void run("discard", () => api("DELETE", `tri-tue/${state.block}/draft`), "Đã bỏ bản nháp. Biểu mẫu trở về bản đang xuất bản.")}>
						Bỏ nháp
					</Button>
				) : null}
				{state.hasDraft ? (
					<Button variant="secondary" busy={busy === "preview"} onClick={() => void openPreview()}>
						Xem thử bản nháp
					</Button>
				) : null}
			</div>
			{canEdit && !canPublish ? <p className="tq-hint">Bạn lưu được bản nháp; người có quyền xuất bản sẽ đăng lên trang.</p> : null}
			{!canEdit ? <p className="tq-hint">Bạn chỉ có quyền xem khối này.</p> : null}
		</section>
	);
}

// ------------------------------------------------------------------ header

function HeaderBlock({ state, ctx }: { state: BlockState; ctx: Ctx }) {
	const [h, setH] = useState<HeaderSetting>(asObject(state.draft ?? state.live, { ...TRI_TUE_DEFAULTS.header, ...ctx.data.defaults?.header }));
	const [url, setUrl] = useState(h.imageMediaId ? (ctx.data.media[h.imageMediaId] ?? "") : "");
	const [errors, setErrors] = useState<Record<string, string>>({});
	const set = (patch: Partial<HeaderSetting>) => setH((now) => ({ ...now, ...patch }));
	return (
		<BlockPanel state={state} ctx={ctx} value={() => h} errors={errors} onErrors={setErrors} preview={<p><strong>{h.title || "(chưa có tiêu đề)"}</strong>{h.text ? <span className="tq-muted"> — {h.text}</span> : null}</p>}>
			<TextField label="Tiêu đề" value={h.title} onChange={(e) => set({ title: e.target.value })} error={errors.title} maxLength={120} />
			<PositionSelect value={h.imagePosition} onChange={(imagePosition) => set({ imagePosition })} />
			<TextArea label="Mô tả" value={h.text} onChange={(e) => set({ text: e.target.value })} error={errors.text} maxLength={300} />
			<div className="tq-tt-wide">
				<PictureField label="Ảnh nền" value={h.imageMediaId ? { id: h.imageMediaId, url } : null} onChange={(p) => { setUrl(p?.url ?? ""); set({ imageMediaId: p?.id ?? null }); }} error={errors.imageMediaId} />
			</div>
		</BlockPanel>
	);
}

// ------------------------------------------------------------------ layout

function LayoutBlock({ state, ctx }: { state: BlockState; ctx: Ctx }) {
	const [rows, setRows] = useState(() => layoutRows(state.draft ?? state.live));
	const [errors, setErrors] = useState<Record<string, string>>({});
	return (
		<BlockPanel
			state={state}
			ctx={ctx}
			value={() => rows}
			errors={errors}
			onErrors={setErrors}
			preview={
				<ol>
					{rows.map((row) => (
						<li key={row.id}>{SECTION_LABELS[row.id]}{row.enabled ? "" : " (đang tắt)"}</li>
					))}
				</ol>
			}
		>
			<p className="tq-hint">Đầu trang và thanh chọn loại luôn ở trên cùng; các khối dưới đây hiện theo thứ tự này.</p>
			{errors._ || errors.layout ? <p className="tq-field-error">{errors._ || errors.layout}</p> : null}
			<ol className="tq-tt-list">
				{rows.map((row, index) => (
					<li key={row.id} className="tq-tt-row">
						<label className="tq-check">
							<input type="checkbox" checked={row.enabled} onChange={(e) => setRows(rows.map((item, at) => (at === index ? { ...item, enabled: e.target.checked } : item)))} />
							<span>{SECTION_LABELS[row.id as SectionId]} đang bật</span>
						</label>
						<MoveButtons index={index} length={rows.length} label={SECTION_LABELS[row.id as SectionId]} onMove={(to) => setRows(moved(rows, index, to))} />
					</li>
				))}
			</ol>
		</BlockPanel>
	);
}

// ------------------------------------------------------------------ featured and the four kinds

function FeaturedBlock({ state, ctx }: { state: BlockState; ctx: Ctx }) {
	const [f, setF] = useState<FeaturedSetting>(() => {
		const start = asObject<FeaturedSetting>(state.draft ?? state.live, TRI_TUE_DEFAULTS.featured);
		return { mode: start.mode === "pinned" ? "pinned" : "auto", pins: Array.isArray(start.pins) ? [...start.pins] : [] };
	});
	const [errors, setErrors] = useState<Record<string, string>>({});
	return (
		<BlockPanel state={state} ctx={ctx} value={() => f} errors={errors} onErrors={setErrors} preview={<p>{f.mode === "auto" ? "Tự chọn các mục mới và được xem nhiều." : `Ghim ${f.pins.length} mục, theo thứ tự đã chọn.`}</p>}>
			<SelectField label="Chế độ" value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value as FeaturedSetting["mode"] })} error={errors.mode}>
				<option value="auto">Tự động</option>
				<option value="pinned">Ghim tay</option>
			</SelectField>
			{f.mode === "pinned" ? <PinPicker label="Mục ghim nổi bật" pins={f.pins} max={3} titles={ctx.titles} onTitle={ctx.onTitle} onChange={(pins: Pin[]) => setF({ ...f, pins })} /> : null}
			{errors.pins ? <p className="tq-field-error">{errors.pins}</p> : null}
		</BlockPanel>
	);
}

function KindBlock({ kind, state, ctx }: { kind: Kind; state: BlockState; ctx: Ctx }) {
	const [k, setK] = useState<KindBlockSetting>(() => {
		const start = asObject<KindBlockSetting>(state.draft ?? state.live, { ...TRI_TUE_DEFAULTS[kind], ...ctx.data.defaults?.[kind] });
		return { ...start, pins: Array.isArray(start.pins) ? [...start.pins] : [] };
	});
	const [errors, setErrors] = useState<Record<string, string>>({});
	const set = (patch: Partial<KindBlockSetting>) => setK((now) => ({ ...now, ...patch }));
	const total = ctx.data.counts?.[kind];
	return (
		<BlockPanel
			hideTitle
			state={state}
			ctx={ctx}
			value={() => ({ ...k, count: Number(k.count) || 0 })}
			errors={errors}
			onErrors={setErrors}
			extra={typeof total === "number" ? <p className="tq-muted" data-testid={`count-${kind}`}>Hiện có {total} bài thuộc loại này.</p> : null}
			preview={<p><strong>{k.title || "(chưa có tiêu đề)"}</strong>{k.lead ? <span className="tq-muted"> — {k.lead}</span> : null}<br />Hiện {k.count} mục, {k.pins.length} mục ghim lên đầu. Nút: “{k.moreLabel}”.</p>}
		>
			<TextField label="Tiêu đề khối" value={k.title} onChange={(e) => set({ title: e.target.value })} error={errors.title} maxLength={80} />
			<TextField label="Câu dẫn" value={k.lead} onChange={(e) => set({ lead: e.target.value })} error={errors.lead} maxLength={240} />
			<TextField label="Số mục hiện (3 đến 8)" type="number" min={3} max={8} value={String(k.count)} onChange={(e) => set({ count: Number(e.target.value) })} error={errors.count} />
			<TextField label="Chữ của nút “Xem tất cả”" value={k.moreLabel} onChange={(e) => set({ moreLabel: e.target.value })} error={errors.moreLabel} maxLength={40} />
			<PinPicker label="Mục ghim lên đầu" pins={k.pins} max={4} titles={ctx.titles} onTitle={ctx.onTitle} onChange={(pins) => set({ pins })} />
			{errors.pins ? <p className="tq-field-error">{errors.pins}</p> : null}
			<p className="tq-hint">
				Tên, biểu tượng, thứ tự: sửa ở <Link href="/quan-tri/chuyen-muc">Chuyên mục</Link>.
			</p>
		</BlockPanel>
	);
}

// ------------------------------------------------------------------ reading, invite

function ReadingBlock({ state, ctx }: { state: BlockState; ctx: Ctx }) {
	const [cards, setCards] = useState<ReadingCardSetting[]>(() => {
		const saved = Array.isArray(state.draft ?? state.live) ? ((state.draft ?? state.live) as unknown[]) : [];
		return TRI_TUE_DEFAULTS.reading.map((card) => {
			const mine = saved.find((item) => isObject(item) && item.id === card.id);
			return { ...card, ...(isObject(mine) ? (mine as Partial<ReadingCardSetting>) : {}) };
		});
	});
	const [urls, setUrls] = useState<Record<string, string>>({});
	const [errors, setErrors] = useState<Record<string, string>>({});
	const edit = (index: number, patch: Partial<ReadingCardSetting>) => setCards((now) => now.map((card, at) => (at === index ? { ...card, ...patch } : card)));
	return (
		<BlockPanel
			state={state}
			ctx={ctx}
			value={() => cards}
			errors={errors}
			onErrors={setErrors}
			preview={
				<ul>
					{cards.map((card) => (
						<li key={card.id}>
							{card.enabled ? "" : "(đang tắt) "}
							<strong>{card.title || "(chưa có tiêu đề)"}</strong> — nút “{card.ctaLabel}” → {card.ctaHref || "(chưa có)"}
						</li>
					))}
				</ul>
			}
		>
			{cards.map((card, index) => {
				const err = (field: string) => errors[`${index}.${field}`] ?? errors[`${card.id}.${field}`];
				const url = card.imageMediaId ? (urls[card.id] ?? ctx.data.media[card.imageMediaId] ?? "") : "";
				return (
					<div key={card.id} className="tq-panel tq-tt-sub" role="group" aria-label={`Thẻ ${card.title || card.id}`}>
						<label className="tq-check">
							<input type="checkbox" checked={card.enabled} onChange={(e) => edit(index, { enabled: e.target.checked })} />
							<span>Thẻ {index + 1} đang bật</span>
						</label>
						<TextField label={`Tiêu đề thẻ ${index + 1}`} value={card.title} onChange={(e) => edit(index, { title: e.target.value })} error={err("title")} maxLength={120} />
						<TextArea label={`Mô tả thẻ ${index + 1}`} value={card.text} onChange={(e) => edit(index, { text: e.target.value })} error={err("text")} maxLength={400} />
						<div className="tq-tt-wide">
							<PictureField label={`Ảnh thẻ ${index + 1}`} value={card.imageMediaId ? { id: card.imageMediaId, url } : null} onChange={(p) => { setUrls((now) => ({ ...now, [card.id]: p?.url ?? "" })); edit(index, { imageMediaId: p?.id ?? null }); }} error={err("imageMediaId")} />
						</div>
						<div className="tq-toolbar tq-tt-wide">
							<TextField label={`Chữ trên nút ${index + 1}`} value={card.ctaLabel} onChange={(e) => edit(index, { ctaLabel: e.target.value })} error={err("ctaLabel")} maxLength={40} />
							<TextField label={`Đường dẫn của nút ${index + 1}`} value={card.ctaHref} onChange={(e) => edit(index, { ctaHref: e.target.value })} error={err("ctaHref")} hint="Bắt đầu bằng / hoặc https://" />
						</div>
					</div>
				);
			})}
		</BlockPanel>
	);
}

function InviteBlock({ state, ctx }: { state: BlockState; ctx: Ctx }) {
	const [v, setV] = useState<InviteSetting>(asObject(state.draft ?? state.live, { ...TRI_TUE_DEFAULTS.invite, ...ctx.data.defaults?.invite }));
	const [errors, setErrors] = useState<Record<string, string>>({});
	const set = (patch: Partial<InviteSetting>) => setV((now) => ({ ...now, ...patch }));
	return (
		<BlockPanel state={state} ctx={ctx} value={() => v} errors={errors} onErrors={setErrors} preview={<p><strong>{v.title || "(chưa có tiêu đề)"}</strong>{v.text ? <span className="tq-muted"> — {v.text}</span> : null}<br />Nút: “{v.ctaLabel}” → {v.ctaHref || "(chưa có)"}</p>}>
			<TextField label="Tiêu đề" value={v.title} onChange={(e) => set({ title: e.target.value })} error={errors.title} maxLength={120} />
			<TextArea label="Câu chữ" value={v.text} onChange={(e) => set({ text: e.target.value })} error={errors.text} maxLength={300} />
			<div className="tq-toolbar tq-tt-wide">
				<TextField label="Chữ trên nút" value={v.ctaLabel} onChange={(e) => set({ ctaLabel: e.target.value })} error={errors.ctaLabel} maxLength={40} />
				<TextField label="Đường dẫn của nút" value={v.ctaHref} onChange={(e) => set({ ctaHref: e.target.value })} error={errors.ctaHref} hint="Bắt đầu bằng / hoặc https://" />
			</div>
		</BlockPanel>
	);
}

const BLOCK_NAMES = BLOCK_GROUPS.flatMap((group) => group.blocks);

/** The status of a group or one block, as badges for its title: warnings, drafts, or "published" / "default". */
function StatusBadges({ blocks, warnings, names }: { blocks: BlockState[]; warnings: PageData["warnings"]; names: string[] }) {
	const s = groupStatus(blocks, warnings, names);
	const many = names.length > 1;
	return (
		<span className="tq-tt-disc-badges">
			{s.warnings > 0 ? <Badge tone="danger">{`Cảnh báo${many ? ` (${s.warnings})` : ""}`}</Badge> : null}
			{s.drafts > 0 ? <Badge tone="warn">{many ? `Có bản nháp (${s.drafts}/${s.total})` : "Có bản nháp"}</Badge> : null}
			{s.drafts === 0 && s.total > 0 && s.published === s.total ? <Badge tone="ok">Đã xuất bản</Badge> : null}
			{s.drafts === 0 && s.published < s.total ? <Badge>{many && s.published > 0 ? `Đã xuất bản ${s.published}/${s.total}` : "Dùng nội dung mặc định"}</Badge> : null}
		</span>
	);
}

/** A title button that shows or hides its body. The body stays in the page (hidden) so what was typed is kept. */
function Disclosure({ id, title, badges, open, onToggle, level = "group", children }: { id: string; title: string; badges: ReactNode; open: boolean; onToggle: () => void; level?: "group" | "sub"; children: ReactNode }) {
	return (
		<div className={`tq-tt-disc tq-tt-disc--${level}`} data-group={id}>
			<button type="button" className="tq-tt-disc-btn" id={`${id}-btn`} aria-expanded={open} aria-controls={`${id}-body`} onClick={onToggle}>
				<span aria-hidden="true">{open ? "▾" : "▸"}</span>
				<span className="tq-tt-disc-title">{title}</span>
				{badges}
			</button>
			<div className="tq-tt-disc-body" id={`${id}-body`} role="region" aria-labelledby={`${id}-btn`} hidden={!open}>
				{children}
			</div>
		</div>
	);
}

const KIND_GROUP = "bon-loai";

export function TriTueBuilder() {
	const loaded = useLoader(() => api<PageData>("GET", "tri-tue"), "tri-tue-builder");
	const { can } = useAdmin();
	const [version, setVersion] = useState(0);
	const [picked, setPicked] = useState<Record<string, string>>({});
	const [notes, setNotes] = useState<Record<string, string>>({});
	// Only the first group is open at the start; what the person opens or closes is kept in this state.
	const [open, setOpen] = useState<Record<string, boolean>>({ "dau-trang": true });
	const [barBusy, setBarBusy] = useState(false);
	const [barError, setBarError] = useState("");
	const [barNote, setBarNote] = useState("");
	const data = loaded.data;
	const refresh = () => loaded.reload();
	// Each card is re-made when the server's answer arrives (not when the request starts), so it shows what the server now holds.
	const [seen, setSeen] = useState<PageData | null>(null);
	if (data && data !== seen) {
		setSeen(data);
		setVersion((n) => n + 1);
	}
	const state = (name: string) => data?.blocks.find((block) => block.block === name);
	const ctx: Ctx | null = data ? { data, reload: refresh, notes, setNote: (block, text) => setNotes((now) => ({ ...now, [block]: text })), titles: { ...data.pinTitles, ...picked }, onTitle: (key, title) => setPicked((now) => ({ ...now, [key]: title })) } : null;
	const cards: Record<string, (s: BlockState, c: Ctx) => ReactNode> = {
		header: (s, c) => <HeaderBlock key={`header-${version}`} state={s} ctx={c} />,
		layout: (s, c) => <LayoutBlock key={`layout-${version}`} state={s} ctx={c} />,
		featured: (s, c) => <FeaturedBlock key={`featured-${version}`} state={s} ctx={c} />,
		book: (s, c) => <KindBlock key={`book-${version}`} kind="book" state={s} ctx={c} />,
		article: (s, c) => <KindBlock key={`article-${version}`} kind="article" state={s} ctx={c} />,
		audio: (s, c) => <KindBlock key={`audio-${version}`} kind="audio" state={s} ctx={c} />,
		video: (s, c) => <KindBlock key={`video-${version}`} kind="video" state={s} ctx={c} />,
		reading: (s, c) => <ReadingBlock key={`reading-${version}`} state={s} ctx={c} />,
		invite: (s, c) => <InviteBlock key={`invite-${version}`} state={s} ctx={c} />,
	};
	const toggle = (id: string) => setOpen((now) => ({ ...now, [id]: !now[id] }));
	const blocks = data?.blocks.filter((item) => BLOCK_NAMES.includes(item.block)) ?? [];
	const draftCount = blocks.filter((item) => item.hasDraft).length;
	const warned = BLOCK_NAMES.filter((name) => warningsFor(data?.warnings, name).length > 0);
	const kindGroup = BLOCK_GROUPS.find((group) => group.id === KIND_GROUP);
	const allIds = [...BLOCK_GROUPS.map((group) => group.id), ...(kindGroup?.blocks ?? []).map((name) => `kind-${name}`)];
	const everyOpen = allIds.every((id) => open[id]);

	/** Opens the group (and the sub-item) of a block, then brings its card into view and focuses its title. */
	function jumpTo(block: string) {
		const group = BLOCK_GROUPS.find((item) => item.blocks.includes(block));
		if (!group) return;
		setOpen((now) => ({ ...now, [group.id]: true, ...(group.id === KIND_GROUP ? { [`kind-${block}`]: true } : {}) }));
		window.setTimeout(() => {
			const title = document.getElementById(`tt-${block}`);
			title?.closest("section")?.scrollIntoView({ block: "start", behavior: "smooth" });
			title?.focus({ preventScroll: true });
		}, 50);
	}

	async function previewAll() {
		// Opened at once (inside the click) so the browser does not block it; its address follows.
		const tab = window.open("about:blank", "_blank");
		setBarBusy(true);
		setBarError("");
		setBarNote("");
		try {
			const link = await api<{ token: string; expiresAt: string; path: string }>("POST", "tri-tue/preview-token", {});
			const url = previewUrl(link);
			if (!url) throw new Error("Máy chủ không trả địa chỉ xem thử.");
			if (tab) {
				tab.opener = null;
				tab.location.href = url;
			} else window.location.assign(url);
			setBarNote(link.expiresAt ? `Đã mở bản xem thử; liên kết dùng được tới ${when(link.expiresAt)}.` : "Đã mở bản xem thử.");
		} catch (caught) {
			tab?.close();
			setBarError(errorText(caught));
		} finally {
			setBarBusy(false);
		}
	}

	return (
		<>
			<PageHeader title="Trang Trí Tuệ Phật Pháp" />
			<p className="tq-muted">
				Mỗi khối có bản nháp riêng; chỉ khi bấm “Xuất bản” thì trang công khai mới đổi. Bộ bài soạn tại <Link href="/quan-tri/bo-bai">Bộ bài</Link>.
			</p>
			{loaded.error ? (
				<>
					<Alert kind="error">{loaded.error}</Alert>
					<Button variant="secondary" onClick={loaded.reload}>
						Thử lại
					</Button>
				</>
			) : !data || !ctx ? (
				<Loading label="Đang tải các khối của trang…" />
			) : (
				<>
					<div className="tq-tt-bar" role="region" aria-label="Tình trạng các khối">
						<p className="tq-tt-bar-text" role="status">
							{draftCount > 0 ? <strong>{draftCount}/{blocks.length} khối có bản nháp chưa xuất bản</strong> : <span>Không có bản nháp nào chờ xuất bản.</span>}
						</p>
						<div className="tq-actions">
							{warned.map((name) => (
								<Button key={name} variant="secondary" className="tq-btn tq-btn--secondary tq-btn--small" onClick={() => jumpTo(name)} aria-label={`Đi tới cảnh báo ở khối ${state(name)?.label ?? name}`}>
									⚠ {state(name)?.label ?? name}
								</Button>
							))}
							{draftCount > 0 && can("pageTriTue", "view") ? (
								<Button variant="secondary" busy={barBusy} onClick={() => void previewAll()}>
									Xem thử bản nháp
								</Button>
							) : null}
							<Button variant="secondary" className="tq-btn tq-btn--secondary tq-btn--small" onClick={() => setOpen(Object.fromEntries(allIds.map((id) => [id, !everyOpen])))}>
								{everyOpen ? "Thu gọn tất cả" : "Mở tất cả"}
							</Button>
						</div>
					</div>
					{barError ? <Alert kind="error">{barError}</Alert> : null}
					{barNote ? <Alert kind="success">{barNote}</Alert> : null}
					{BLOCK_GROUPS.map((group) => (
						<Disclosure key={group.id} id={group.id} title={group.label} open={!!open[group.id]} onToggle={() => toggle(group.id)} badges={<StatusBadges blocks={blocks} warnings={data.warnings} names={group.blocks} />}>
							{group.id === KIND_GROUP
								? group.blocks.map((name) => {
										const s = state(name);
										return s ? (
											<Disclosure key={name} id={`kind-${name}`} level="sub" title={s.label} open={!!open[`kind-${name}`]} onToggle={() => toggle(`kind-${name}`)} badges={<StatusBadges blocks={blocks} warnings={data.warnings} names={[name]} />}>
												{cards[name]?.(s, ctx)}
											</Disclosure>
										) : null;
									})
								: group.blocks.map((name) => {
										const s = state(name);
										return s ? cards[name]?.(s, ctx) : null;
									})}
						</Disclosure>
					))}
				</>
			)}
		</>
	);
}
