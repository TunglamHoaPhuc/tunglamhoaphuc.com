"use client";

// /quan-tri/chu-de: the topics by group (nine groups from the temple's list), with what each holds; the order inside a group; and the button that
// loads the proposed list. A topic is edited, merged and removed on its own page.
import Link from "next/link";
import { useId, useState } from "react";
import { api } from "../api";
import { useAdmin } from "../AdminProvider";
import { useLoader } from "../media/imageTools";
import { Feedback, moved, MoveButtons } from "../special/kit";
import { Alert, Badge, Button, EmptyState, errorText, Loading, PageHeader, TextField } from "../ui";
import { LeaveNotice, useLeaveGuard } from "../useLeaveGuard";
import { byGroup, publicNote, searchTopics, TOPIC_STATUS, type TopicRow } from "./logic";

type Listing = { groups: string[]; topics: TopicRow[] };
type Seeded = { added: number; skipped: number; drafts: number };

export function TopicsManager() {
	const { can } = useAdmin();
	const list = useLoader(() => api<Listing>("GET", "topics"), "topics-list");
	const [saved, setSaved] = useState<{ from: Listing | null; now: Listing } | null>(null);
	const [typed, setTyped] = useState("");
	const [opened, setOpened] = useState<string[]>([]);
	const [order, setOrder] = useState<{ group: string; ids: string[] } | null>(null);
	const [busy, setBusy] = useState("");
	const [notice, setNotice] = useState("");
	const [error, setError] = useState("");
	const guard = useLeaveGuard(order !== null);

	// The answer to a save is the list as it is now; a reload replaces it.
	const data = saved && saved.from === list.data ? saved.now : list.data;
	const topics = data?.topics ?? [];
	const searching = typed.trim() !== "";
	const found = searchTopics(topics, typed);
	const rank = new Map((data?.groups ?? []).map((name, index) => [name, index]));
	const groups = byGroup(found).sort((a, b) => (rank.get(a.name) ?? 99) - (rank.get(b.name) ?? 99));

	async function seed() {
		setBusy("seed");
		setNotice("");
		setError("");
		try {
			const result = await api<Seeded>("POST", "topics/seed", {});
			setNotice(
				result.added
					? `Đã nạp ${result.added} chủ đề của danh mục đề xuất${result.skipped ? `, giữ nguyên ${result.skipped} chủ đề đã có` : ""}.${result.drafts ? ` ${result.drafts} chủ đề chưa chắc tên được để ở bản nháp; hãy xem lại tên rồi chuyển sang dùng trên trang.` : ""}`
					: "Danh mục đề xuất đã được nạp đủ; không có gì thay đổi.",
			);
			list.reload();
		} catch (caught) {
			setError(errorText(caught));
		} finally {
			setBusy("");
		}
	}

	async function saveOrder() {
		if (!order) return;
		setBusy("order");
		setNotice("");
		setError("");
		try {
			const now = await api<Listing>("PUT", "topics/order", { groupName: order.group, ids: order.ids });
			setSaved({ from: list.data, now });
			setOrder(null);
			setNotice(`Đã lưu thứ tự của mảng ${order.group}.`);
		} catch (caught) {
			setError(errorText(caught));
		} finally {
			setBusy("");
		}
	}

	return (
		<>
			<PageHeader title="Chủ đề">
				{can("topics", "create") ? (
					<>
						<Button variant="secondary" busy={busy === "seed"} onClick={() => void seed()}>
							Nạp danh mục đề xuất
						</Button>
						<Link href="/quan-tri/chu-de/moi" className="tq-btn tq-btn--primary">
							Thêm chủ đề
						</Link>
					</>
				) : null}
			</PageHeader>
			<p className="tq-muted">Chủ đề gắn cho bài viết và bảo tượng ngay trong biểu mẫu của chúng. Trang công khai mở trang riêng cho chủ đề có từ 3 mục đã đăng.</p>
			<LeaveNotice guard={guard}>Thứ tự vừa sắp chưa được lưu và sẽ mất.</LeaveNotice>
			<Feedback error={error} notice={notice} />
			{list.error ? (
				<>
					<Alert kind="error">{list.error}</Alert>
					<Button variant="secondary" onClick={list.reload}>
						Thử lại
					</Button>
				</>
			) : !data ? (
				<Loading />
			) : topics.length === 0 ? (
				<EmptyState>Chưa có chủ đề nào. Bấm “Nạp danh mục đề xuất” để lấy danh mục của nhà chùa, hoặc thêm từng chủ đề.</EmptyState>
			) : (
				<>
					<div role="search" aria-label="Tìm chủ đề" className="tq-cd-search">
						<TextField label={`Tìm trong ${topics.length} chủ đề`} type="search" value={typed} onChange={(event) => setTyped(event.target.value)} placeholder="Gõ tên hoặc từ khóa…" autoComplete="off" />
					</div>
					{searching && found.length === 0 ? <EmptyState>Không có chủ đề nào khớp.</EmptyState> : null}
					{groups.map((group) => (
						<Group
							key={group.name}
							name={group.name}
							topics={order?.group === group.name && !searching ? order.ids.flatMap((id) => group.topics.find((topic) => topic.id === id) ?? []) : group.topics}
							open={searching || opened.includes(group.name)}
							onToggle={() => setOpened((now) => (now.includes(group.name) ? now.filter((name) => name !== group.name) : [...now, group.name]))}
							canOrder={can("topics", "update") && !searching && (order === null || order.group === group.name)}
							waiting={order !== null && order.group !== group.name && !searching ? order.group : ""}
							dirty={order?.group === group.name}
							busy={busy === "order"}
							onOrder={(ids) => setOrder({ group: group.name, ids })}
							onSave={() => void saveOrder()}
							onCancel={() => setOrder(null)}
						/>
					))}
				</>
			)}
		</>
	);
}

