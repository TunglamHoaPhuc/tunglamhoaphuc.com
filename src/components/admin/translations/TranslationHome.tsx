"use client";

// /quan-tri/ban-dich: how far each language is, and the items to translate. The language is in the address (?ngon-ngu=en), so coming back
// from an item shows the same one.
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import type { LangSummary, TranslationItem } from "@/admin/translations/service";
import { isLang, type Lang } from "@/libs/translations/interface";
import { api, apiList } from "../api";
import { useDebounced, useLoader, usePage } from "../media/imageTools";
import { Alert, Button, EmptyState, Loading, PageHeader, Pager, TextField } from "../ui";
import { editorHref, LANG_LABELS, LangPicker, StateBadge } from "./kit";

export function TranslationHome() {
	const router = useRouter();
	const asked = useSearchParams().get("ngon-ngu");
	const lang: Lang = isLang(asked) ? asked : "en";
	const langs = useLoader(() => api<{ langs: LangSummary[] }>("GET", "translations"), "translations");
	const mine = langs.data?.langs.find((item) => item.lang === lang);
	return (
		<>
			<PageHeader title="Bản dịch">
				<Link className="tq-btn tq-btn--secondary" href="/quan-tri/ban-dich/thuat-ngu">
					Bảng thuật ngữ
				</Link>
			</PageHeader>
			<p className="tq-muted">Người xem chỉ thấy bản đã duyệt. Một ngôn ngữ chỉ hiện trên trang khi toàn bộ chữ giao diện của ngôn ngữ đó đã được duyệt.</p>
			<LangPicker value={lang} onPick={(next) => router.replace(`/quan-tri/ban-dich?ngon-ngu=${next}`, { scroll: false })} />
			<section className="tq-panel" aria-labelledby="bd-giao-dien">
				<h2 className="tq-h2" id="bd-giao-dien">
					Chữ giao diện
				</h2>
				{langs.error ? (
					<>
						<Alert kind="error">{langs.error}</Alert>
						<Button variant="secondary" onClick={langs.reload}>
							Thử lại
						</Button>
					</>
				) : !mine ? (
					<Loading />
				) : (
					<>
						<p>
							{mine.open ? `${LANG_LABELS[lang]} đang mở cho người xem ở địa chỉ /${lang}.` : `${LANG_LABELS[lang]} chưa mở: địa chỉ /${lang} trả lời “không tìm thấy” và nút chọn ngôn ngữ không có ngôn ngữ này.`}
						</p>
						{mine.waiting ? <Alert kind="warning">{mine.open ? `Có ${mine.waiting} chữ mới (menu, chân trang hoặc đầu trang chủ) chưa có bản dịch được duyệt, đang không hiện ở /${lang}.` : `Có ${mine.waiting} chữ mới chưa có bản dịch được duyệt.`} Hãy dịch và duyệt lại chữ giao diện.</Alert> : null}
						<ul className="tq-bd-list">
							<li className="tq-bd-row">
								<Link href={editorHref("interface", "ui", lang)}>Menu, chân trang, nút và nhãn</Link>
								<span className="tq-muted">
									{mine.filled}/{mine.total} chữ
								</span>
								<StateBadge state={mine.state} />
							</li>
						</ul>
					</>
				)}
			</section>
			<Items kind="page" lang={lang} title="Trang Giới thiệu" empty="Chưa có chủ đề Giới thiệu nào đang hiện trên trang." />
			<Items kind="post" lang={lang} title="Bài viết" empty="Chưa có bài viết nào đang hiện trên trang." searchable />
		</>
	);
}

function Items({ kind, lang, title, empty, searchable }: { kind: "page" | "post"; lang: Lang; title: string; empty: string; searchable?: boolean }) {
	const [word, setWord] = useState("");
	const query = useDebounced(word.trim(), 300);
	const [page, setPage] = usePage(query);
	const list = useLoader(() => apiList<TranslationItem>(`translations/items/${kind}?${new URLSearchParams({ q: query, page: String(page), pageSize: "20" })}`), `${kind} ${query} ${page}`);
	const id = `bd-${kind}`;
	return (
		<section className="tq-panel" aria-labelledby={id}>
			<h2 className="tq-h2" id={id}>
				{title}
			</h2>
			{searchable ? <TextField label="Tìm bài" type="search" value={word} onChange={(event) => setWord(event.target.value)} maxLength={200} /> : null}
			{list.error ? (
				<>
					<Alert kind="error">{list.error}</Alert>
					<Button variant="secondary" onClick={list.reload}>
						Thử lại
					</Button>
				</>
			) : !list.data ? (
				<Loading />
			) : list.data.rows.length === 0 ? (
				<EmptyState>{query ? "Không có bài nào khớp." : empty}</EmptyState>
			) : (
				<>
					<ul className="tq-bd-list" aria-busy={list.loading || undefined}>
						{list.data.rows.map((item) => (
							<li key={item.refId} className="tq-bd-row">
								<Link href={editorHref(kind, item.refId, lang)}>{item.title}</Link>
								<StateBadge state={item.states[lang]} />
							</li>
						))}
					</ul>
					<Pager page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} />
				</>
			)}
		</section>
	);
}
