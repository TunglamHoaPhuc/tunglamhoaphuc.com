"use client";

// "Duyệt và xuất bản": the preview link for Sư phụ, the one press that publishes, what came out of it place by place, the words for Facebook,
// and taking the holding off the site. Saving first when something is unsaved is the screen's work (InstanceEditor), not this block's.
import Link from "next/link";
import { useState, type ReactNode } from "react";
import type { InstanceDetail, PreviewLink, Target } from "@/admin/eventSeries/types";
import { shareText, type EventDoc } from "@/libs/eventSeries/document";
import { Alert, Badge, Button, when } from "../ui";
import { Ask, at, CopyField, OutLink, useLanding } from "./kit";
import { ACTION_LABELS, facebookShareUrl, publishLacks, publishPlan, publishWarnings, targetNote } from "./logic";

export type PanelBusy = "" | "save" | "preview" | "publish" | "unpublish" | "delete";

type Props = {
	detail: InstanceDetail;
	/** The document as last saved: the words to share are made from it. */
	saved: EventDoc;
	doc: EventDoc;
	dirty: boolean;
	busy: PanelBusy;
	/** What the last publish or removal did; null until one was made on this screen. */
	result: Target[] | null;
	preview: PreviewLink | null;
	message: { kind: "success" | "error" | "warning"; text: string } | null;
	/** The line that says the preview link was made; it is on the page from the start. */
	linkStatus: ReactNode;
	/** The way to a field of the form. */
	onGo: (path: string) => void;
	onPreview: (renew: boolean) => void;
	onPublish: () => void;
	onUnpublish: () => void;
};

