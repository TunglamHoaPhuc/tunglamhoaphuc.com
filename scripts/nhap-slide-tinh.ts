// Đưa các ảnh slide tĩnh của mục Lịch tu học vào THƯ VIỆN ẢNH và bảng quote_image, để màn admin
// /quan-tri/lich-tu-hoc/slide sửa được chúng (V3 hiện lấy chúng từ tệp tĩnh public/images/lich-tu-hoc/quotes).
//   npx tsx scripts/nhap-slide-tinh.ts --src=<thư mục ảnh> --remote              chỉ ĐỌC D1 thật, kiểm và in kế hoạch
//   npx tsx scripts/nhap-slide-tinh.ts --src=<thư mục ảnh> --remote --apply      lên R2 thật + ghi D1 thật (cần chủ dự án đồng ý ngay trước đó)
//   npx tsx scripts/nhap-slide-tinh.ts --src=<thư mục ảnh> --db=<tệp.sqlite> [--r2-dir=<thư mục>] [--apply]   thử cục bộ (tệp ảnh chép vào thư mục thay cho R2)
// Tùy chọn: --schedule=<schedule-data.ts> (lấy quoteTitle nếu có), --folder=<id thư mục media> (mặc định: không thư mục, như tải lên không chọn thư mục).
//
// Làm đúng như admin khi tải ảnh lên thư viện (src/admin/media/service.ts, uploadMedia) rồi thêm vào slide (src/admin/special/quoteImages.ts):
//   R2   : khóa `cms/<media id>/v1/<tên>.webp` (admin đặt thêm tiền tố `s2-cnv03/` trong bucket tlhp-media)
//   media: một dòng, checksum SHA-256, version 1, uploaded_by NULL; nhật ký media.upload
//   quote_image: id `quote-<tháng>`, title, media_id, position; media_usage (quote_image, id, 'image'); nhật ký quote_image.create
// Chống trùng: ảnh có cùng checksum thì chỉ MỘT media và MỘT dòng quote_image (tháng đứng trước thắng; 08 và 11 là cùng một ảnh).
// Chạy lại được: cái đã có (theo id, theo media, theo checksum) thì bỏ qua và in "đã có". Không tạo biến thể @640.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { newId } from "../src/admin/ids";
import { MAX_IMAGE_BYTES, sniffImage } from "../src/admin/media/files";
import { slugify } from "../src/admin/slug";

const D1_ID = "dfee6bc6-9acf-4fcf-b25c-3ca1535c689a";
const ACCOUNT = "b91a395bd9b7ab86ef4cba41d1d828ae";
const BUCKET = "tlhp-media";
const R2_PREFIX = "s2-cnv03/";
const CF_BIN = fileURLToPath(new URL("../node_modules/cf/bin/cf", import.meta.url));
export const ACTOR = "script nhập slide tĩnh (Lịch tu học)";
const USER_AGENT = "scripts/nhap-slide-tinh.ts";
/** Cùng trường mà migration 0003 và màn admin slide dùng cho ảnh của quote_image. */
const USAGE_FIELD = "image";

/** Tiêu đề đọc từ chính các ảnh (chữ lớn trên ảnh) khi schedule-data không có quoteTitle; khóa là tháng. */
const TITLES: Record<number, string> = {
	1: "Quy Y Tam Bảo",
	2: "Tu học Phật Pháp",
	3: "Đừng bỏ cuộc",
	4: "Tích cực nâng cao",
	5: "Tu tập sự khiêm hạ",
	6: "Tình thương và hành động phụng sự nhân sinh",
	7: "Biết mình biết ta",
	8: "Về bên Thầy",
	9: "Nhẫn mới là sức mạnh",
	10: "Tìm về yên lặng",
	11: "Về bên Thầy",
	12: "Khổ đau là chất liệu",
};

export type Row = Record<string, unknown>;
export type Io = {
	read(sql: string): Row[];
	write(statements: string[]): void;
	/** Đưa tệp lên kho (R2 thật hoặc thư mục thay thế); ném lỗi nếu thất bại. */
	put(key: string, file: string, mime: string): void;
	/** Lệnh người dùng chạy tay để dọn một khóa đã lên kho mà DB chưa ghi được. */
	cleanupHint(key: string): string;
};
export type Options = { src: string; apply: boolean; folderId: string | null; schedule: string | null; now?: Date };

