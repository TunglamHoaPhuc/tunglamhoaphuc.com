// Kiểm mọi đường dẫn ảnh /anh-goc/... viết thẳng trong src/ bằng GET (chỉ đọc) và ghi lại danh sách đã kiểm vào tests/fixtures/anh-goc-da-kiem.json.
// Chạy sau khi thêm hoặc đổi một đường dẫn ảnh trong mã: node scripts/kiem-anh-tinh.mjs
// Đường dẫn không trả 200 thì KHÔNG được ghi vào danh sách, lệnh thoát mã 1 và in nơi dùng nó.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { staticPicturePaths } from "../tests/helpers/anh-tinh.mjs";

const SITE = "https://www.tunglamhoaphuc.com";
const FIXTURE = fileURLToPath(new URL("../tests/fixtures/anh-goc-da-kiem.json", import.meta.url));
const known = new Set(JSON.parse(readFileSync(FIXTURE, "utf8")));
const all = process.argv.includes("--all");
const refs = staticPicturePaths();
const verified = [];
const broken = [];
const queue = [...refs.keys()];

async function worker() {
	for (let path = queue.shift(); path !== undefined; path = queue.shift()) {
		if (!all && known.has(path)) { verified.push(path); continue; }
		const response = await fetch(SITE + encodeURI(decodeURI(path)), { redirect: "manual" }).catch(() => null);
		const ok = response?.status === 200 && /^image\//.test(response.headers.get("content-type") ?? "");
		await response?.body?.cancel();
		if (ok) verified.push(path);
		else broken.push(`${response?.status ?? "lỗi mạng"} ${path} (${refs.get(path).join(", ")})`);
	}
}
await Promise.all([worker(), worker(), worker(), worker()]);
writeFileSync(FIXTURE, `${JSON.stringify(verified.sort(), null, "\t")}\n`);
console.log(`${verified.length} ảnh tốt, ${broken.length} ảnh hỏng`);
for (const line of broken) console.log(line);
if (broken.length) process.exitCode = 1;
