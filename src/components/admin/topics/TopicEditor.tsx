"use client";

// One topic: its details, the order of what carries it (the learning path of its page), merging it into another and removing it. The details and
// the order save apart; both carry `version`, and a 409 offers the newest version in the page instead of writing over it.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, ApiClientError } from "../api";
import { useAdmin } from "../AdminProvider";
import { at, useLanding } from "../event-series/kit";
import { useLoader } from "../media/imageTools";
import { ConfirmDelete, Feedback, moved, MoveButtons } from "../special/kit";
import { Alert, Badge, Button, EmptyState, errorText, fieldErrors, Loading, PageHeader, SelectField, TextArea, TextField } from "../ui";
import { LeaveNotice, useLeaveGuard } from "../useLeaveGuard";
import { byGroup, ENTRY_LABELS, publicNote, TOPIC_STATUS, wordsOf, type TopicDetail, type TopicEntry, type TopicRow } from "./logic";

type Listing = { groups: string[]; topics: TopicRow[] };

const back = (
	<Link href="/quan-tri/chu-de" className="tq-back">
		← Chủ đề
	</Link>
);

export function TopicEditor({ id }: { id?: string }) {
	const listing = useLoader(() => api<Listing>("GET", "topics"), "topics-for-editor");
	const detail = useLoader(() => (id ? api<TopicDetail>("GET", `topics/${encodeURIComponent(id)}`) : Promise.resolve(null)), `topic-${id ?? "moi"}`);
	const failed = detail.error || listing.error;
	if (failed) {
		return (
			<>
				<PageHeader title="Chủ đề" back={back} />
				<Alert kind="error">{failed}</Alert>
				<Button
					variant="secondary"
					onClick={() => {
						detail.reload();
						listing.reload();
					}}
				>
					Thử lại
				</Button>
			</>
		);
	}
	if (!listing.data || listing.loading || detail.loading || (id && !detail.data)) return <Loading />;
	return (
		<EditorBody
			key={`${id ?? "moi"}-${detail.data?.version ?? 0}`}
			id={id}
			initial={detail.data}
			listing={listing.data}
			onReload={() => {
				detail.reload();
				listing.reload();
			}}
		/>
	);
}

const infoOf = (topic: TopicDetail | null) => ({ title: topic?.title ?? "", slug: topic?.slug ?? "", groupName: topic?.groupName ?? "", description: topic?.description ?? "", keywords: (topic?.keywords ?? []).join("\n"), status: topic?.status ?? "published" });