export type Item = {
	month: number;
	file: string;
	filename: string;
	title: string;
	bytes: Buffer;
	checksum: string;
	mime: string;
	ext: string;
	width: number;
	height: number;
};

const quote = (value: string | number | null) => (value === null ? "NULL" : typeof value === "number" ? String(value) : `'${value.replace(/'/g, "''")}'`);
const baseName = (filename: string) => filename.replace(/\.[A-Za-z0-9]{1,5}$/, "");
export const fileKey = (id: string, filename: string, ext: string) => `cms/${id}/v1/${slugify(baseName(filename), 60) || "anh"}.${ext}`;

// ------------------------------------------------------------------ nguồn
/** quoteTitle theo tên tệp ảnh, đọc từ schedule-data.ts bằng mã (không nạp mô-đun): mỗi khối tháng có quoteImg và có thể có quoteTitle. */
export function scheduleTitles(source: string): Map<string, string> {
	const found = new Map<string, string>();
	for (const block of source.split(/"month"\s*:/).slice(1)) {
		const img = /"quoteImg"\s*:\s*"([^"]+)"/.exec(block)?.[1];
		const title = /"quoteTitle"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(block)?.[1];
		if (img && title?.trim()) found.set(basename(img), JSON.parse(`"${title}"`) as string);
	}
	return found;
}

export function titleFor(month: number, filename: string, fromSchedule: Map<string, string>): string {
	const scheduled = fromSchedule.get(filename);
	if (scheduled) return scheduled;
	if (TITLES[month]) return TITLES[month];
	const words = baseName(filename).replace(/^thang-\d+-?/, "").replace(/-+/g, " ").trim();
	return words ? words.charAt(0).toUpperCase() + words.slice(1) : filename;
}

export function loadItems(src: string, schedule: string | null): { items: Item[]; problems: string[] } {
	const problems: string[] = [];
	const names = readdirSync(src).filter((name) => /^thang-\d{2}-.+\.webp$/i.test(name)).sort();
	const fromSchedule = schedule ? scheduleTitles(readFileSync(schedule, "utf8")) : new Map<string, string>();
	const items: Item[] = [];
	for (const name of names) {
		const month = Number(/^thang-(\d{2})-/.exec(name)?.[1]);
		const file = join(src, name);
		const bytes = readFileSync(file);
		if (month < 1 || month > 12) problems.push(`${name}: tháng ${month} không hợp lệ.`);
		if (bytes.length > MAX_IMAGE_BYTES) problems.push(`${name}: lớn hơn 15 MB.`);
		const kind = sniffImage(new Uint8Array(bytes));
		if (!kind) {
			problems.push(`${name}: không đọc được như ảnh JPEG/PNG/WebP/GIF.`);
			continue;
		}
		items.push({ month, file, filename: name, title: titleFor(month, name, fromSchedule), bytes, checksum: createHash("sha256").update(bytes).digest("hex"), mime: kind.mime, ext: kind.ext, width: kind.width, height: kind.height });
	}
	if (new Set(items.map((item) => item.month)).size !== items.length) problems.push("Có hai tệp cùng một tháng.");
	return { items, problems };
}

/** Bỏ ảnh trùng byte: giữ tháng đứng trước, trả về cả những tháng bị gộp. */
export function dedupe(items: Item[]): { kept: Item[]; merged: { month: number; into: number }[] } {
	const byChecksum = new Map<string, Item>();
	const kept: Item[] = [];
	const merged: { month: number; into: number }[] = [];
	for (const item of [...items].sort((a, b) => a.month - b.month)) {
		const first = byChecksum.get(item.checksum);
		if (first) merged.push({ month: item.month, into: first.month });
		else {
			byChecksum.set(item.checksum, item);
			kept.push(item);
		}
	}
	return { kept, merged };
}

// ------------------------------------------------------------------ kiểm và ghi
type QuoteRow = { id: string; mediaId: string };
type Existing = {
	/** media của thư viện có cùng checksum (dùng lại), hoặc null: sẽ tạo mới */
	mediaId: string | null;
	/** dòng quote_image của ảnh này (theo id quote-<tháng>, hoặc theo media), hoặc null: sẽ tạo */
	quote: QuoteRow | null;
	/** dòng quote_image đang trỏ tới media cũ (nhập từ web cũ, chỉ có url tĩnh, không nằm trong thư viện): sẽ chuyển sang media mới, giữ id và tiêu đề */
	adopts: boolean;
	usage: boolean;
};

