import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const source = readFileSync("src/components/tong-chi-tu-hoc/chi-tiet/PhotoGallery.tsx", "utf8");
const desktop = (name: string) => Number(new RegExp(`${name}: '\\(max-width: 639px\\) \\d+vw, (\\d+)px'`).exec(source)?.[1]);

// Ảnh phủ ô (object-cover): ảnh ngang 3:2 trong ô cao phải rộng ít nhất bằng chiều cao ô x 1,5, nếu không trình duyệt kéo giãn và ảnh mờ.
// Cỡ ô đo trên máy tính 1440 px (22/12/2026): ô cao 500x518 và 239x518, ô ngang 500x258, ô vừa 239x248.
test("sizes của ô lưới đủ rộng cho ảnh ngang 3:2 phủ kín ô", () => {
	assert.ok(desktop("tall") >= Math.max(500, 518 * 1.5), `tall ${desktop("tall")}`);
	assert.ok(desktop("wide") >= Math.max(500, 258 * 1.5), `wide ${desktop("wide")}`);
	assert.ok(desktop("small") >= Math.max(239, 248 * 1.5), `small ${desktop("small")}`);
});
