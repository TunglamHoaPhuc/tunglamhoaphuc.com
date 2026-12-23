/** Tag của kỳ để hiện và để ghi vào dữ liệu có cấu trúc: bỏ mục trống, gộp mục chỉ khác chữ hoa thường, khoảng trắng hay cách gõ dấu; giữ cách viết đầu tiên. */
export function tagsOf(tags: readonly string[]): string[] {
	const kept = new Map<string, string>();
	for (const raw of tags) {
		const tag = raw.normalize("NFC").replace(/\s+/g, " ").trim();
		const key = tag.toLocaleLowerCase("vi");
		if (tag && !kept.has(key)) kept.set(key, tag);
	}
	return [...kept.values()];
}