const stemOf = (name: string) => baseName(name.split("/").pop() ?? name).toLowerCase();

function inspect(io: Io, item: Item): { state: Existing; problem?: string } {
	const id = `quote-${item.month}`;
	const media = io.read(`SELECT id FROM media WHERE checksum = ${quote(item.checksum)} AND deleted_at IS NULL ORDER BY created_at, id LIMIT 1`)[0];
	const mediaId = media ? String(media.id) : null;
	const byId = io.read(`SELECT id, media_id FROM quote_image WHERE id = ${quote(id)}`)[0];
	const byMedia = mediaId ? io.read(`SELECT id, media_id FROM quote_image WHERE media_id = ${quote(mediaId)} ORDER BY position, id LIMIT 1`)[0] : undefined;
	const row = byId ?? byMedia;
	const quoteRow: QuoteRow | null = row ? { id: String(row.id), mediaId: String(row.media_id) } : null;
	let adopts = false;
	if (byId && String(byId.media_id) !== mediaId) {
		// Dòng đã có trỏ tới một media khác: chỉ chuyển được nếu đó là ảnh cũ của đúng tháng này (cùng tên tệp, chưa vào thư viện R2).
		const old = io.read(`SELECT id, r2_key, url, filename, deleted_at FROM media WHERE id = ${quote(String(byId.media_id))}`)[0];
		const same = old && !old.deleted_at && !old.r2_key && old.url && stemOf(String(old.filename || old.url)) === stemOf(item.filename);
		if (!same) return { state: { mediaId, quote: quoteRow, adopts: false, usage: false }, problem: `${id}: đã có dòng quote_image trỏ tới ảnh ${String(byId.media_id)} không phải ảnh cũ của ${item.filename} (hoặc đã nằm trong thư viện/đã xóa). Dừng để người xem xét.` };
		adopts = true;
	}
	const usage = quoteRow && mediaId && !adopts ? io.read(`SELECT 1 AS yes FROM media_usage WHERE media_id = ${quote(mediaId)} AND entity_type = 'quote_image' AND entity_id = ${quote(quoteRow.id)} AND field = ${quote(USAGE_FIELD)}`).length > 0 : false;
	return { state: { mediaId, quote: quoteRow, adopts, usage } };
}

const isDone = (state: Existing) => Boolean(state.quote && state.mediaId && !state.adopts && state.usage);

function auditSql(action: string, entityType: string, entityId: string, before: unknown, after: unknown, at: string): string {
	return `INSERT INTO audit_log (user_id, user_email, action, entity_type, entity_id, data_before, data_after, ip, user_agent, request_id, created_at) VALUES (NULL, ${quote(ACTOR)}, ${quote(action)}, ${quote(entityType)}, ${quote(entityId)}, ${before === undefined ? "NULL" : quote(JSON.stringify(before))}, ${quote(JSON.stringify(after))}, '', ${quote(USER_AGENT)}, '', ${quote(at)})`;
}

