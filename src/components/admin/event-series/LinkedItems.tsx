"use client";

// "Mục có sẵn": a calendar event or posts that were there before the holding. They are shown with it and never written to by it.
import Link from "next/link";
import { useState } from "react";
import type { LinkedItem, LinkOptions } from "@/admin/eventSeries/types";
import { api } from "../api";
import { useDebounced, useLoader } from "../media/imageTools";
import { dateVn } from "../special/kit";
import { Alert, Badge, Button, Loading, SelectField, TextField } from "../ui";
import { at, useLanding, type DocForm } from "./kit";

const KIND: Record<LinkedItem["type"], string> = { event: "Sự kiện", post: "Bài viết" };

export function LinkedItems({ form, instanceId, known, onKnown }: { form: DocForm; instanceId: string; known: LinkedItem[]; onKnown: (item: LinkedItem) => void }) {
	const { doc, update, error, readOnly } = form;
	const [adding, setAdding] = useState(false);
	const land = useLanding();
	const find = (type: string, id: string) => known.find((item) => item.type === type && item.id === id);
	function remove(index: number) {
		const item = doc.linked[index];
		update((now) => ({ ...now, linked: now.linked.filter((one) => one.type !== item.type || one.id !== item.id) }));
		land([at(`go-muc-${Math.min(index, doc.linked.length - 2)}`), at("tim-mo"), at("tim-muc")]);
	}
	return (
		<div className="tq-kt-fields" data-path="linked" tabIndex={-1}>
			<p className="tq-hint">Dùng khi sự kiện đã có trong lịch, hoặc bài viết về kỳ này đã đăng từ trước. Mục gắn vào hiện ở trang của kỳ; nội dung mục đó không bị sửa.</p>
			{error("linked") ? <Alert kind="error">{error("linked")}</Alert> : null}
			{doc.linked.length ? (
				<ul className="tq-kt-list">
					{doc.linked.map((item, index) => {
						const row = find(item.type, item.id);
						return (
							<li key={`${item.type}:${item.id}`} className="tq-kt-row" data-path={`linked.${index}`}>
								<span className="tq-kt-row-text">
									<Badge>{KIND[item.type]}</Badge> {row ? <Link href={row.adminPath}>{row.title}</Link> : "Mục này không còn. Hãy gỡ ra."}
									{row?.date ? <span className="tq-muted"> {dateVn(row.date)}</span> : null}
									{error(`linked.${index}`) ? <span className="tq-field-error"> {error(`linked.${index}`)}</span> : null}
								</span>
								{readOnly ? null : (
									<Button variant="secondary" aria-label={`Gỡ ${row?.title ?? "mục không còn"} khỏi kỳ`} data-focus={`go-muc-${index}`} onClick={() => remove(index)}>
										Gỡ
									</Button>
								)}
							</li>
						);
					})}
				</ul>
			) : (
				<p>Chưa gắn mục nào.</p>
			)}
			{readOnly ? null : adding ? <Search form={form} instanceId={instanceId} onKnown={onKnown} onClose={() => (setAdding(false), land([at("tim-mo")]))} /> : (
				<div>
					<Button variant="secondary" data-focus="tim-mo" onClick={() => (setAdding(true), land([at("tim-muc")]))}>
						Tìm mục để gắn
					</Button>
				</div>
			)}
		</div>
	);
}

function Search({ form, instanceId, onKnown, onClose }: { form: DocForm; instanceId: string; onKnown: (item: LinkedItem) => void; onClose: () => void }) {
	const { doc, update } = form;
	const land = useLanding();
	const hasEvent = doc.linked.some((item) => item.type === "event");
	const [type, setType] = useState<LinkedItem["type"]>(hasEvent ? "post" : "event");
	const [q, setQ] = useState("");
	const search = useDebounced(q.trim(), 300);
	const query = new URLSearchParams({ type, q: search, instance: instanceId }).toString();
	const list = useLoader(async () => ({ query, ...(await api<LinkOptions>("GET", `event-instances/link-options?${query}`)) }), query);
	const rows = list.data?.query === query ? list.data.items : null;
	return (
		<div className="tq-kt-group" role="search" aria-label="Tìm mục có sẵn">
			<div className="tq-kt-two">
				<SelectField label="Loại mục" value={type} onChange={(e) => setType(e.target.value as LinkedItem["type"])}>
					<option value="event">Sự kiện trong Lịch tu học</option>
					<option value="post">Bài viết</option>
				</SelectField>
				<TextField label="Tìm theo tên" data-focus="tim-muc" type="search" value={q} onChange={(e) => setQ(e.target.value)} />
			</div>
			{type === "event" && hasEvent ? <Alert kind="info">Mỗi kỳ chỉ gắn được một sự kiện. Muốn đổi, hãy gỡ sự kiện đang gắn trước.</Alert> : null}
			{list.error ? (
				<>
					<Alert kind="error">{list.error}</Alert>
					<Button variant="secondary" onClick={list.reload}>
						Thử lại
					</Button>
				</>
			) : !rows ? (
				<Loading label="Đang tìm…" />
			) : rows.length === 0 ? (
				<p className="tq-hint">Không có mục nào khớp. Mục đã thuộc kỳ khác không hiện ở đây.</p>
			) : (
				<ul className="tq-kt-list" aria-label="Kết quả tìm">
					{rows.map((row, index) => {
						const there = doc.linked.some((item) => item.type === row.type && item.id === row.id);
						return (
							<li key={row.id} className="tq-kt-row">
								<span className="tq-kt-row-text">
									{row.title}
									{row.date ? <span className="tq-muted"> {dateVn(row.date)}</span> : null}
								</span>
								<Button
									variant="secondary"
									data-focus={`gan-${row.id}`}
									disabled={there || doc.linked.length >= 30 || (row.type === "event" && hasEvent)}
									aria-label={`Gắn ${row.title}`}
									onClick={() => {
										onKnown(row);
										update((now) => ({ ...now, linked: [...now.linked, { type: row.type, id: row.id }] }));
										// This button is off now ("Đã gắn"): on to the next one, or back to the search.
										land([...rows.slice(index + 1).map((one) => at(`gan-${one.id}`)), at("tim-muc")]);
									}}
								>
									{there ? "Đã gắn" : "Gắn"}
								</Button>
							</li>
						);
					})}
				</ul>
			)}
			<div>
				<Button variant="link" onClick={onClose}>
					Đóng phần tìm
				</Button>
			</div>
		</div>
	);
}