function EditorBody({ id, initial, listing, onReload }: { id?: string; initial: TopicDetail | null; listing: Listing; onReload: () => void }) {
	const router = useRouter();
	const { can } = useAdmin();
	const canUpdate = can("topics", id ? "update" : "create");
	const [saved, setSaved] = useState(initial);
	const [info, setInfo] = useState(() => infoOf(initial));
	const [items, setItems] = useState<TopicEntry[]>(initial?.items ?? []);
	const [busy, setBusy] = useState("");
	const [error, setError] = useState("");
	const [notice, setNotice] = useState("");
	const [fields, setFields] = useState<Record<string, string>>({});
	const [itemsMessage, setItemsMessage] = useState({ error: "", notice: "" });
	const [conflict, setConflict] = useState(false);
	const land = useLanding();

	const infoDirty = canUpdate && JSON.stringify(info) !== JSON.stringify(infoOf(saved));
	const keyOf = (item: TopicEntry) => `${item.type}:${item.id}`;
	const itemsDirty = items.map(keyOf).join() !== (saved?.items ?? []).map(keyOf).join();
	const guard = useLeaveGuard((infoDirty || itemsDirty) && busy !== "leave");
	const set = (patch: Partial<typeof info>) => setInfo((now) => ({ ...now, ...patch }));

	/** Runs a write; a lost race shows the block that offers the newest version. */
	async function run(name: string, work: () => Promise<void>, fail: (message: string, caught: unknown) => void) {
		setBusy(name);
		setConflict(false);
		try {
			await work();
		} catch (caught) {
			if (caught instanceof ApiClientError && caught.code === "conflict") {
				setConflict(true);
				land([at("cd-xung-dot")]);
			}
			else fail(errorText(caught), caught);
		} finally {
			setBusy((now) => (now === name ? "" : now));
		}
	}

	const saveInfo = () => {
		setError("");
		setNotice("");
		setFields({});
		return run(
			"info",
			async () => {
				const body = { ...info, slug: info.slug || undefined, keywords: wordsOf(info.keywords) };
				if (!id || !saved) {
					const made = await api<TopicDetail>("POST", "topics", body);
					setBusy("leave");
					router.replace(`/quan-tri/chu-de/${encodeURIComponent(made.id)}`);
					return;
				}
				const next = await api<TopicDetail>("PUT", `topics/${encodeURIComponent(id)}`, { ...body, version: saved.version });
				setSaved({ ...next, items: saved.items });
				setInfo(infoOf(next));
				setNotice("Đã lưu chủ đề.");
			},
			(message, caught) => {
				setError(message);
				setFields(fieldErrors(caught));
			},
		);
	};

	const saveItems = () => {
		setItemsMessage({ error: "", notice: "" });
		return run(
			"items",
			async () => {
				const next = await api<TopicDetail>("PUT", `topics/${encodeURIComponent(id!)}/items`, { version: saved!.version, items: items.map(({ type, id: itemId }) => ({ type, id: itemId })) });
				setSaved(next);
				setItems(next.items);
				setItemsMessage({ error: "", notice: "Đã lưu thứ tự." });
			},
			(message) => setItemsMessage({ error: message, notice: "" }),
		);
	};

	const remove = () =>
		run(
			"delete",
			async () => {
				await api("DELETE", `topics/${encodeURIComponent(id!)}`);
				setBusy("leave");
				router.replace("/quan-tri/chu-de");
			},
			(message) => {
				setError(message);
				land([at("cd-ket-qua")]);
			},
		);

	return (
		<>
			<PageHeader title={saved ? saved.title : "Thêm chủ đề"} back={back} />
			<LeaveNotice guard={guard} />
			{conflict ? (
				<div className="tq-alert tq-alert--warning" role="alert" data-focus="cd-xung-dot" tabIndex={-1}>
					<p style={{ margin: "0 0 8px" }}>Chủ đề vừa được người khác sửa nên lần lưu của bạn chưa được ghi. Tải bản mới nhất rồi làm lại; những gì bạn đang nhập ở trang này sẽ mất.</p>
					<Button variant="secondary" onClick={onReload}>
						Tải bản mới nhất
					</Button>
				</div>
			) : null}

			<section className="tq-panel" aria-labelledby="cd-info">
				<h2 className="tq-h2" id="cd-info">
					Thông tin chủ đề {saved ? <Badge tone={saved.status === "published" ? "ok" : "warn"}>{TOPIC_STATUS[saved.status]}</Badge> : null}
				</h2>
				<div data-focus="cd-ket-qua" tabIndex={-1}>
					<Feedback error={error} notice={notice} />
				</div>
				{saved ? (
					<p className="tq-hint" style={{ marginBottom: 12 }}>
						{publicNote(saved)}.
					</p>
				) : null}
				<fieldset className="tq-tt-fields" disabled={!canUpdate}>
					<TextField label="Tên chủ đề" value={info.title} onChange={(event) => set({ title: event.target.value })} error={fields.title} maxLength={120} required />
					<SelectField label="Mảng nội dung" value={info.groupName} onChange={(event) => set({ groupName: event.target.value })} error={fields.groupName} hint="Mỗi chủ đề thuộc đúng một mảng.">
						<option value="">Chọn mảng</option>
						{listing.groups.map((name) => (
							<option key={name} value={name}>
								{name}
							</option>
						))}
					</SelectField>
					<TextField label="Đường dẫn" value={info.slug} onChange={(event) => set({ slug: event.target.value })} error={fields.slug} hint={id ? "Đổi đường dẫn thì địa chỉ cũ của trang chủ đề không còn dùng được." : "Để trống thì tự tạo từ tên."} maxLength={160} spellCheck={false} />
					<SelectField label="Trạng thái" value={info.status} onChange={(event) => set({ status: event.target.value })} error={fields.status}>
						<option value="published">{TOPIC_STATUS.published}</option>
						<option value="draft">{TOPIC_STATUS.draft}</option>
					</SelectField>
					<TextArea label="Giới thiệu (hiện đầu trang chủ đề)" value={info.description} onChange={(event) => set({ description: event.target.value })} error={fields.description} rows={3} maxLength={1000} hint="Để trống thì trang chủ đề không có đoạn giới thiệu." />
					<TextArea label="Từ khóa liên quan" value={info.keywords} onChange={(event) => set({ keywords: event.target.value })} error={fields.keywords} rows={4} hint="Mỗi dòng một từ khóa. Dùng để tìm chủ đề trong ô chọn." />
				</fieldset>
				{canUpdate ? (
					<Button busy={busy === "info" || busy === "leave"} onClick={() => void saveInfo()}>
						{id ? "Lưu chủ đề" : "Tạo chủ đề"}
					</Button>
				) : (
					<p className="tq-hint">Bạn chỉ có quyền xem chủ đề này.</p>
				)}
			</section>

			{id && saved ? (
				<section className="tq-panel" aria-labelledby="cd-items">
					<h2 className="tq-h2" id="cd-items">
						Lộ trình học ({items.length} mục)
					</h2>
					<p className="tq-hint" style={{ marginBottom: 12 }}>
						Trang chủ đề hiện các mục theo đúng thứ tự này. Gắn hoặc gỡ mục ở biểu mẫu của bài viết và bảo tượng.
					</p>
					<Feedback error={itemsMessage.error} notice={itemsMessage.notice} />
					{items.length === 0 ? <EmptyState>Chưa có mục nào gắn chủ đề này.</EmptyState> : null}
					<ol className="tq-tt-list">
						{items.map((item, index) => (
							<li key={keyOf(item)} className="tq-tt-row">
								<span className="tq-tt-row-text">
									<Badge>{ENTRY_LABELS[item.type] ?? item.type}</Badge> {item.title}
									{item.live ? null : <span className="tq-muted"> (chưa đăng)</span>}
								</span>
								{canUpdate ? <MoveButtons index={index} length={items.length} label={item.title} onMove={(to) => setItems(moved(items, index, to))} /> : null}
							</li>
						))}
					</ol>
					{canUpdate && items.length > 1 ? (
						<Button busy={busy === "items"} disabled={!itemsDirty} onClick={() => void saveItems()}>
							Lưu thứ tự
						</Button>
					) : null}
				</section>
			) : null}

			{id && saved && can("topics", "delete") ? (
				<>
					<MergePanel
						topic={saved}
						others={listing.topics.filter((topic) => topic.id !== id)}
						blocked={infoDirty || itemsDirty}
						busy={busy === "merge" || busy === "leave"}
						onMerge={(into, fail) =>
							void run(
								"merge",
								async () => {
									const kept = await api<TopicDetail>("POST", `topics/${encodeURIComponent(id)}/merge`, { version: saved.version, intoId: into.id, intoVersion: into.version });
									setBusy("leave");
									router.replace(`/quan-tri/chu-de/${encodeURIComponent(kept.id)}`);
								},
								fail,
							)
						}
					/>
					<section className="tq-panel" aria-labelledby="cd-xoa">
						<h2 className="tq-h2" id="cd-xoa">
							Xóa chủ đề
						</h2>
						<p className="tq-hint" style={{ marginBottom: 12 }}>
							Bài viết và bảo tượng không bị xóa. Khôi phục chủ đề từ thùng rác thì các mục đã gắn trở lại như cũ.
						</p>
						<ConfirmDelete what="chủ đề" busy={busy === "delete"} onConfirm={() => void remove()} />
					</section>
				</>
			) : null}
		</>
	);
}