function Group({ name, topics, open, onToggle, canOrder, waiting, dirty, busy, onOrder, onSave, onCancel }: { name: string; topics: TopicRow[]; open: boolean; onToggle: () => void; canOrder: boolean; /** The group whose new order has to be saved first. */ waiting: string; dirty: boolean; busy: boolean; onOrder: (ids: string[]) => void; onSave: () => void; onCancel: () => void }) {
	const uid = useId();
	return (
		<section className="tq-tt-disc" aria-labelledby={`${uid}-t`}>
			<h2 className="tq-cd-h">
				<button type="button" className="tq-tt-disc-btn" aria-expanded={open} aria-controls={`${uid}-b`} onClick={onToggle}>
					<span id={`${uid}-t`} className="tq-tt-disc-title">
						{name}
					</span>
					<span className="tq-tt-disc-badges">
						<Badge>{topics.length} chủ đề</Badge>
						<Badge tone={topics.some((topic) => topic.itemCount) ? "ok" : "neutral"}>{topics.filter((topic) => topic.itemCount).length} đã có mục</Badge>
					</span>
				</button>
			</h2>
			<div id={`${uid}-b`} className="tq-tt-disc-body" hidden={!open}>
				{dirty ? (
					<div className="tq-alert tq-alert--warning" role="status">
						<p style={{ margin: "0 0 8px" }}>Thứ tự mới chưa được lưu.</p>
						<span className="tq-actions">
							<Button busy={busy} onClick={onSave}>
								Lưu thứ tự
							</Button>
							<Button variant="secondary" disabled={busy} onClick={onCancel}>
								Bỏ thứ tự mới
							</Button>
						</span>
					</div>
				) : null}
				{waiting ? <p className="tq-hint">Lưu thứ tự của mảng {waiting} trước khi sắp mảng này.</p> : null}
				<ol className="tq-tt-list">
					{topics.map((topic, index) => (
						<li key={topic.id} className="tq-tt-row">
							<span className="tq-tt-row-text">
								<Link href={`/quan-tri/chu-de/${encodeURIComponent(topic.id)}`}>{topic.title}</Link>{" "}
								{topic.status === "draft" ? <Badge tone="warn">{TOPIC_STATUS.draft}</Badge> : null}
								<span className="tq-cd-note">
									{topic.itemCount} mục, {topic.publicCount} đã đăng. {publicNote(topic)}.
								</span>
							</span>
							{canOrder ? <MoveButtons index={index} length={topics.length} label={topic.title} onMove={(to) => onOrder(moved(topics, index, to).map((item) => item.id))} /> : null}
						</li>
					))}
				</ol>
			</div>
		</section>
	);
}