export function statements(item: Item, position: number, mediaId: string, createMedia: boolean, key: string, folderId: string | null, at: string, state: Existing): string[] {
	const out: string[] = [];
	if (createMedia) {
		out.push(
			`INSERT INTO media (id, r2_key, folder, filename, mime, width, height, size_bytes, alt, caption, uploaded_by, created_at, folder_id, title, version, original_filename, checksum, updated_at, updated_by) VALUES (${quote(mediaId)}, ${quote(key)}, '', ${quote(`${slugify(baseName(item.filename), 60) || "anh"}.${item.ext}`)}, ${quote(item.mime)}, ${item.width}, ${item.height}, ${item.bytes.length}, ${quote(item.title)}, '', NULL, ${quote(at)}, ${quote(folderId)}, ${quote(item.title)}, 1, ${quote(item.filename)}, ${quote(item.checksum)}, ${quote(at)}, NULL)`,
			auditSql("media.upload", "media", mediaId, undefined, { filename: item.filename, size: item.bytes.length, width: item.width, height: item.height, folderId }, at),
		);
	}
	const id = state.quote?.id ?? `quote-${item.month}`;
	const usage = [
		`DELETE FROM media_usage WHERE entity_type = 'quote_image' AND entity_id = ${quote(id)}`,
		`INSERT OR IGNORE INTO media_usage (media_id, entity_type, entity_id, field) VALUES (${quote(mediaId)}, 'quote_image', ${quote(id)}, ${quote(USAGE_FIELD)})`,
	];
	if (!state.quote) {
		out.push(`INSERT INTO quote_image (id, title, media_id, position) VALUES (${quote(id)}, ${quote(item.title)}, ${quote(mediaId)}, ${position})`, ...usage, auditSql("quote_image.create", "quote_image", id, undefined, { title: item.title, mediaId, position }, at));
	} else if (state.quote.mediaId !== mediaId) {
		// Giữ id, tiêu đề và vị trí; chỉ đổi ảnh. Dòng media cũ (url tĩnh) không bị xóa.
		out.push(`UPDATE quote_image SET media_id = ${quote(mediaId)} WHERE id = ${quote(id)}`, ...usage, auditSql("quote_image.update", "quote_image", id, { mediaId: state.quote.mediaId }, { mediaId }, at));
	} else {
		out.push(usage[1]);
	}
	return out;
}

function counts(io: Io) {
	const one = (sql: string) => Number(io.read(sql)[0]?.n ?? 0);
	return {
		media: one("SELECT COUNT(*) AS n FROM media"),
		mediaLive: one("SELECT COUNT(*) AS n FROM media WHERE deleted_at IS NULL"),
		quote_image: one("SELECT COUNT(*) AS n FROM quote_image"),
		media_usage: one("SELECT COUNT(*) AS n FROM media_usage WHERE entity_type = 'quote_image'"),
		audit_log: one("SELECT COUNT(*) AS n FROM audit_log"),
	};
}
const showCounts = (c: ReturnType<typeof counts>) => `media ${c.media} (chưa xóa ${c.mediaLive}), quote_image ${c.quote_image}, media_usage của quote_image ${c.media_usage}, audit_log ${c.audit_log}`;

