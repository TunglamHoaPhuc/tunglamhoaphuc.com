"use client";

// /quan-tri/ban-dich/sua: one item in one language, the Vietnamese original beside the draft. Saving never changes what visitors see; only
// "Duyệt" lets the saved draft out, and "Gỡ duyệt" takes it back.
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import type { ArticleDoc, Doc, InterfaceDoc } from "@/admin/translations/documents";
import type { TranslationDetail } from "@/admin/translations/service";
import { isLang, type Lang } from "@/libs/translations/interface";
import { api } from "../api";
import { useAdmin } from "../AdminProvider";
import { useLoader } from "../media/imageTools";
import { Alert, Button, errorText, Loading, PageHeader, TextField, when } from "../ui";
import { LeaveNotice, useLeaveGuard } from "../useLeaveGuard";
import { ArticleFields } from "./ArticleFields";
import { InterfaceFields } from "./InterfaceFields";
import { LANG_LABELS, StateBadge } from "./kit";

export function TranslationEditor() {
	const params = useSearchParams();
	const kind = params.get("loai") ?? "";
	const id = params.get("muc") ?? "";
	const lang = params.get("ngon-ngu");
	if (!isLang(lang) || !id || !["interface", "page", "post"].includes(kind)) {
		return (
			<>
				<PageHeader title="Soạn bản dịch" />
				<Alert kind="warning">Địa chỉ này thiếu mục cần dịch hoặc ngôn ngữ.</Alert>
				<p>
					<Link href="/quan-tri/ban-dich">Về danh sách bản dịch</Link>
				</p>
			</>
		);
	}
	return <Loader key={`${kind} ${id} ${lang}`} path={`translations/${kind}/${encodeURIComponent(id)}/${lang}`} lang={lang} />;
}

function Loader({ path, lang }: { path: string; lang: Lang }) {
	const item = useLoader(() => api<TranslationDetail>("GET", path), path);
	const back = <Link className="tq-back" href={`/quan-tri/ban-dich?ngon-ngu=${lang}`}>← Bản dịch</Link>;
	if (item.error) {
		return (
			<>
				<PageHeader title="Soạn bản dịch" back={back} />
				<Alert kind="error">{item.error}</Alert>
				<Button variant="secondary" onClick={item.reload}>
					Thử lại
				</Button>
			</>
		);
	}
	if (!item.data) return <Loading />;
	return <Editor path={path} lang={lang} first={item.data} back={back} />;
}

type Message = { kind: "success" | "error"; text: string } | null;

