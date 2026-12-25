// Dùng chung cho tests/unit/v3-anh-tinh-da-kiem.test.ts và scripts/kiem-anh-tinh.mjs: đường dẫn ảnh /anh-goc/... viết thẳng trong src/.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

/** Ảnh nằm trong dấu nháy hoặc url(...), kết thúc bằng đuôi ảnh, không ghép biến. Lời chú thích không có dấu nháy nên không bị tính. */
const PICTURE = /(["'`(])(\/anh-goc\/[^"'`\n$]*?\.(?:jpe?g|jfif|png|gif|webp|avif|svg))(?=["'`)])/gi;

/** @returns {Map<string, string[]>} đường dẫn ảnh, kèm các nơi dùng dạng tệp:dòng */
export function staticPicturePaths(dir = "src", refs = new Map()) {
	for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
		const path = `${dir}/${entry.name}`;
		if (entry.isDirectory()) {
			// Bản sao lớp nội dung của admin: chỉ có đường dẫn ví dụ trong chú thích.
			if (path !== "src/lib/tlhp-content") staticPicturePaths(path, refs);
			continue;
		}
		if (!/\.(tsx?|json|css|scss)$/.test(entry.name)) continue;
		const text = readFileSync(join(ROOT, path), "utf8");
		for (const match of text.matchAll(PICTURE)) {
			const line = text.slice(0, match.index).split("\n").length;
			refs.set(match[2], [...(refs.get(match[2]) ?? []), `${path}:${line}`]);
		}
	}
	return refs;
}
