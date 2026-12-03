// Gom bài Trí Tuệ Phật Pháp thành bộ theo bảng đã được chủ dự án duyệt (28/11/2026).
//   npx tsx scripts/ghi-bo-bai.ts --remote              chỉ ĐỌC D1 thật, kiểm và in kế hoạch (không ghi)
//   npx tsx scripts/ghi-bo-bai.ts --remote --apply      ghi vào D1 thật (cần chủ dự án đồng ý ngay trước đó)
//   npx tsx scripts/ghi-bo-bai.ts --db=<tệp.sqlite> [--apply]   chạy trên một tệp SQLite (thử cục bộ)
// Ghi đúng như admin ghi một bộ: bộ mới + bản phiên bản + nhật ký, rồi đặt các phần + bản phiên bản + nhật ký (xem
// src/admin/content/series.ts, createSeries và setParts). Mỗi bộ là MỘT lần gọi nhiều câu lệnh; chạy lại được: bộ đã có đúng
// các phần thì bỏ qua, bộ có sẵn khác thì dừng. Người thực hiện ghi trong nhật ký là "script gom bộ", không gắn với tài khoản nào.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { newId } from "../src/admin/ids";

const SECTION = "tri-tue-phat-phap";
const D1_ID = "dfee6bc6-9acf-4fcf-b25c-3ca1535c689a";
const ACCOUNT = "b91a395bd9b7ab86ef4cba41d1d828ae";
const CF_BIN = fileURLToPath(new URL("../node_modules/cf/bin/cf", import.meta.url));
const ACTOR = "script gom bộ (chủ dự án duyệt 28/11/2026)";

/** Bảng đã duyệt: 6 bộ (tin cậy cao và trung bình), bỏ 4 bộ mức thấp; bộ Tịnh Độ bỏ bài đăng lặp "Phần 3" (post-15666), giữ bài sớm hơn. */
const DROP_POSTS = new Set(["post-15666"]);
const SLUGS: Record<string, string> = {
	"Giảng Giải Kinh Dược Sư": "giang-giai-kinh-duoc-su",
	"Từ Bỏ Sự Bám Chấp": "tu-bo-su-bam-chap",
	"Kinh Pháp Cú": "kinh-phap-cu",
	"Lá thư": "la-thu",
	"Lời Thầy": "loi-thay",
	"Những Điều Quan Trọng Về Pháp Môn Tịnh Độ": "nhung-dieu-quan-trong-ve-phap-mon-tinh-do",
};

type Part = { postId: string; position: number };
type Proposal = { title: string; slug: string; section: string; kind: string; confidence: "high" | "medium" | "low"; parts: Part[] };
type Plan = { title: string; slug: string; posts: { id: string; title: string }[] };

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const remote = args.includes("--remote");
const dbFile = args.find((arg) => arg.startsWith("--db="))?.slice(5);
if (remote === Boolean(dbFile)) {
	console.error("Chọn đúng một: --remote (D1 thật) hoặc --db=<tệp.sqlite>.");
	process.exit(1);
}

// ------------------------------------------------------------------ transport
const quote = (value: string | number | null) => (value === null ? "NULL" : typeof value === "number" ? String(value) : `'${value.replace(/'/g, "''")}'`);

function sqlite(file: string) {
	const db = new DatabaseSync(file);
	return {
		read: (sql: string): Record<string, unknown>[] => db.prepare(sql).all() as Record<string, unknown>[],
		write: (statements: string[]) => {
			db.exec("BEGIN");
			try {
				for (const statement of statements) db.exec(statement);
				db.exec("COMMIT");
			} catch (error) {
				db.exec("ROLLBACK");
				throw error;
			}
		},
	};
}

function cf(sql: string): Record<string, unknown>[] {
	// Without a shell: the SQL carries quotes and JSON that a shell would split or eat.
	const run = spawnSync(process.execPath, [CF_BIN, "d1", "raw", D1_ID, "--profile", "tlhp", "--sql", sql], {
		env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: ACCOUNT },
		encoding: "utf8",
		maxBuffer: 20 * 1024 * 1024,
	});
	const out = `${run.stdout ?? ""}`;
	const start = out.indexOf("[");
	if (run.status !== 0 || start < 0) throw new Error(`cf d1 raw lỗi: ${(run.stderr || out).slice(0, 600)}`);
	const parsed = JSON.parse(out.slice(start)) as { results?: { columns?: string[]; rows?: unknown[][] }; success?: boolean }[];
	for (const part of parsed) if (part.success === false) throw new Error(`D1 báo lỗi: ${out.slice(0, 600)}`);
	const last = parsed[parsed.length - 1]?.results;
	const columns = last?.columns ?? [];
	return (last?.rows ?? []).map((row) => Object.fromEntries(columns.map((name, i) => [name, row[i]])));
}

