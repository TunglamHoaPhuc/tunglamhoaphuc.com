// V3 chỉ ĐỌC D1: mọi câu SQL trong mã nguồn là SELECT. Quét toàn bộ src: không có chuỗi SQL ghi (INSERT, UPDATE, DELETE, REPLACE,
// DROP, ALTER, CREATE, PRAGMA ghi), và những chỗ V3 cầm trình đọc D1 chỉ gọi `.all()` (không `.run()`, `.batch()`, `.exec()`, `.first()`).
// Bổ sung cho v3-readonly.test.ts (không route nào ghi) bằng lớp kiểu: D1Like chỉ có prepare().bind().all().
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const walk = (dir: string): string[] =>
	readdirSync(dir).flatMap((name) => {
		const full = path.join(dir, name);
		return statSync(full).isDirectory() ? walk(full) : [full];
	});
const sources = () => walk("src").filter((f) => /\.(ts|tsx|js|mjs)$/.test(f));
const norm = (file: string) => file.split(path.sep).join("/");

const WRITE_SQL = /\b(?:insert\s+(?:or\s+\w+\s+)?into\s+[\w"`]|update\s+[\w"`]+\s+set\b|delete\s+from\s+[\w"`]|replace\s+into\s+[\w"`]|drop\s+(?:table|index|view|trigger)\b|alter\s+table\b|create\s+(?:table|index|view|trigger)\b|pragma\s+\w+\s*=)/i;
/** Calls that write through a D1 handle (the read helper only has `.all()`). */
const WRITE_CALL = /\.(?:run|batch|exec|first|raw|dump)\s*\(/;
/** Tệp được ghi D1 cùng với phần đăng ký: bộ đếm lượt hỏi của trợ lý (RV-03.5), chỉ bảng `assistant_usage`. */
const COUNTER = "src/lib/tro-ly/store.ts";

test("bộ dò của kiểm thử nhận ra từng kiểu câu SQL ghi và không báo nhầm câu đọc", () => {
	for (const sql of ["INSERT INTO redirect (a) VALUES (1)", "insert or replace into x values (1)", "UPDATE post SET hits = hits + 1", "delete from post where id = 1", "REPLACE INTO t VALUES (1)", "drop table post", "ALTER TABLE post ADD c", "create index i on post(a)", "pragma user_version = 3"]) assert.match(sql, WRITE_SQL, sql);
	for (const sql of ["select p.id from post p left join media m on m.id = p.thumbnail_media_id", "SELECT from_path FROM redirect WHERE active = 1", "select key, value from setting", "Giá trị được cập nhật và xóa khỏi danh sách"]) assert.doesNotMatch(sql, WRITE_SQL, sql);
});

test("không chuỗi SQL ghi nào trong mã nguồn V3", () => {
	const found = sources().flatMap((file) => (WRITE_SQL.test(readFileSync(file, "utf8")) ? [norm(file)] : []));
	// Hai ngoại lệ chủ dự án duyệt ngày 25/12/2026: biểu mẫu đăng ký khóa tu (CK-01.1) và bộ đếm lượt hỏi (RV-03.5). Các ca dưới giữ mỗi tệp chỉ ghi bảng của mình.
	assert.deepEqual(found, ["src/lib/dang-ky/store.ts", COUNTER]);
});

/** Mọi động từ ghi cùng tên bảng đứng sau nó, viết kiểu nào cũng nhận: OR REPLACE, dấu bao tên, `into` xuống dòng, bảng ghép từ biến. */
const WRITES = /\b(insert\s+(?:or\s+\w+\s+)?into|replace\s+into|update(?:\s+or\s+\w+)?(?=\s+\S+\s+set\b)|delete\s+from|drop\s+\w+|alter\s+table|create\s+\w+|pragma)\s+(\S+)/gi;
const writesOf = (code: string) => [...new Set([...code.matchAll(WRITES)].map(([, verb, table]) => `${verb.toLowerCase().replace(/\s+/g, " ")} ${table.replace(/["'`;]/g, "")}`))].sort();

test("store.ts của phần đăng ký chỉ ghi ba bảng đăng ký, không sửa hay xóa đăng ký nào, và chỉ route của nó ghi đăng ký (trang biểu mẫu chỉ tạo muối của ngày)", () => {
	assert.deepEqual(writesOf(readFileSync("src/lib/dang-ky/store.ts", "utf8")), ["delete from registration_salt", "delete from registration_throttle", "insert into registration", "insert into registration_salt", "insert into registration_throttle"]);
	// Bộ dò tự nó phải nhận ra những cách viết khác.
	assert.deepEqual(writesOf("INSERT OR REPLACE INTO `post` (a) … UPDATE setting SET value = ? … delete\n from ${table} … DROP TABLE x … DO UPDATE SET count = 1"), ["delete from ${table}", "drop table x", "insert or replace into post", "update setting"]);
	const callers = sources().filter((file) => /\b(?:saveRegistration|submitRegistration|countUp)\b/.test(readFileSync(file, "utf8"))).map(norm).sort();
	assert.deepEqual(callers, ["src/app/api/dang-ky/route.ts", "src/lib/dang-ky/store.ts", "src/lib/dang-ky/submit.ts"]);
	const salted = sources().filter((file) => /\bsaltOfToday\b/.test(readFileSync(file, "utf8"))).map(norm).sort();
	assert.deepEqual(salted, ["src/app/(public)/dang-ky/page.tsx", "src/lib/dang-ky/store.ts", "src/lib/dang-ky/submit.ts"]);
});

test("bộ đếm lượt hỏi chỉ có đúng một câu SQL, và chỉ ghi bảng assistant_usage", () => {
	const code = readFileSync(COUNTER, "utf8");
	const targets = [...code.matchAll(/\b(?:insert\s+(?:or\s+\w+\s+)?into|replace\s+into|delete\s+from|drop\s+table|alter\s+table|create\s+table|update(?=\s+[\w"`]+\s+set\b))\s+["`]?(\w+)/gi)].map((match) => match[1]);
	assert.deepEqual(targets, ["assistant_usage"]);
	assert.equal(code.match(/\.prepare\(/g)?.length, 1);
	assert.match(code, /\.prepare\("insert into assistant_usage \(day, asked\) values \(\?, 1\) on conflict \(day\) do update set asked = asked \+ 1 where asked < \? returning asked"\)/);
});

test("nơi V3 cầm trình đọc D1 (lớp đọc, siteData, redirects, v3-statues) chỉ gọi .all()", () => {
	const holders = sources().filter((file) => /\.prepare\(/.test(readFileSync(file, "utf8")));
	assert.ok(holders.length >= 4, `tìm thấy các nơi gọi prepare(): ${holders.map(norm).join(", ")}`);
	for (const file of holders) assert.doesNotMatch(readFileSync(file, "utf8"), WRITE_CALL, `${norm(file)} gọi hàm có thể ghi`);
	// Mọi câu `prepare("…")` / prepare(`…`) bắt đầu bằng select hoặc với WITH.
	const statement = /\.prepare\(\s*(["'`])([\s\S]*?)\1/g;
	let count = 0;
	for (const file of holders) {
		for (const match of readFileSync(file, "utf8").matchAll(statement)) {
			if (norm(file) === COUNTER) continue; // câu ghi của tệp này đã khóa ở ca trên
			count++;
			assert.match(match[2].trimStart(), /^(select|with)\b/i, `${norm(file)}: câu không phải SELECT: ${match[2].slice(0, 60)}`);
		}
	}
	assert.ok(count >= 4, `đã kiểm ${count} câu`);
});
