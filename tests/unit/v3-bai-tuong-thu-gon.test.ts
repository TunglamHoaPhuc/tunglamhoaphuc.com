// Bài của một bảo tượng khi chưa bấm "XEM THÊM": thân bài gồm nhiều thẻ <p>. Chrome mới tính `line-clamp` khác trước, nên trong khung
// `line-clamp-*` mỗi đoạn chỉ còn cao một dòng và chữ các đoạn đè lên nhau. Khung thu gọn vì vậy cắt bằng chiều cao, không bằng `line-clamp`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const layout = readFileSync("src/features/statues/components/StatueDetailCoreLayout.tsx", "utf8");

test("khung bài bảo tượng thu gọn bằng chiều cao, không dùng line-clamp quanh nhiều đoạn văn", () => {
	const collapsed = layout.match(/expandedSummary \? "" : "([^"]+)"/)?.[1] ?? "";
	assert.doesNotMatch(collapsed, /line-clamp/);
	assert.match(collapsed, /(^| )max-h-\[/);
	assert.match(collapsed, /(^| )overflow-hidden( |$)/);
});