const io = dbFile
	? sqlite(dbFile)
	: { read: cf, write: (statements: string[]) => void cf(statements.join(";\n")) };

// ------------------------------------------------------------------ plan
function loadPlans(): Plan[] {
	const proposals = JSON.parse(readFileSync("tasks/de-xuat-bo-bai.json", "utf8")) as Proposal[];
	const kept = proposals.filter((item) => item.confidence !== "low");
	const plans: Plan[] = kept.map((item) => {
		const slug = SLUGS[item.title.split(":")[0].trim()] ?? SLUGS[item.title];
		if (!slug) throw new Error(`Chưa có slug cho bộ "${item.title}".`);
		const ordered = [...item.parts].sort((a, b) => a.position - b.position).filter((part) => !DROP_POSTS.has(part.postId));
		return { title: item.title, slug, posts: ordered.map((part) => ({ id: part.postId, title: "" })) };
	});
	if (plans.length !== 6) throw new Error(`Cần đúng 6 bộ, có ${plans.length}.`);
	const counts = plans.map((plan) => plan.posts.length).join(",");
	if (counts !== "4,2,2,3,6,4") throw new Error(`Số bài mỗi bộ không như đã duyệt (4,2,2,3,6,4): ${counts}.`);
	return plans;
}

type PostRow = { id: string; title: string; section: string; status: string; deleted_at: string | null; series_id: string | null; published_date: string };

function check(plans: Plan[]): { problems: string[]; existing: Map<string, { id: string; version: number }> } {
	const ids = plans.flatMap((plan) => plan.posts.map((post) => post.id));
	const rows = io.read(`SELECT id, title, section, status, deleted_at, series_id, published_date FROM post WHERE id IN (${ids.map((id) => quote(id)).join(",")})`) as unknown as PostRow[];
	const byId = new Map(rows.map((row) => [row.id, row]));
	const problems: string[] = [];
	const slugs = plans.map((plan) => plan.slug);
	const exist = io.read(`SELECT id, slug, version FROM series WHERE section = ${quote(SECTION)} AND slug IN (${slugs.map((slug) => quote(slug)).join(",")}) AND deleted_at IS NULL`);
	const existing = new Map(exist.map((row) => [String(row.slug), { id: String(row.id), version: Number(row.version) }]));
	for (const plan of plans) {
		for (const post of plan.posts) {
			const row = byId.get(post.id);
			if (!row) {
				problems.push(`${post.id}: không có trong D1.`);
				continue;
			}
			post.title = row.title;
			if (row.section !== SECTION) problems.push(`${post.id}: thuộc section "${row.section}", không phải ${SECTION}.`);
			if (row.deleted_at) problems.push(`${post.id}: đã vào thùng rác.`);
			if (row.status !== "published") problems.push(`${post.id}: trạng thái "${row.status}", không phải đã xuất bản.`);
			const mine = existing.get(plan.slug);
			if (row.series_id && row.series_id !== mine?.id) problems.push(`${post.id}: đã thuộc bộ khác (${row.series_id}).`);
		}
	}
	return { problems, existing };
}