export function PublishPanel({ detail, saved, doc, dirty, busy, result, preview, message, linkStatus, onGo, onPreview, onPublish, onUnpublish }: Props) {
	const live = detail.status === "published";
	const { rights } = detail;
	const [asking, setAsking] = useState<"" | "publish" | "unpublish" | "renew">("");
	const land = useLanding();
	const keep = (name: string) => {
		setAsking("");
		land([at(name)]);
	};
	const lacks = publishLacks(doc);
	// Filled in meanwhile: nothing left to ask.
	if (asking === "publish" && !lacks.length) setAsking("");
	const targets = result ?? detail.targets;
	/** What taking the holding off the site will hide: not what is only attached, nor what is hidden already. */
	const own = detail.targets.filter((item) => item.action !== "linked" && item.action !== "hidden" && item.action !== "kept_hidden");
	const warnings = publishWarnings(detail.targets);
	const waiting = busy !== "";

	return (
		<section className="tq-panel tq-kt-publish" aria-labelledby="kt-duyet" data-path="duyet" tabIndex={-1}>
			<h2 className="tq-h2" id="kt-duyet">
				Duyệt và xuất bản
			</h2>
			{message ? (
				<div className="tq-kt-result" data-focus="ket-qua" tabIndex={-1}>
					<Alert kind={message.kind}>{message.text}</Alert>
				</div>
			) : null}

			<div className="tq-kt-step">
				<h3>1. Gửi Sư phụ xem thử</h3>
				<p className="tq-hint">Link mở được trên điện thoại, không cần đăng nhập, dùng trong 7 ngày. Mở lại link luôn thấy bản nháp lưu gần nhất.</p>
				<p className="tq-hint">Lượt 1: Sư phụ sửa chữ trên Google Docs. Lượt 2: Sư phụ xem trang thật bằng link này trước khi xuất bản.</p>
				{preview ? (
					<>
						<CopyField label="Link xem thử" value={preview.url} button="Chép link" name="chep-link" hint={`Dùng được đến ${when(preview.expiresAt)}.`} />
						<div className="tq-actions">
							<OutLink className="tq-btn tq-btn--secondary" to={preview.url}>
								Mở xem thử
							</OutLink>
							{rights.update && asking !== "renew" ? (
								<Button variant="secondary" data-focus="thu-hoi" disabled={waiting} onClick={() => setAsking("renew")}>
									Thu hồi link
								</Button>
							) : null}
						</div>
						{asking === "renew" ? (
							<div className="tq-kt-gap">
								<Ask
									yes="Thu hồi link cũ"
									no="Giữ link"
									onYes={() => {
										setAsking("");
										onPreview(true);
									}}
									onNo={() => keep("thu-hoi")}
								>
									<p className="tq-kt-ask">Mọi link xem thử đã gửi của kỳ này sẽ không mở được nữa. Ô ở trên sẽ có một link mới để gửi lại khi cần.</p>
								</Ask>
							</div>
						) : null}
					</>
				) : rights.update ? (
					<Button variant="secondary" busy={busy === "preview"} disabled={waiting} onClick={() => onPreview(false)}>
						{dirty ? "Lưu nháp và tạo link xem thử" : "Tạo link xem thử"}
					</Button>
				) : (
					<p className="tq-hint">Bạn chưa có quyền tạo link xem thử.</p>
				)}
				{linkStatus}
			</div>

			<div className="tq-kt-step">
				<h3>2. {live ? "Xuất bản lại" : "Xuất bản"}</h3>
				<ul className="tq-kt-plan">
					{publishPlan(doc).map((line) => (
						<li key={line.label} data-made={line.made}>
							<strong>{line.label}</strong>
							<span>
								{line.text}
								{line.missing ? <span className="tq-kt-lack"> {line.missing}</span> : null}
							</span>
						</li>
					))}
				</ul>
				{live ? <p className="tq-hint">Xuất bản lại thì cập nhật các bài đã có, không sinh thêm bài trùng.</p> : null}
				{warnings.length ? (
					<div className="tq-alert tq-alert--warning" data-testid="kt-warnings">
						<p className="tq-kt-ask">Xem lại trước khi xuất bản:</p>
						<ul className="tq-kt-offer">
							{warnings.map((item) => (
								<li key={item.adminPath}>
									{item.label}: <Link href={item.adminPath}>{item.title}</Link> {item.text}
								</li>
							))}
						</ul>
					</div>
				) : null}
				{!rights.publish ? (
					<p className="tq-hint">Bạn chưa có quyền xuất bản. Hãy lưu nháp rồi nhờ biên tập viên bấm Xuất bản.</p>
				) : asking === "publish" ? (
					<Ask
						yes="Vẫn xuất bản"
						no="Nhập tiếp"
						onYes={() => {
							setAsking("");
							onPublish();
						}}
						onNo={() => {
							setAsking("");
							onGo(lacks[0].path);
						}}
					>
						<p className="tq-kt-ask">
							Kỳ này còn thiếu: {lacks.map((item) => item.name).join(", ")}. {live ? "Trang đang hiện" : "Khi lên trang"} sẽ không có những phần đó. Bạn vẫn xuất bản được rồi bổ sung sau.
						</p>
					</Ask>
				) : (
					<Button data-focus="xuat-ban" busy={busy === "publish"} disabled={waiting} onClick={() => (lacks.length ? setAsking("publish") : onPublish())}>
						{live ? "Xuất bản lại" : dirty ? "Lưu nháp và xuất bản" : "Xuất bản"}
					</Button>
				)}
			</div>

			{targets.length ? (
				<div className="tq-kt-step" data-testid="kt-targets">
					<h3>{result ? "Kết quả từng nơi" : "Các mục đang nối với kỳ này"}</h3>
					<ul className="tq-kt-list">
						{targets.map((item, i) => (
							<li key={`${item.adminPath}-${i}`} className="tq-kt-row">
								<span className="tq-kt-row-text">
									<strong>{item.label}</strong> {result || item.action !== "unchanged" ? <Badge tone={item.action === "hidden" || item.action === "kept_hidden" ? "warn" : item.action === "created" || item.action === "updated" ? "ok" : "neutral"}>{ACTION_LABELS[item.action]}</Badge> : null}
									<span className="tq-kt-row-title">{item.title}</span>
									{targetNote(item, !!result && item.action !== "hidden") ? <span className="tq-kt-row-title tq-muted">{targetNote(item, !!result && item.action !== "hidden")}</span> : null}
								</span>
								<span className="tq-actions">
									<Link className="tq-btn tq-btn--link" href={item.adminPath} aria-label={`Mở trong quản trị: ${item.title}`}>
										Mở trong quản trị
									</Link>
									{item.publicPath ? (
										<OutLink className="tq-btn tq-btn--link" to={item.publicPath} label={`Xem trên trang: ${item.title}`}>
											Xem trên trang
										</OutLink>
									) : null}
								</span>
							</li>
						))}
					</ul>
					{live ? <p className="tq-hint">Ẩn một bài ở màn Bài viết không gỡ nội dung đó khỏi trang của kỳ. Muốn gỡ hết, hãy dùng “Gỡ khỏi trang” ở dưới.</p> : null}
				</div>
			) : null}

			{live ? (
				<div className="tq-kt-step">
					<h3>3. Chia sẻ</h3>
					<p>
						Trang của kỳ:{" "}
						<OutLink to={detail.publicUrl} className="tq-kt-url">
							{detail.publicUrl}
						</OutLink>
					</p>
					<CopyField label="Lời chia sẻ" value={shareText(saved, detail.publicUrl)} button="Chép lời chia sẻ" rows={7} hint="Facebook không cho điền sẵn chữ. Hãy chép lời này, bấm Chia sẻ Facebook rồi dán vào bài đăng." />
					<OutLink className="tq-btn tq-btn--secondary" to={facebookShareUrl(detail.publicUrl)}>
						Chia sẻ Facebook
					</OutLink>
				</div>
			) : null}

			{live && rights.publish ? (
				<div className="tq-kt-step">
					<h3>Gỡ khỏi trang</h3>
					{asking === "unpublish" ? (
						<Ask
							yes="Gỡ khỏi trang ngay"
							no="Để nguyên trên trang"
							disabled={waiting}
							onYes={() => {
								setAsking("");
								onUnpublish();
							}}
							onNo={() => keep("go-trang")}
						>
							<p className="tq-kt-ask">Trang của kỳ sẽ không mở được nữa{own.length ? ", và các mục sau chuyển sang Tạm ẩn:" : "."}</p>
							{own.length ? (
								<ul className="tq-kt-offer">
									{own.map((item) => (
										<li key={item.adminPath}>
											{item.label}: {item.title}
										</li>
									))}
								</ul>
							) : null}
							{detail.targets.some((item) => item.action === "kept_hidden") ? <p className="tq-kt-ask">Mục đang ẩn hoặc hẹn giờ ở màn khác được giữ nguyên. Bài hẹn giờ vẫn tự lên trang đúng giờ; muốn dừng, hãy bỏ hẹn giờ ở màn Bài viết.</p> : null}
							<p className="tq-kt-ask">Link xem thử đã gửi cũng không mở được nữa. Không có gì bị xóa. Bấm Xuất bản để đưa lên lại.</p>
						</Ask>
					) : (
						<Button variant="secondary" data-focus="go-trang" busy={busy === "unpublish"} disabled={waiting} onClick={() => setAsking("unpublish")}>
							Gỡ khỏi trang
						</Button>
					)}
				</div>
			) : null}
		</section>
	);
}
