// Bản chép lớp đọc nội dung của V3 (src/lib/tlhp-content/{d1,repository,types}.ts) phải giống CHỮ bản gốc ở admin (src/libs/content/...),
// chỉ khác các dòng import trỏ tới triTueSettings. Cần TLHP_WWW_SRC (thư mục `src` của admin): thiếu thì ghi cảnh báo rõ và bỏ qua;
// riêng khi đặt `CI`, thiếu biến là LỖI (không được xanh vì lặng lẽ không so).
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const WWW = process.env.TLHP_WWW_SRC;
const HAVE = !!WWW && existsSync(path.join(WWW, "libs/content/sources/d1.ts"));
const WHY = "TLHP_WWW_SRC chưa đặt (thư mục src của admin): KHÔNG so được bản chép lớp đọc với admin";
if (!HAVE) console.warn(`CẢNH BÁO: ${WHY}`);

const COPIES = [
	["libs/content/types.ts", "src/lib/tlhp-content/types.ts"],
	["libs/content/repository.ts", "src/lib/tlhp-content/repository.ts"],
	["libs/content/sources/d1.ts", "src/lib/tlhp-content/sources/d1.ts"],
] as const;

/** Xuống dòng LF, và các import trỏ tới triTueSettings (đường dẫn khác nhau giữa hai repo) về một dạng. */
const normal = (text: string) => text.replace(/\r\n/g, "\n").replace(/(from\s+")(?:\.\.\/)+(?:tlhp-site\/)?triTueSettings(")/g, "$1<triTueSettings>$2");

test("biến TLHP_WWW_SRC có mặt khi chạy trong CI (không so thì không được xanh)", () => {
	if (process.env.CI) assert.ok(HAVE, WHY);
});

for (const [theirs, mine] of COPIES) {
	test(`${mine} giống chữ ${theirs} của admin (trừ import triTueSettings)`, { skip: HAVE ? false : WHY }, () => {
		const a = normal(readFileSync(path.join(WWW as string, theirs), "utf8"));
		const b = normal(readFileSync(path.resolve(mine), "utf8"));
		if (a !== b) {
			const x = a.split("\n");
			const y = b.split("\n");
			const at = x.findIndex((line, i) => line !== y[i]);
			assert.fail(`${mine} lệch ${theirs} từ dòng ${at + 1}:\n  admin: ${x[at]}\n  V3:    ${y[at]}`);
		}
	});
}

test("bộ chuẩn hóa chỉ bỏ khác biệt import triTueSettings, không nuốt khác biệt khác", () => {
	const admin = 'import { isTriTueBlock } from "../../triTueSettings";\nconst a = 1;';
	const v3 = 'import { isTriTueBlock } from "../../tlhp-site/triTueSettings";\r\nconst a = 1;';
	assert.equal(normal(admin), normal(v3));
	assert.notEqual(normal(admin), normal(v3.replace("a = 1", "a = 2")));
});