function statements(plan: Plan, now: Date): string[] {
	const id = newId("series", now.getTime());
	const at = now.toISOString();
	const created = { id, slug: plan.slug, title: plan.title, description: "", coverMediaId: null, status: "published" };
	const postIds = plan.posts.map((post) => post.id);
	const audit = (action: string, before: unknown, after: unknown) =>
		`INSERT INTO audit_log (user_id, user_email, action, entity_type, entity_id, data_before, data_after, ip, user_agent, request_id, created_at) VALUES (NULL, ${quote(ACTOR)}, ${quote(action)}, 'series', ${quote(id)}, ${before === undefined ? "NULL" : quote(JSON.stringify(before))}, ${quote(JSON.stringify(after))}, '', 'scripts/ghi-bo-bai.ts', '', ${quote(at)})`;
	const revision = (version: number, snapshot: unknown, summary: string) =>
		`INSERT INTO revision (entity_type, entity_id, version, snapshot, summary, created_by, created_at) VALUES ('series', ${quote(id)}, ${version}, ${quote(JSON.stringify(snapshot))}, ${quote(summary)}, NULL, ${quote(at)})`;
	return [
		`INSERT INTO series (id, slug, section, title, description, cover_media_id, position, status, version, created_at, updated_at, created_by, updated_by) VALUES (${quote(id)}, ${quote(plan.slug)}, ${quote(SECTION)}, ${quote(plan.title)}, '', NULL, (SELECT COALESCE(MAX(position), 0) + 1 FROM series WHERE section = ${quote(SECTION)} AND deleted_at IS NULL), 'published', 1, ${quote(at)}, ${quote(at)}, NULL, NULL)`,
		revision(1, created, "Tạo bộ"),
		audit("series.create", undefined, { slug: plan.slug, title: plan.title, description: "", coverMediaId: null, status: "published" }),
		`UPDATE series SET version = 2, updated_by = NULL, updated_at = ${quote(at)} WHERE id = ${quote(id)} AND version = 1`,
		`UPDATE post SET series_id = NULL, series_position = 0 WHERE series_id = ${quote(id)}`,
		...postIds.map((postId, index) => `UPDATE post SET series_id = ${quote(id)}, series_position = ${index + 1} WHERE id = ${quote(postId)} AND deleted_at IS NULL`),
		revision(2, { ...created, postIds }, "Đặt lại các phần"),
		audit("series.parts", { postIds: [] }, { postIds }),
	];
}

function verify(plans: Plan[]): string[] {
	const problems: string[] = [];
	for (const plan of plans) {
		const rows = io.read(`SELECT p.id, p.series_position FROM post p JOIN series s ON s.id = p.series_id WHERE s.slug = ${quote(plan.slug)} AND s.section = ${quote(SECTION)} AND s.deleted_at IS NULL ORDER BY p.series_position`);
		const got = rows.map((row) => `${row.id}:${row.series_position}`).join(",");
		const want = plan.posts.map((post, i) => `${post.id}:${i + 1}`).join(",");
		if (got !== want) problems.push(`${plan.slug}: có [${got}], cần [${want}].`);
	}
	return problems;
}

const plans = loadPlans();
const { problems, existing } = check(plans);
console.log(`Nguồn: ${dbFile ? `tệp ${dbFile}` : "D1 thật (chỉ đọc cho tới khi có --apply)"}`);
for (const plan of plans) {
	console.log(`\n${plan.title}  [${plan.slug}]${existing.has(plan.slug) ? "  (đã có bộ này)" : ""}`);
	plan.posts.forEach((post, i) => console.log(`  ${i + 1}. ${post.id}  ${post.title}`));
}
if (problems.length) {
	console.error(`\nDỪNG, ${problems.length} vấn đề:\n- ${problems.join("\n- ")}`);
	process.exit(2);
}
console.log(`\nKiểm xong: ${plans.length} bộ, ${plans.reduce((n, plan) => n + plan.posts.length, 0)} bài, không có vấn đề.`);
if (!apply) {
	console.log("Chế độ chỉ đọc: chưa ghi gì. Thêm --apply để ghi.");
	process.exit(0);
}

let written = 0;
for (const plan of plans) {
	const have = existing.get(plan.slug);
	if (have) {
		const left = verify([plan]);
		if (left.length) {
			console.error(`Bộ "${plan.slug}" đã có nhưng không đúng các phần: ${left.join("; ")}. Dừng để người xem xét.`);
			process.exit(3);
		}
		console.log(`Bỏ qua "${plan.slug}": đã có đúng các phần.`);
		continue;
	}
	io.write(statements(plan, new Date()));
	written++;
	console.log(`Đã ghi bộ "${plan.slug}" (${plan.posts.length} phần).`);
}
const bad = verify(plans);
if (bad.length) {
	console.error(`SAU KHI GHI, kiểm lại thấy lệch:\n- ${bad.join("\n- ")}`);
	process.exit(4);
}
console.log(`\nXong: ghi ${written} bộ, kiểm lại đúng cả ${plans.length} bộ.`);