function Editor({ path, lang, first, back }: { path: string; lang: Lang; first: TranslationDetail; back: React.ReactNode }) {
	const { can } = useAdmin();
	const mayEdit = can("translations", "update");
	const mayApprove = can("translations", "publish");
	const [detail, setDetail] = useState(first);
	const [doc, setDoc] = useState<Doc>(first.doc);
	const [dirty, setDirty] = useState(false);
	/** Remounts the fields when the document is replaced as a whole (loaded drafts, reloaded). */
	const [round, setRound] = useState(0);
	const [busy, setBusy] = useState("");
	const [said, setSaid] = useState<Message>(null);
	const [reviewer, setReviewer] = useState("");
	const [confirmed, setConfirmed] = useState(false);
	const [withdrawing, setWithdrawing] = useState(false);
	const guard = useLeaveGuard(dirty);
	/** What is in the fields right now: a save that comes back late must not write over what was typed meanwhile. */
	const latest = useRef<Doc>(first.doc);
	const { source } = detail;

	const change = (next: Doc) => {
		latest.current = next;
		setDoc(next);
		setDirty(true);
		setSaid(null);
	};
	/** `sent`: the document the request left with. False when the fields have moved on since; they stay as they are, still unsaved. */
	const show = (next: TranslationDetail, sent?: Doc) => {
		setDetail(next);
		if (sent && latest.current !== sent) return false;
		latest.current = next.doc;
		setDoc(next.doc);
		setDirty(false);
		return true;
	};
	async function run(name: string, work: () => Promise<string>) {
		setBusy(name);
		setSaid(null);
		try {
			setSaid({ kind: "success", text: await work() });
		} catch (error) {
			setSaid({ kind: "error", text: errorText(error) });
		} finally {
			setBusy("");
		}
	}
	const save = () =>
		run("save", async () => {
			const kept = show(await api<TranslationDetail>("PUT", path, { version: detail.version, sourceHash: source.hash, doc }), doc);
			return kept ? "Đã lưu bản nháp. Người xem chưa thấy thay đổi này." : "Đã lưu bản nháp. Phần gõ thêm trong lúc lưu chưa được lưu, hãy bấm Lưu lần nữa.";
		});
	const load = () =>
		run("load", async () => {
			const next = await api<TranslationDetail & { added: number }>("POST", `translation-drafts/${lang}`, { version: detail.version });
			show(next);
			setRound((n) => n + 1);
			return `Đã nạp ${next.added} chữ bản nháp. Hãy đọc lại từng chữ, bỏ dấu “Chưa chắc” khi đã chốt, rồi mới duyệt.`;
		});
	const approve = () =>
		run("approve", async () => {
			show(await api<TranslationDetail>("POST", `${path}/approve`, { version: detail.version, sourceHash: source.hash, ...(detail.needsReviewer ? { externalReviewer: reviewer, confirmed } : {}) }), doc);
			return "Đã duyệt. Bản dịch hiện trên trang sau khoảng một đến hai phút.";
		});
	const withdraw = () =>
		run("withdraw", async () => {
			await api("POST", `${path}/withdraw`, { version: detail.version });
			show(await api<TranslationDetail>("GET", path), doc);
			setWithdrawing(false);
			return "Đã gỡ duyệt. Bản nháp vẫn còn ở đây.";
		});

	const live = detail.state === "approved" || detail.state === "approved-draft";
	const mayStart = !dirty && detail.version > 0 && detail.problems.length === 0 && detail.state !== "approved";
	return (
		<>
			<PageHeader title={`${source.label}: ${LANG_LABELS[lang].replace("T", "t")}`} back={back}>
				<StateBadge state={detail.state} />
			</PageHeader>
			<LeaveNotice guard={guard} />
			{detail.draftStale && detail.version > 0 ? <Alert kind="warning">Bản gốc tiếng Việt đã đổi sau lần lưu bản dịch gần nhất. Hãy đối chiếu lại rồi lưu.</Alert> : null}
			{detail.approvedStale ? <Alert kind="warning">Bản đã duyệt đang hiện trên trang được dịch từ bản gốc cũ.</Alert> : null}
			<p className="tq-muted">
				{detail.translatedBy ? `Người dịch gần nhất: ${detail.translatedBy.name}, ${when(detail.translatedAt)}. ` : "Chưa có bản dịch nào được lưu. "}
				{detail.approvedBy ? `Người duyệt: ${detail.approvedBy.name}, ${when(detail.approvedAt)}${detail.externalReviewer ? `, theo người đọc duyệt ${detail.externalReviewer}` : ""}.` : ""}
			</p>
			{source.kind === "interface" ? (
				<>
					{lang === "zh" ? <Alert>Bản nháp tiếng Trung dùng chữ giản thể, chờ nhà chùa chốt giản thể hay phồn thể.</Alert> : null}
					{lang === "bo" ? (
						<Alert>Tiếng Tạng không có bản nháp soạn sẵn. Nhà chùa mời người biết tiếng dịch, và một người khác đọc duyệt.</Alert>
					) : mayEdit ? (
						<div className="tq-actions" style={{ marginBottom: 16 }}>
							<Button variant="secondary" busy={busy === "load"} disabled={dirty || !!busy} onClick={load}>
								Nạp bản nháp có sẵn
							</Button>
							<span className="tq-muted">{dirty ? "Lưu bản nháp trước khi nạp." : "Chỉ điền vào các ô còn trống, ở trạng thái nháp."}</span>
						</div>
					) : null}
					<InterfaceFields key={round} source={source.content} doc={doc as InterfaceDoc} lang={lang} readOnly={!mayEdit || busy === "load"} onChange={change} />
				</>
			) : (
				<ArticleFields key={round} source={source.content} doc={doc as ArticleDoc} lang={lang} readOnly={!mayEdit} onChange={change} />
			)}
			<section className="tq-panel" aria-labelledby="bd-duyet">
				<h2 className="tq-h2" id="bd-duyet">
					Duyệt
				</h2>
				{!mayApprove ? <p className="tq-muted">Tài khoản của bạn được dịch nhưng không được duyệt. Hãy báo người có quyền duyệt khi bản nháp đã xong.</p> : null}
				{dirty ? (
					<p>Lưu bản nháp trước, rồi mới duyệt được.</p>
				) : detail.problems.length ? (
					<>
						<p>Chưa duyệt được:</p>
						<ul>
							{detail.problems.map((problem) => (
								<li key={problem}>{problem}</li>
							))}
						</ul>
					</>
				) : detail.state === "approved" ? (
					<p>Bản đang lưu đã được duyệt và đang hiện trên trang.</p>
				) : detail.version > 0 ? (
					<p>Bản nháp đã đủ. Duyệt xong thì người xem thấy ngay bản này.</p>
				) : null}
				{mayApprove && detail.needsReviewer && mayStart ? (
					<>
						<p>Bạn là người dịch bản này. Tiếng Tạng cần một người khác đọc duyệt: nhờ một tài khoản khác duyệt, hoặc ghi tên người đã đọc duyệt.</p>
						<TextField label="Người đã đọc duyệt" value={reviewer} maxLength={160} onChange={(event) => setReviewer(event.target.value)} />
						<label className="tq-bd-check">
							<input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
							Tôi xác nhận người này đã đọc và đồng ý toàn bộ bản dịch.
						</label>
					</>
				) : null}
				{mayApprove ? (
					<div className="tq-actions">
						<Button busy={busy === "approve"} disabled={!mayStart || !!busy || (detail.needsReviewer && (reviewer.trim().length < 2 || !confirmed))} onClick={approve}>
							Duyệt bản dịch
						</Button>
						{live && !withdrawing ? (
							<Button variant="danger" disabled={!!busy} onClick={() => setWithdrawing(true)}>
								Gỡ duyệt
							</Button>
						) : null}
					</div>
				) : null}
				{withdrawing ? (
					<div className="tq-alert tq-alert--warning" role="alert" style={{ marginTop: 12 }}>
						<p style={{ margin: "0 0 8px" }}>{source.kind === "interface" ? `Gỡ duyệt chữ giao diện sẽ đóng toàn bộ ${LANG_LABELS[lang].replace("T", "t")} trên trang.` : "Người xem sẽ lại thấy bản tiếng Việt của mục này."}</p>
						<div className="tq-actions">
							<Button variant="danger" busy={busy === "withdraw"} onClick={withdraw}>
								Gỡ duyệt
							</Button>
							<Button variant="secondary" onClick={() => setWithdrawing(false)}>
								Giữ nguyên
							</Button>
						</div>
					</div>
				) : null}
			</section>
			<div className="tq-bd-bar" role="region" aria-label="Lưu bản nháp">
				<span role={said?.kind === "error" ? "alert" : "status"} className={said?.kind === "error" ? "tq-field-error" : undefined}>
					{said?.text ?? (dirty ? "Có thay đổi chưa lưu." : "")}
				</span>
				{mayEdit ? (
					<Button busy={busy === "save"} disabled={!dirty || !!busy} onClick={save}>
						Lưu nháp
					</Button>
				) : null}
			</div>
		</>
	);
}