/** Trả mã thoát: 0 xong, 2 có vấn đề khi kiểm, 4 lỗi đưa ảnh lên kho, 5 lỗi ghi DB, 6 kiểm lại sau khi ghi lệch. */
export function runImport(opts: Options, io: Io, log: (line: string) => void = console.log, fail: (line: string) => void = console.error): number {
	const { items, problems } = loadItems(opts.src, opts.schedule);
	if (items.length !== 12) problems.push(`Cần đúng 12 ảnh thang-NN-*.webp trong ${opts.src}, thấy ${items.length}.`);
	if (opts.folderId && io.read(`SELECT 1 AS yes FROM media_folder WHERE id = ${quote(opts.folderId)}`).length === 0) problems.push(`Thư mục media ${opts.folderId} không tồn tại.`);
	const { kept, merged } = dedupe(items);
	const plan = kept.map((item, position) => ({ item, position, ...inspect(io, item) }));
	for (const entry of plan) if (entry.problem) problems.push(entry.problem);

	const before = counts(io);
	log(`TRƯỚC: ${showCounts(before)}`);
	log(`\nNguồn ${opts.src}: ${items.length} tệp, ${kept.length} ảnh khác nhau.`);
	for (const m of merged) log(`  tháng ${String(m.month).padStart(2, "0")} trùng byte với tháng ${String(m.into).padStart(2, "0")}: gộp, không tạo thêm media hay quote_image.`);
	for (const { item, position, state } of plan) {
		const tag = isDone(state) ? "đã có" : state.adopts ? "dòng cũ dùng ảnh tĩnh: chuyển sang ảnh trong thư viện" : state.mediaId ? "đã có media, bổ sung dòng/usage" : "mới";
		log(`  ${position}. quote-${item.month}  ${item.filename}  ${item.width}x${item.height}  ${item.bytes.length} B  "${item.title}"  [${tag}]`);
	}
	const planned = new Set(plan.map((entry) => `quote-${entry.item.month}`));
	for (const row of io.read("SELECT q.id, q.title, m.url, m.r2_key FROM quote_image q LEFT JOIN media m ON m.id = q.media_id ORDER BY q.position, q.id")) {
		if (!planned.has(String(row.id))) log(`  (không đụng tới) ${String(row.id)} "${String(row.title)}" -> ${String(row.r2_key ?? row.url ?? "?")}${merged.some((m) => `quote-${m.month}` === String(row.id)) ? "  [tháng này trùng byte với ảnh khác, giữ nguyên dòng cũ]" : ""}`);
	}
	if (problems.length) {
		fail(`\nDỪNG, ${problems.length} vấn đề:\n- ${problems.join("\n- ")}`);
		return 2;
	}
	const todo = plan.filter((entry) => !isDone(entry.state));
	log(`\nKiểm xong: ${todo.length} ảnh cần làm, ${plan.length - todo.length} đã có.`);
	if (!opts.apply) {
		for (const { item, state } of todo) {
			if (!state.mediaId) log(`  sẽ đưa lên kho: ${R2_PREFIX}${fileKey("media-<mã mới>", item.filename, item.ext)} (${item.bytes.length} B, ${item.mime})`);
			log(`  sẽ ghi: ${state.mediaId ? "" : "media + "}${state.quote ? (state.adopts ? `đổi media_id của ${state.quote.id} (giữ tiêu đề, vị trí) + ` : "") : "quote_image quote-" + item.month + " + "}media_usage + nhật ký`);
		}
		log("Chế độ chỉ đọc: chưa ghi gì. Thêm --apply để ghi.");
		return 0;
	}

	let created = 0;
	for (const { item, position, state } of plan) {
		if (isDone(state)) {
			log(`đã có: quote-${item.month} (${item.filename})`);
			continue;
		}
		const now = opts.now ?? new Date();
		const at = now.toISOString();
		const createMedia = !state.mediaId;
		const mediaId = state.mediaId ?? newId("media", now.getTime());
		const key = fileKey(mediaId, item.filename, item.ext);
		if (createMedia) {
			try {
				io.put(`${R2_PREFIX}${key}`, item.file, item.mime);
			} catch (error) {
				fail(`DỪNG: đưa ${item.filename} lên kho lỗi: ${error instanceof Error ? error.message : String(error)}. Chưa ghi DB cho ảnh này; các ảnh trước đó đã xong, chạy lại để làm tiếp.`);
				return 4;
			}
		}
		try {
			io.write(statements(item, position, mediaId, createMedia, key, opts.folderId, at, state));
		} catch (error) {
			fail(`DỪNG: ghi DB cho ${item.filename} lỗi: ${error instanceof Error ? error.message : String(error)}`);
			if (createMedia) fail(`Tệp đã lên kho nhưng DB chưa ghi (hoặc ghi dở): kiểm lại bằng cách chạy lại script (nó nhận ra media theo checksum). Nếu cần dọn tệp: ${io.cleanupHint(`${R2_PREFIX}${key}`)}`);
			return 5;
		}
		created++;
		log(`đã ghi: quote-${item.month} (${item.filename})${createMedia ? `, media ${mediaId}` : ", dùng lại media có sẵn"}`);
	}

	const after = counts(io);
	log(`\nSAU: ${showCounts(after)}`);
	const bad: string[] = [];
	for (const { item } of plan) {
		const id = `quote-${item.month}`;
		const row = io.read(`SELECT q.id, m.r2_key, (SELECT COUNT(*) FROM media_usage u WHERE u.media_id = m.id AND u.entity_type = 'quote_image' AND u.entity_id = q.id AND u.field = ${quote(USAGE_FIELD)}) AS used, (SELECT COUNT(*) FROM media_usage u WHERE u.entity_type = 'quote_image' AND u.entity_id = q.id) AS all_used FROM quote_image q JOIN media m ON m.id = q.media_id WHERE m.checksum = ${quote(item.checksum)} AND m.deleted_at IS NULL ORDER BY (q.id = ${quote(id)}) DESC LIMIT 1`)[0];
		if (!row) bad.push(`${id}: không thấy dòng quote_image nối được với media có checksum của ${item.filename}.`);
		else if (!String(row.r2_key).startsWith("cms/") || Number(row.used) !== 1 || Number(row.all_used) !== 1) bad.push(`${id}: khóa R2 hoặc media_usage không đúng.`);
	}
	if (bad.length) {
		fail(`SAU KHI GHI, kiểm lại thấy lệch:\n- ${bad.join("\n- ")}`);
		return 6;
	}
	log(`Xong: ghi ${created} ảnh, kiểm lại đúng cả ${plan.length} ảnh. (Chưa tạo biến thể @640: dùng scripts/media-variants.mjs riêng.)`);
	return 0;
}

