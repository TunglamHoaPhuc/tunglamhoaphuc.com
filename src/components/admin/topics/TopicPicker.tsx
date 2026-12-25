"use client";

// The tag box of the post and statue forms: the chosen topics as buttons that take them off, and a search box over the whole list (without
// accents, by name and related words) whose results tick and untick. The choice belongs to the form around it and is saved with it.
import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { api } from "../api";
import { useLoader } from "../media/imageTools";
import { Button } from "../ui";
import { byGroup, searchTopics, toggled, type TopicOption } from "./logic";

const MAX = 20;

export function TopicPicker({ value, onChange, path = "topics/options", disabled, error }: { value: string[]; onChange: (ids: string[]) => void; path?: "topics/options" | "topics/statue-options"; disabled?: boolean; error?: string }) {
	const uid = useId();
	const loaded = useLoader(() => api<{ topics: TopicOption[] }>("GET", path), path);
	const [typed, setTyped] = useState("");
	const [open, setOpen] = useState(false);
	const [active, setActive] = useState(-1);
	const box = useRef<HTMLDivElement>(null);
	const input = useRef<HTMLInputElement>(null);
	const all = useMemo(() => loaded.data?.topics ?? [], [loaded.data]);
	const groups = useMemo(() => byGroup(searchTopics(all, typed)), [all, typed]);
	const flat = groups.flatMap((group) => group.topics);
	const chosen = all.filter((topic) => value.includes(topic.id));
	const full = value.length >= MAX;
	const optionId = (index: number) => `${uid}-o${index}`;

	function pick(topic: TopicOption) {
		if (!value.includes(topic.id) && full) return;
		onChange(toggled(value, topic.id));
	}
	function move(to: number) {
		if (!flat.length) return;
		const next = (to + flat.length) % flat.length;
		setOpen(true);
		setActive(next);
		document.getElementById(optionId(next))?.scrollIntoView({ block: "nearest" });
	}
	function onKey(event: KeyboardEvent) {
		if (event.key === "ArrowDown") {
			event.preventDefault();
			move(active + 1);
		} else if (event.key === "ArrowUp") {
			event.preventDefault();
			move(active < 0 ? -1 : active - 1);
		} else if (event.key === "Enter") {
			event.preventDefault(); // never sends the form around it
			if (open && flat[active]) pick(flat[active]);
		} else if (event.key === "Escape" && open) {
			event.preventDefault();
			setOpen(false);
			setActive(-1);
		}
	}

	return (
		<div
			className="tq-field tq-cd-pick"
			ref={box}
			onBlur={(event) => {
				if (!box.current?.contains(event.relatedTarget as Node | null)) {
					setOpen(false);
					setActive(-1);
				}
			}}
		>
			{chosen.length ? (
				<ul className="tq-cd-chips" aria-label="Chủ đề đã chọn">
					{chosen.map((topic) => (
						<li key={topic.id}>
							{disabled ? (
								<span className="tq-cd-chip">{topic.title}</span>
							) : (
								<button
									type="button"
									className="tq-cd-chip"
									aria-label={`Gỡ chủ đề ${topic.title}`}
									onClick={() => {
										pick(topic);
										input.current?.focus({ preventScroll: true });
									}}
								>
									{topic.title}
									<span aria-hidden="true">×</span>
								</button>
							)}
						</li>
					))}
				</ul>
			) : (
				<p className="tq-hint">{value.length && !loaded.data ? "Đang tải tên các chủ đề đã chọn…" : "Chưa chọn chủ đề nào."}</p>
			)}
			{disabled ? null : (
				<>
					<label className="tq-label" htmlFor={`${uid}-q`}>
						Tìm chủ đề
					</label>
					<input
						ref={input}
						id={`${uid}-q`}
						className="tq-input"
						type="text"
						autoComplete="off"
						role="combobox"
						aria-expanded={open}
						aria-controls={`${uid}-list`}
						aria-autocomplete="list"
						aria-activedescendant={open && flat[active] ? optionId(active) : undefined}
						aria-describedby={`${uid}-hint`}
						aria-invalid={error ? true : undefined}
						value={typed}
						placeholder="Gõ tên hoặc từ khóa…"
						onChange={(event) => {
							setTyped(event.target.value);
							setOpen(true);
							setActive(-1);
						}}
						onFocus={() => setOpen(true)}
						onClick={() => setOpen(true)}
						onKeyDown={onKey}
					/>
					<p id={`${uid}-hint`} className={error ? "tq-field-error" : "tq-hint"}>
						{error ?? (full ? `Đã đủ ${MAX} chủ đề; gỡ bớt để chọn chủ đề khác.` : "Tìm được không cần dấu. Bấm một chủ đề để chọn hoặc bỏ chọn, rồi lưu bài như thường.")}
					</p>
					<div id={`${uid}-list`} role="listbox" aria-label="Danh mục chủ đề" aria-multiselectable="true" className="tq-cd-list" hidden={!open || flat.length === 0} tabIndex={-1}>
						{groups.map((group, at) => {
							const start = groups.slice(0, at).reduce((sum, item) => sum + item.topics.length, 0);
							return (
								<div key={group.name} role="group" aria-labelledby={`${uid}-g${at}`}>
									<p id={`${uid}-g${at}`} role="presentation" className="tq-cd-group">
										{group.name}
									</p>
									{group.topics.map((topic, index) => {
										const picked = value.includes(topic.id);
										const place = start + index;
										return (
											<div
												key={topic.id}
												id={optionId(place)}
												role="option"
												aria-selected={picked}
												aria-disabled={!picked && full ? true : undefined}
												data-active={place === active || undefined}
												className="tq-cd-option"
												onMouseDown={(event) => event.preventDefault()} // the focus stays in the search box
												onClick={() => pick(topic)}
											>
												<span aria-hidden="true" className="tq-cd-tick">
													{picked ? "✓" : ""}
												</span>
												<span>
													{topic.title}
													{topic.status === "draft" ? <span className="tq-muted"> (bản nháp)</span> : null}
												</span>
											</div>
										);
									})}
								</div>
							);
						})}
					</div>
					{open && loaded.data && flat.length === 0 ? (
						<p className="tq-hint" role="status">
							{all.length ? "Không có chủ đề nào khớp." : "Danh mục chủ đề còn trống. Thêm chủ đề ở mục Chủ đề của menu."}
						</p>
					) : null}
					{loaded.error ? (
						<p className="tq-field-error" role="alert">
							{loaded.error}{" "}
							<Button variant="link" onClick={loaded.reload}>
								Tải lại danh mục
							</Button>
						</p>
					) : null}
				</>
			)}
		</div>
	);
}
