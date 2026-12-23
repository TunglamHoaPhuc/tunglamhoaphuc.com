"use client";

// "Sau khóa tu": the news article, its category, the album, and what search engines and Facebook show.
import { useState } from "react";
import { api } from "../api";
import { useAdmin } from "../AdminProvider";
import { RichEditor } from "../content/RichEditor";
import type { Options } from "../content/types";
import { useLoader } from "../media/imageTools";
import { Button, Field, SelectField, TextArea, TextField } from "../ui";
import { EventGallery } from "./EventGallery";
import { at, useLanding, useSaid, type DocForm } from "./kit";
import { withTags } from "./logic";

const NEWS_SECTION = "dong-chay-hoang-phap";

export function StageAfter({ form, onUploading }: { form: DocForm; onUploading: (busy: boolean) => void }) {
	const { doc, set, update, error, readOnly } = form;
	const { can } = useAdmin();
	const mayList = can("posts", "view");
	const options = useLoader(() => (mayList ? api<Options>("GET", "posts/options") : Promise.resolve(null)), `kt-post-options-${mayList}`);
	const categories = (options.data?.categories ?? []).filter((item) => item.section === NEWS_SECTION);
	const [typed, setTyped] = useState("");
	const land = useLanding();
	const { say, line } = useSaid();
	function addTags() {
		if (!typed.trim()) return;
		const fresh = withTags(doc.tags, typed).slice(doc.tags.length);
		update((now) => ({ ...now, tags: withTags(now.tags, typed) }));
		setTyped("");
		say(fresh.length ? `Đã thêm thẻ ${fresh.join(", ")}.` : "Thẻ này đã có, hoặc đã đủ 20 thẻ.");
		// "Thêm" is off again once the box is empty.
		land([at("them-the"), '[aria-label="Các thẻ"] li:last-child button'], "if-lost");
	}
	function removeTag(tag: string) {
		update((now) => ({ ...now, tags: now.tags.filter((one) => one !== tag) }));
		say(`Đã bỏ thẻ ${tag}.`);
		land([at("them-the")]);
	}

	return (
		<fieldset className="tq-kt-fields" disabled={readOnly}>
			<legend className="tq-gal-sr">Sau khóa tu</legend>
			<div className="tq-kt-two">
				<TextField label="Tên bài tin" data-path="newsTitle" value={doc.newsTitle} onChange={(e) => set("newsTitle", e.target.value)} error={error("newsTitle")} maxLength={200} hint="Để trống thì dùng tên kỳ." />
				<SelectField
					label="Chuyên mục bài tin"
					data-path="newsCategoryId"
					value={doc.newsCategoryId ?? ""}
					onChange={(e) => set("newsCategoryId", e.target.value || null)}
					error={error("newsCategoryId") ?? (options.error ? `Không tải được danh sách chuyên mục. ${options.error}` : undefined)}
					hint={mayList ? "Thuộc trang Dòng Chảy Hoằng Pháp." : "Bạn chưa có quyền xem mục Bài viết nên chưa chọn được chuyên mục."}
				>
					<option value="">Chưa chọn</option>
					{categories.map((item) => (
						<option key={item.id} value={item.id}>
							{item.name}
						</option>
					))}
					{doc.newsCategoryId && !categories.some((item) => item.id === doc.newsCategoryId) ? <option value={doc.newsCategoryId}>Chuyên mục đã chọn trước đó</option> : null}
				</SelectField>
			</div>
			<div data-path="newsHtml">
				<Field label="Bài tin" error={error("newsHtml")} hint="Để trống mà có album thì bài tin dùng phần Thông báo làm lời dẫn.">
					{() => <RichEditor key={`news-${form.epoch}`} initial={doc.newsHtml} label="Bài tin" readOnly={readOnly} onChange={(value) => set("newsHtml", value.html)} />}
				</Field>
			</div>
			<EventGallery form={form} onUploading={onUploading} />

			<fieldset className="tq-kt-group" data-path="tags" tabIndex={-1}>
				<legend className="tq-label">Thẻ</legend>
				{doc.tags.length ? (
					<ul className="tq-kt-tags" aria-label="Các thẻ">
						{doc.tags.map((tag) => (
							<li key={tag}>
								<span>{tag}</span>
								<button type="button" aria-label={`Bỏ thẻ ${tag}`} onClick={() => removeTag(tag)}>
									×
								</button>
							</li>
						))}
					</ul>
				) : null}
				<div className="tq-kt-line">
					<TextField
						label="Thêm thẻ"
						data-focus="them-the"
						value={typed}
						maxLength={300}
						disabled={doc.tags.length >= 20}
						placeholder="Vu Lan, Báo hiếu"
						hint="Cách nhau bằng dấu phẩy. Thẻ hiện trên trang của kỳ và thành hashtag trong lời chia sẻ Facebook."
						onChange={(e) => setTyped(e.target.value)}
						onBlur={addTags}
						onKeyDown={(e) => {
							if (e.key !== "Enter") return;
							e.preventDefault();
							addTags();
						}}
						error={error("tags")}
					/>
					<Button variant="secondary" onClick={addTags} disabled={!typed.trim()}>
						Thêm
					</Button>
				</div>
				{line}
			</fieldset>

			<details className="tq-kt-preview">
				<summary>Hiển thị trên Google (không bắt buộc)</summary>
				<div className="tq-kt-fields">
					<TextField label="Tiêu đề tìm kiếm" data-path="seoTitle" value={doc.seoTitle} onChange={(e) => set("seoTitle", e.target.value)} error={error("seoTitle")} maxLength={200} hint="Để trống thì dùng tên kỳ." />
					<TextArea label="Mô tả tìm kiếm" data-path="seoDescription" rows={3} value={doc.seoDescription} onChange={(e) => set("seoDescription", e.target.value)} error={error("seoDescription")} maxLength={400} hint="Để trống thì dùng phần Thông báo." />
				</div>
			</details>
		</fieldset>
	);
}
