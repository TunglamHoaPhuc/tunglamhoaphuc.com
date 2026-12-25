// Ảnh viết thẳng trong mã phải có thật. Trước 26/12/2026, ảnh mốc 2024 của "Kho ảnh tư liệu" và ảnh thư viện trỏ tới một tên tệp không có trong
// R2 lẫn B2 (404) mà không test nào báo. Test không gọi mạng: danh sách đã kiểm bằng GET do scripts/kiem-anh-tinh.mjs ghi.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { staticPicturePaths } from "../helpers/anh-tinh.mjs";

const read = (path: string) => readFileSync(fileURLToPath(new URL(`../../${path}`, import.meta.url)), "utf8");
const GALLERY = "src/features/home/components/GalaxyTimelineGallery.tsx";

/** Tệp dữ liệu cũ còn nhắc ảnh không tìm thấy ở đâu cả (R2, B2, WordPress đều 404). Không trang nào bày các ảnh này: nội dung thật đến từ D1.
 * Không thêm mục mới vào đây; hãy đưa ảnh vào kho hoặc gỡ tham chiếu. */
const MISSING_IN_UNUSED_DATA = new Set([
	"src/data/gioi-thieu-data.ts", "src/data/gioi-thieu-database.json", "src/data/tong-chi-data.json", "src/data/tong-chi-tu-hoc-data.ts",
]);
const MISSING_COUNT = 11;

test("mọi ảnh /anh-goc/ viết thẳng trong src/ nằm trong danh sách đã kiểm là có thật", () => {
	const verified = new Set<string>(JSON.parse(read("tests/fixtures/anh-goc-da-kiem.json")));
	const refs = staticPicturePaths();
	assert.ok(refs.size > 300, `chỉ quét được ${refs.size} ảnh, bộ quét có thể đã hỏng`);
	const missing = [...refs].filter(([path]) => !verified.has(path));
	const inUnusedData = missing.filter(([, places]) => places.every((place) => MISSING_IN_UNUSED_DATA.has(place.split(":")[0])));
	assert.ok(inUnusedData.length <= MISSING_COUNT, `dữ liệu cũ có thêm ảnh hỏng: ${inUnusedData.map(([path]) => path).join(", ")}`);
	const unknown = missing.filter((item) => !inUnusedData.includes(item)).map(([path, places]) => `${path} (${places.join(", ")})`);
	assert.deepEqual(unknown, [], "Ảnh chưa kiểm hoặc không có thật: chạy node scripts/kiem-anh-tinh.mjs, ảnh nào báo hỏng thì sửa đường dẫn");
});

test("Kho ảnh tư liệu: không nhóm nào lặp lại một ảnh", () => {
	const groups = [...read(GALLERY).matchAll(/imgs: \[([\s\S]*?)\]/g)].map((group) => [...group[1].matchAll(/"([^"]+)"/g)].map((image) => image[1]));
	assert.equal(groups.length, 10);
	for (const images of groups) assert.equal(new Set(images).size, images.length, `ảnh trùng trong nhóm: ${images.join(", ")}`);
});

test("Kho ảnh tư liệu: ảnh tải lỗi được gỡ khỏi trang, không để lại biểu tượng ảnh vỡ", () => {
	const tags = [...read(GALLERY).matchAll(/<img\b[\s\S]*?\/>/g)].map((tag) => tag[0]);
	assert.equal(tags.length, 3);
	for (const tag of tags) assert.match(tag, /onError=\{\(\) => markFailed\(/);
});

test("thẻ sách tham khảo không có ảnh bìa thì không xin một tệp không tồn tại", () => {
	assert.doesNotMatch(read("src/components/tong-chi-tu-hoc/chi-tiet/TaiNguyenLienQuanCompact.tsx"), /sach-mau\.jpg/);
});