function MergePanel({ topic, others, blocked, busy, onMerge }: { topic: TopicDetail; others: TopicRow[]; blocked: boolean; busy: boolean; onMerge: (into: TopicRow, fail: (message: string) => void) => void }) {
	const [intoId, setIntoId] = useState("");
	const [asking, setAsking] = useState(false);
	const [error, setError] = useState("");
	const into = others.find((item) => item.id === intoId);
	return (
		<section className="tq-panel" aria-labelledby="cd-gop">
			<h2 className="tq-h2" id="cd-gop">
				Gộp vào chủ đề khác
			</h2>
			<Feedback error={error} />
			<SelectField
				label="Chủ đề nhận"
				value={intoId}
				onChange={(event) => {
					setIntoId(event.target.value);
					setAsking(false);
				}}
				hint={`Mọi mục đang gắn “${topic.title}” chuyển sang chủ đề nhận, không mục nào mất.`}
			>
				<option value="">Chọn chủ đề nhận</option>
				{byGroup(others).map((group) => (
					<optgroup key={group.name} label={group.name}>
						{group.topics.map((item) => (
							<option key={item.id} value={item.id}>
								{item.title}
							</option>
						))}
					</optgroup>
				))}
			</SelectField>
			{blocked ? <p className="tq-hint">Lưu các thay đổi ở trên trước khi gộp.</p> : null}
			{asking && into ? (
				<div className="tq-alert tq-alert--warning" role="alert">
					<p style={{ margin: "0 0 8px" }}>
						Chuyển {topic.itemCount} mục của “{topic.title}” sang “{into.title}”, rồi đưa “{topic.title}” vào thùng rác?
					</p>
					<span className="tq-actions">
						<Button variant="danger" busy={busy} onClick={() => onMerge(into, setError)}>
							Gộp chủ đề
						</Button>
						<Button variant="secondary" disabled={busy} onClick={() => setAsking(false)}>
							Không gộp
						</Button>
					</span>
				</div>
			) : (
				<Button variant="secondary" disabled={!into || blocked || busy} onClick={() => setAsking(true)}>
					Gộp…
				</Button>
			)}
		</section>
	);
}
