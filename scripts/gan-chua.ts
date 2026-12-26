// Gán chùa cho bài cũ (post.temple, RV-28.3): lập danh sách bài nghi thuộc Quỳnh Nhai để nhà chùa đánh dấu, rồi đổi danh sách đã
// đánh dấu thành TỆP SQL để người áp sau khi chủ dự án đồng ý. Script không ghi vào cơ sở dữ liệu nào và không gọi Cloudflare.
//
//   npx tsx scripts/gan-chua.ts danh-sach --db=<bản sao D1.sqlite> --out=<thư mục>
//   npx tsx scripts/gan-chua.ts sql --csv=<danh-sach.csv đã đánh dấu> (--db=<bản sao D1.sqlite> | --rows=<post.json>) --out=<thư mục>
//
// danh-sach  ghi danh-sach.csv (UTF-8 có BOM, mở bằng Excel): mọi bài chưa xóa có chữ "Quỳnh Nhai" ở tiêu đề, tiêu đề phụ, tóm tắt, lời
//            dẫn hay nội dung. Không ghi đè tệp đã có, vì tệp đó có thể đã được đánh dấu.
// sql        đọc cột "Chùa (nhà chùa đánh dấu)": "Quỳnh Nhai", "Hòa Phúc" hoặc để trống (không đổi bài đó). Có dòng sai thì dừng, chỉ rõ
//            từng dòng và không ghi tệp nào. Ghi ap.json và lui.json (áp bằng `cf d1 query --batch @tệp`; vì sao không dùng --sql: xem
//            docs/van-hanh/d1.md mục 6), ap.sql và lui.sql (cùng nội dung, để đọc), tom-tat.md.
//
// --rows là kết quả JSON của `cf d1 query` cho câu SELECT id, title, version, temple, deleted_at FROM post. Lấy từ D1 thật ngay trước khi
// chạy `sql`: version đọc ở đó là thứ chặn sửa đồng thời. Bài có người lưu sau lúc đó thì không câu nào của bài đó chạy.
//
// Mỗi bài là 4 câu: giữ bản đang có vào `revision` nếu chưa có, bản mới vào `revision`, một dòng `audit_log`, rồi đổi `post` (temple, version,
// updated_at). Bản lưu là toàn bộ bài như admin lưu, không chỉ cột temple: thiếu thì lần sửa sau trên admin mất bản để quay về. Lùi cũng là một
// lần sửa mới (version tăng tiếp), vì `audit_log` không cho xóa dòng.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { POSTS, publicPathOf, type FieldSpec } from "../src/admin/content/kinds";
import { bare } from "../src/libs/content/normalize";
import { TEMPLES, templeName } from "../src/libs/temples";

const SITE = "https://www.tunglamhoaphuc.com";
const ACTOR = "script gán chùa (nhà chùa đánh dấu)";
const SOURCE = "scripts/gan-chua.ts";
const SUSPECT = "quỳnh nhai";
export const ID_COLUMN = "Mã bài";
export const MARK_COLUMN = "Chùa (nhà chùa đánh dấu)";
const COLUMNS = [ID_COLUMN, "Tiêu đề", "Ngày", "Địa chỉ", "Lý do nghi", MARK_COLUMN];

const quote = (value: string) => `'${value.replace(/'/g, "''")}'`;
const lower = (value: unknown) => String(value ?? "").normalize("NFC").toLowerCase();
const flat = (value: unknown) =>
	String(value ?? "")
		.replace(/<[^>]*>/g, " ")
		.replace(/&nbsp;/g, " ")
		.replace(/\s+/g, " ")
		.trim()
		.normalize("NFC");

// ------------------------------------------------------------------ danh-sach
export type SuspectRow = { id: string; title: string; subtitle: string; summary: string; intro: string; content_html: string; section: string; slug: string; published_date: string };

/** Chỗ có chữ "Quỳnh Nhai" và một đoạn quanh chữ đó; null khi bài không nhắc tới. */
export function reasonOf(row: SuspectRow): string | null {
	const places: [string, string][] = [
		["tiêu đề", flat(row.title)],
		["tiêu đề phụ", flat(row.subtitle)],
		["tóm tắt", flat(row.summary)],
		["lời dẫn", flat(row.intro)],
		["nội dung", flat(row.content_html)],
	];
	const found = places.filter(([, value]) => lower(value).includes(SUSPECT));
	if (!found.length) return null;
	// Đoạn trong nội dung nói rõ nhất; tiêu đề đã có cột riêng.
	const from = found[found.length - 1][1];
	const at = lower(from).indexOf(SUSPECT);
	const [start, end] = [Math.max(0, at - 70), Math.min(from.length, at + SUSPECT.length + 70)];
	return `Có chữ "Quỳnh Nhai" ở ${found.map(([name]) => name).join(", ")}. Trích: ${start ? "…" : ""}${from.slice(start, end).trim()}${end < from.length ? "…" : ""}`;
}