// ------------------------------------------------------------------ vận chuyển
export function sqliteIo(dbFile: string, r2Dir: string): Io {
	const db = new DatabaseSync(dbFile);
	db.exec("PRAGMA foreign_keys = ON");
	return {
		read: (sql) => db.prepare(sql).all() as Row[],
		write: (list) => {
			db.exec("BEGIN");
			try {
				for (const statement of list) db.exec(statement);
				db.exec("COMMIT");
			} catch (error) {
				db.exec("ROLLBACK");
				throw error;
			}
		},
		put: (key, file) => {
			const target = join(r2Dir, key);
			mkdirSync(dirname(target), { recursive: true });
			copyFileSync(file, target);
		},
		cleanupHint: (key) => `xóa tệp ${join(r2Dir, key)}`,
	};
}

function cfRun(args: string[]) {
	// Không qua shell: SQL và khóa có dấu nháy, khoảng trắng.
	return spawnSync(process.execPath, [CF_BIN, ...args, "--profile", "tlhp"], { env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: ACCOUNT }, encoding: "utf8", maxBuffer: 20 * 1024 * 1024 });
}

export function remoteIo(): Io {
	const sql = (text: string): Row[] => {
		const run = cfRun(["d1", "raw", D1_ID, "--sql", text]);
		const out = `${run.stdout ?? ""}`;
		const start = out.indexOf("[");
		if (run.status !== 0 || start < 0) throw new Error(`cf d1 raw lỗi: ${(run.stderr || out).slice(0, 600)}`);
		const parsed = JSON.parse(out.slice(start)) as { results?: { columns?: string[]; rows?: unknown[][] }; success?: boolean }[];
		for (const part of parsed) if (part.success === false) throw new Error(`D1 báo lỗi: ${out.slice(0, 600)}`);
		const last = parsed[parsed.length - 1]?.results;
		const columns = last?.columns ?? [];
		return (last?.rows ?? []).map((row) => Object.fromEntries(columns.map((name, i) => [name, row[i]])));
	};
	return {
		read: sql,
		write: (list) => void sql(list.join(";\n")),
		put: (key, file, mime) => {
			const run = cfRun(["r2", "objects", "put", key, "--bucket-name", BUCKET, "--file", file, "--content-type", mime]);
			if (run.status !== 0) throw new Error(`cf r2 objects put lỗi: ${(run.stderr || run.stdout || "").slice(0, 400)}`);
		},
		cleanupHint: (key) => `node node_modules/cf/bin/cf r2 objects delete ${key} --bucket-name ${BUCKET} --profile tlhp`,
	};
}

function main() {
	const args = process.argv.slice(2);
	const arg = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
	const remote = args.includes("--remote");
	const dbFile = arg("db");
	const src = arg("src");
	if (remote === Boolean(dbFile) || !src) {
		console.error("Cần --src=<thư mục ảnh> và đúng một trong: --remote (D1+R2 thật) hoặc --db=<tệp.sqlite>.");
		process.exit(1);
	}
	let r2Dir = arg("r2-dir");
	if (dbFile && !r2Dir) r2Dir = mkdtempSync(join(tmpdir(), "nhap-slide-r2-"));
	if (dbFile && !statSync(dbFile, { throwIfNoEntry: false })) {
		console.error(`Không thấy tệp ${dbFile}.`);
		process.exit(1);
	}
	const apply = args.includes("--apply");
	console.log(`Đích: ${dbFile ? `tệp ${dbFile}, kho giả ${resolve(r2Dir!)}` : "D1 + R2 THẬT (chỉ đọc cho tới khi có --apply)"}`);
	const code = runImport({ src: resolve(src), apply, folderId: arg("folder") ?? null, schedule: arg("schedule") ? resolve(arg("schedule")!) : null }, dbFile ? sqliteIo(dbFile, r2Dir!) : remoteIo());
	process.exit(code);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