const cell = (value: string) => (/[",;\t\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);

export function buildCsv(rows: SuspectRow[]): { csv: string; count: number } {
	const lines = rows
		.map((row) => ({ row, reason: reasonOf(row) }))
		.filter((item) => item.reason)
		.sort((a, b) => b.row.published_date.localeCompare(a.row.published_date) || a.row.id.localeCompare(b.row.id))
		.map(({ row, reason }) => [row.id, flat(row.title), row.published_date, `${SITE}${publicPathOf(POSTS, row.section, row.slug)}`, reason!, ""]);
	return { csv: `\uFEFF${[COLUMNS, ...lines].map((line) => line.map(cell).join(",")).join("\r\n")}\r\n`, count: lines.length };
}

// ------------------------------------------------------------------ đọc CSV
/** Các dòng của tệp; Excel có thể lưu lại bằng dấu chấm phẩy hoặc tab, tùy cài đặt vùng của máy. */
function parseCsv(source: string): string[][] {
	const input = source.replace(/^\uFEFF/, "");
	const head = input.slice(0, input.search(/\r|\n|$/));
	const separator = [",", ";", "\t"].map((mark) => [mark, head.split(mark).length] as const).sort((a, b) => b[1] - a[1])[0][0];
	const rows: string[][] = [[]];
	let value = "";
	let quoted = false;
	const endCell = () => {
		rows[rows.length - 1].push(value);
		value = "";
	};
	for (let i = 0; i < input.length; i++) {
		const char = input[i];
		if (quoted) {
			if (char !== '"') value += char;
			else if (input[i + 1] === '"') value += input[++i];
			else quoted = false;
		} else if (char === '"' && !value) quoted = true;
		else if (char === separator) endCell();
		else if (char === "\n") {
			endCell();
			rows.push([]);
		} else if (char !== "\r") value += char;
	}
	if (quoted) throw new Error('Tệp CSV hỏng: có dấu " mở mà không đóng.');
	endCell();
	return rows;
}

/** Cách ghi được nhận, không kể dấu và chữ hoa. "x" hay "có" không được nhận: không nói rõ chùa nào. */
const MARKS = new Map<string, string>([
	...TEMPLES.flatMap((temple): [string, string][] => [
		[bare(temple.value), temple.value],
		[bare(temple.name), temple.value],
	]),
	["quynh nhai", "quynh-nhai"],
	["hoa phuc", "hoa-phuc"],
	["chua hoa phuc", "hoa-phuc"],
]);

export type Mark = { line: number; id: string; temple: string };

/** `line` là số dòng thấy trong Excel (dòng 1 là tên cột). */
export function readMarks(csv: string): { marks: Mark[]; blank: number; problems: string[] } {
	const [head, ...rows] = parseCsv(csv);
	const [idAt, markAt] = [ID_COLUMN, MARK_COLUMN].map((name) => head.findIndex((title) => title.trim().normalize("NFC") === name));
	if (idAt < 0 || markAt < 0) throw new Error(`Dòng 1: thiếu cột "${idAt < 0 ? ID_COLUMN : MARK_COLUMN}".`);
	const marks: Mark[] = [];
	const problems: string[] = [];
	const seen = new Map<string, number>();
	let blank = 0;
	rows.forEach((row, index) => {
		if (row.every((value) => !value.trim())) return;
		const line = index + 2;
		const id = (row[idAt] ?? "").trim();
		const written = (row[markAt] ?? "").trim();
		if (row.length > head.length && row.slice(head.length).some((value) => value.trim())) problems.push(`Dòng ${line}: có ô thừa ở bên phải cột cuối.`);
		if (!id) {
			problems.push(`Dòng ${line}: thiếu mã bài.`);
			return;
		}
		const first = seen.get(id);
		if (first) {
			problems.push(`Dòng ${line}: mã bài "${id}" trùng với dòng ${first}.`);
			return;
		}
		seen.set(id, line);
		const temple = written ? MARKS.get(bare(written)) : "";
		if (temple === undefined) problems.push(`Dòng ${line}: "${written}" không hợp lệ (bài ${id}). Chỉ ghi "Quỳnh Nhai", "Hòa Phúc" hoặc để trống.`);
		else if (!temple) blank++;
		marks.push({ line, id, temple: temple ?? "" });
	});
	return { marks, blank, problems };
}

// ------------------------------------------------------------------ sql
export type PostRow = { id: string; title: string; version: number; temple: string; deleted_at: string | null };
export type Change = { id: string; title: string; version: number; from: string; to: string };

export function planChanges(marks: Mark[], posts: PostRow[]): { changes: Change[]; already: string[]; problems: string[] } {
	const byId = new Map(posts.map((post) => [post.id, post]));
	const changes: Change[] = [];
	const already: string[] = [];
	const problems: string[] = [];
	for (const { line, id, temple } of marks) {
		const post = byId.get(id);
		if (!post) problems.push(`Dòng ${line}: không có bài nào mang mã "${id}".`);
		else if (!temple) continue;
		else if (post.deleted_at) problems.push(`Dòng ${line}: bài "${id}" đang ở thùng rác.`);
		else if (post.temple === temple) already.push(id);
		else if (post.temple) problems.push(`Dòng ${line}: bài "${id}" đã gán ${templeName(post.temple) || post.temple}, không đổi sang ${templeName(temple)} bằng script này.`);
		else if (!Number.isInteger(post.version) || post.version < 1) problems.push(`Dòng ${line}: bài "${id}" không đọc được version.`);
		else changes.push({ id, title: post.title, version: post.version, from: post.temple, to: temple });
	}
	return { changes, already, problems };
}

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";
const jsonOr = (column: string, fallback: string) => `json(CASE WHEN json_valid(${column}) THEN ${column} ELSE ${quote(fallback)} END)`;

function fieldSql(spec: FieldSpec): string {
	switch (spec.type) {
		case "text":
		case "date":
		case "position":
			return `COALESCE(${spec.column}, '')`;
		case "bool":
			return `json(CASE WHEN ${spec.column} = 1 THEN 'true' ELSE 'false' END)`;
		case "int":
			return `COALESCE(${spec.column}, 0)`;
		case "json":
			return jsonOr(spec.column, JSON.stringify(spec.fallback));
		default:
			return `NULLIF(${spec.column}, '')`;
	}
}

/** Bản lưu của một dòng `post`, cùng các khóa như stateOf và snapshotOf (src/admin/content/service.ts), với cột temple là `temple`. */
function snapshotSql(temple: string): string {
	const pairs: [string, string][] = [
		...POSTS.fields.map((spec): [string, string] => [spec.key, spec.key === "temple" ? quote(temple) : fieldSql(spec)]),
		["slug", "slug"],
		["section", "section"],
		["categoryId", "NULLIF(category_id, '')"],
		["contentHtml", "COALESCE(content_html, '')"],
		["contentJson", jsonOr("content_json", "null")],
		["extra", jsonOr("extra", "{}")],
		["topicIds", "json((SELECT json_group_array(id) FROM (SELECT t.id FROM topic_item i JOIN topic t ON t.id = i.topic_id WHERE i.entity_type = 'post' AND i.entity_id = post.id AND t.deleted_at IS NULL ORDER BY t.id)))"],
		["status", `CASE WHEN status = 'scheduled' AND publish_at <> '' AND publish_at <= ${NOW} THEN 'published' ELSE status END`],
		["publishAt", "NULLIF(publish_at, '')"],
	];
	// D1 nhận tối đa 32 đối số cho một hàm SQL, nên ghép dần từng 15 khóa.
	let sql = "'{}'";
	for (let i = 0; i < pairs.length; i += 15) sql = `json_set(${sql}, ${pairs.slice(i, i + 15).map(([key, value]) => `'$.${key}', ${value}`).join(", ")})`;
	return sql;
}

/** Bốn câu của một lần đổi temple `from` -> `to` khi bài đang ở `version`. Câu UPDATE đứng cuối: ba câu trước dùng cùng điều kiện với nó. */
function changeSql(id: string, version: number, from: string, to: string, summary: string, only = ""): string[] {
	const guard = `id = ${quote(id)} AND version = ${version} AND temple = ${quote(from)} AND deleted_at IS NULL${only}`;
	const revision = "INSERT INTO revision (entity_type, entity_id, version, snapshot, summary, created_by, created_at)";
	return [
		`${revision} SELECT 'post', id, version, ${snapshotSql(from)}, CASE WHEN created_by <> '' THEN 'Bản trước khi sửa' ELSE 'Bản nhập từ web cũ' END, NULLIF(created_by, ''), COALESCE(NULLIF(updated_at, ''), NULLIF(created_at, ''), ${NOW}) FROM post WHERE ${guard} AND NOT EXISTS (SELECT 1 FROM revision r WHERE r.entity_type = 'post' AND r.entity_id = post.id AND r.version = post.version);`,
		`${revision} SELECT 'post', id, version + 1, ${snapshotSql(to)}, ${quote(summary)}, NULL, ${NOW} FROM post WHERE ${guard};`,
		`INSERT INTO audit_log (user_id, user_email, action, entity_type, entity_id, data_before, data_after, ip, user_agent, request_id, created_at) SELECT NULL, ${quote(ACTOR)}, 'post.update', 'post', id, ${quote(JSON.stringify({ temple: from }))}, ${quote(JSON.stringify({ temple: to }))}, '', ${quote(SOURCE)}, '', ${NOW} FROM post WHERE ${guard};`,
		`UPDATE post SET temple = ${quote(to)}, version = version + 1, updated_at = ${NOW} WHERE ${guard};`,
	];
}

const APPLIED = "Gán chùa theo danh sách nhà chùa đánh dấu";
/** Chỉ lùi đúng lần ghi của script này: bài do người khác tự gán trên admin sau lúc đọc version thì để yên. */
const OURS = ` AND EXISTS (SELECT 1 FROM revision r WHERE r.entity_type = 'post' AND r.entity_id = post.id AND r.version = post.version AND r.summary = ${quote(APPLIED)})`;

export function buildSql(changes: Change[]): { apply: string[]; rollback: string[] } {
	return {
		apply: changes.flatMap((item) => changeSql(item.id, item.version, item.from, item.to, APPLIED)),
		rollback: changes.flatMap((item) => changeSql(item.id, item.version + 1, item.to, item.from, "Lùi lần gán chùa theo danh sách", OURS)),
	};
}

function summaryOf(csv: string, marks: Mark[], blank: number, changes: Change[], already: string[]): string {
	const count = (temple: string) => changes.filter((item) => item.to === temple).length;
	const ids = changes.map((item) => quote(item.id)).join(", ");
	return `# Gán chùa cho bài cũ (RV-28.3): bản tóm tắt

Nguồn: \`${csv}\`. Chưa áp gì vào D1.

| | Số bài |
|---|---|
| Trong danh sách | ${marks.length} |
| Nhà chùa đánh dấu | ${marks.length - blank} |
${TEMPLES.map((temple) => `| Sẽ gán ${temple.name} | ${count(temple.value)} |`).join("\n")}
| Đã gán đúng từ trước, bỏ qua | ${already.length} |
| Để trống, không đổi | ${blank} |

## Áp

\`cf d1 query <id của D1> --batch @ap.json\`: ${changes.length * 4} câu, 4 câu mỗi bài. Lùi: cùng lệnh với \`lui.json\`.

Kiểm sau khi áp, phải ra đủ ${changes.length} bài:

\`\`\`sql
SELECT temple, COUNT(*) AS so_bai FROM post WHERE id IN (${ids}) GROUP BY temple;
\`\`\`

Thiếu bài nào là bài đó có người lưu sau lúc đọc version: lấy lại dữ liệu bài từ D1 rồi chạy lại lệnh \`sql\` (bài đã gán được bỏ qua).

## Các bài sẽ đổi

| Mã bài | Tiêu đề | Chùa | version |
|---|---|---|---|
${changes.map((item) => `| ${item.id} | ${flat(item.title).replace(/\|/g, "\\|")} | ${templeName(item.to)} | ${item.version} → ${item.version + 1} |`).join("\n")}
`;
}

// ------------------------------------------------------------------ lệnh
function readDb<T>(file: string, sql: string): T[] {
	const raw = new DatabaseSync(file, { readOnly: true });
	try {
		return raw.prepare(sql).all() as T[];
	} finally {
		raw.close();
	}
}

function readPosts(db: string | undefined, file: string | undefined): PostRow[] {
	let rows: PostRow[];
	if (db) {
		if (!readDb<{ name: string }>(db, "PRAGMA table_info(post)").some((column) => column.name === "temple")) throw new Error("Bản sao này có trước migration 0011, chưa có cột temple: hãy lấy bản mới từ D1.");
		rows = readDb(db, "SELECT id, title, version, temple, deleted_at FROM post");
	} else {
		const data = JSON.parse(readFileSync(file!, "utf8")) as { results?: PostRow[] } | (PostRow & { results?: PostRow[] })[];
		rows = (Array.isArray(data) ? data : [data]).flatMap((part) => part.results ?? [part as PostRow]);
	}
	if (!rows.length || rows.some((row) => !row.id || typeof row.version !== "number" || typeof row.temple !== "string" || row.deleted_at === undefined)) throw new Error("Dữ liệu bài thiếu cột: cần id, title, version, temple, deleted_at.");
	return rows;
}

function readCsvFile(file: string): string {
	try {
		return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(readFileSync(file));
	} catch (error) {
		if (error instanceof TypeError) throw new Error(`${file} không phải UTF-8. Trong Excel, lưu lại bằng kiểu "CSV UTF-8 (Comma delimited)".`, { cause: error });
		throw error;
	}
}

function main() {
	const command = process.argv[2];
	const option = (name: string) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
	const [db, rowsFile, csvFile, out] = [option("db"), option("rows"), option("csv"), option("out")];
	if (command === "danh-sach" && db && out) {
		const rows = readDb<SuspectRow & { deleted_at: string | null }>(db, "SELECT id, title, subtitle, summary, intro, content_html, section, slug, published_date, deleted_at FROM post");
		const { csv, count } = buildCsv(rows.filter((row) => !row.deleted_at));
		const binned = rows.filter((row) => row.deleted_at && reasonOf(row)).map((row) => row.id);
		mkdirSync(out, { recursive: true });
		const file = join(out, "danh-sach.csv");
		try {
			writeFileSync(file, csv, { flag: "wx" });
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === "EEXIST") throw new Error(`${resolve(file)} đã có và có thể đã được đánh dấu: chọn thư mục khác.`, { cause: error });
			throw error;
		}
		console.log(`${count} bài nghi thuộc Quỳnh Nhai, ghi ở ${resolve(file)}`);
		if (binned.length) console.log(`Không đưa vào danh sách ${binned.length} bài cũng nhắc Quỳnh Nhai nhưng đang ở thùng rác: ${binned.join(", ")}`);
		return;
	}
	if (command === "sql" && csvFile && out && !db !== !rowsFile) {
		const { marks, blank, problems } = readMarks(readCsvFile(csvFile));
		const plan = planChanges(marks, readPosts(db, rowsFile));
		const lineOf = (problem: string) => Number(/\d+/.exec(problem)?.[0]);
		const all = [...problems, ...plan.problems].sort((a, b) => lineOf(a) - lineOf(b));
		if (all.length) throw new Error(`Dừng, chưa ghi tệp nào. ${all.length} chỗ phải sửa:\n- ${all.join("\n- ")}`);
		if (!plan.changes.length) throw new Error(`Không có bài nào để gán (${blank} bài để trống, ${plan.already.length} bài đã gán đúng). Chưa ghi tệp nào.`);
		const { apply, rollback } = buildSql(plan.changes);
		mkdirSync(out, { recursive: true });
		for (const [name, statements] of Object.entries({ ap: apply, lui: rollback })) {
			writeFileSync(join(out, `${name}.sql`), `${statements.join("\n")}\n`);
			writeFileSync(join(out, `${name}.json`), JSON.stringify(statements.map((sql) => ({ sql })), null, 1));
		}
		writeFileSync(join(out, "tom-tat.md"), summaryOf(csvFile, marks, blank, plan.changes, plan.already));
		console.log(`${plan.changes.length} bài sẽ gán, ${plan.already.length} bài đã gán đúng, ${blank} bài để trống. ${apply.length} câu, ghi ở ${resolve(out)}`);
		return;
	}
	throw new Error("Cách dùng: danh-sach --db=<bản sao.sqlite> --out=<thư mục>, hoặc sql --csv=<tệp> (--db=<bản sao.sqlite> | --rows=<post.json>) --out=<thư mục>");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
	try {
		main();
	} catch (error) {
		console.error((error as Error).message);
		process.exit(1);
	}
}
