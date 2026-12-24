// Album pictures that point at a resized WordPress copy ("1-3-668x444.jpg") are pointed at their original ("1-3.jpg").
// docs/van-hanh/anh.md, "Trỏ ảnh về bản gốc". D1 is only ever READ; `sql` writes files that a person applies.
// `copy` is the one command that writes to R2, and only new keys.
//
//   npx tsx scripts/media-originals.ts plan  --out=<dir> [--post=<id>] [--limit=N] [--rows=<media.json> [--albums=<album_item.json>]] [--check-source=N]
//   npx tsx scripts/media-originals.ts copy  --missing=<dir>/missing-in-r2.json --manifest=<copy.jsonl> [--limit=N] [--concurrency=3] [--dry-run]
//   npx tsx scripts/media-originals.ts sql   --plan=<dir>/plan.json --manifest=<a.jsonl>[,<b.jsonl>] --out=<dir> [--batch-size=250]
//   npx tsx scripts/media-originals.ts check [--max=N] [--max-missing=N] [--post=<id>] [--rows=<media.json>]
//
// Order of work, never another: plan, copy, plan again, variants (media-variants.mjs --keys-file), sql, apply, check. A row switched before
// its variants exist makes every tile download the 200-400 KB original.
//
// plan   writes plan.json, keys.txt (originals that are in R2: the --keys-file) and missing-in-r2.json (originals R2 lacks, with the
//        B2 / WordPress address the site falls back to). --check-source=N asks that address (HEAD) for at most N of the missing ones.
// copy   B2 -> R2 for the originals of missing-in-r2.json, stored the way media-copy.ts stores a picture (no EXIF, longest side 2560). Never
//        overwrites; checks the picture before the put and the stored object after it. Run it again to go on where it stopped. The keys it
//        put are appended to <manifest>.rollback-keys.txt before each put. Exit code 1 when any picture failed.
// sql    writes apply-NNN.json and rollback-NNN.json (arrays of { sql }, values inside the SQL as `import --batches` does, because D1 takes
//        100 bound values a statement) and skipped.json (every row left alone, with the reason).
// check  exit code 1 when more than --max rows (default 0) still point at a resized copy whose original is in R2, or more than --max-missing
//        rows have an original that R2 lacks (not judged unless given). Exit code 2: the audit itself failed.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import sharp from "sharp";
import { hasVariants, MEDIA_BASE, mediaSource, mediaUrl } from "../src/libs/content/media";
import { clean, contentTypeOf, download, putFile } from "./media-copy";

const D1_ID = "dfee6bc6-9acf-4fcf-b25c-3ca1535c689a";
const ACCOUNT = "b91a395bd9b7ab86ef4cba41d1d828ae";
const BUCKET = "tlhp-media";
const CF_BIN = process.env.CF_BIN ?? fileURLToPath(new URL("../node_modules/cf/bin/cf", import.meta.url));
const ACTOR = "script trỏ ảnh về bản gốc";
/** How far the shape of the original may be from the shape in the suffix: past it the resized copy is a crop, or another picture. */
export const RATIO_TOLERANCE = 0.02;

export type Row = Record<string, unknown>;
export type MediaRow = {
	id: string;
	r2_key: string | null;
	url: string | null;
	filename: string;
	width: number | null;
	height: number | null;
	size_bytes: number | null;
	checksum: string | null;
};
export type AlbumItem = { album_id: string; position: number; media_id: string };
/** An object of the bucket, as far as this script needs it. */
export type Stored = { size: number; etag: string };
export type Listing = Map<string, Stored>;

/** A media row on a resized copy. `column` holds the address (`r2_key`, or `url` for a WordPress upload); `candidates` are the possible originals. */
type Resized = { row: MediaRow; column: "r2_key" | "url"; from: string; w: number; h: number; candidates: { to: string; object: string }[] };
export type Planned = { row: MediaRow; column: "r2_key" | "url"; from: string; to: string; object: string; etag: string; bytes: number; w: number; h: number };
export type Missing = { id: string; from: string; object: string; source: string | null; inSource?: boolean };
export type Skipped = { id: string; from: string; reason: string };
export type Shared = { to: string; ids: string[] };
export type AlbumTwin = { albumId: string; to: string; positions: number[]; ids: string[] };
export type Plan = { createdAt: string; scope: string; scanned: number; rows: Planned[]; missing: Missing[]; skipped: Skipped[]; shared: Shared[]; albumTwins: AlbumTwin[] };

// ---------------------------------------------------------------- names

const SUFFIX = /-(\d{2,5})x(\d{2,5})(\.(?:jpe?g|jfif|png|webp|gif|JPE?G|JFIF|PNG|WEBP|GIF))$/; // WordPress writes a small x

/** "a-668x444.jpg" -> its size and the names the original can have; WordPress renames an upload over 2560 px to "a-scaled.jpg" and cuts the copies from "a". */
export function parseResized(address: string): { w: number; h: number; originals: string[] } | null {
	const match = SUFFIX.exec(address);
	if (!match || match.index === 0 || address[match.index - 1] === "/") return null;
	const stem = address.slice(0, match.index);
	return { w: Number(match[1]), h: Number(match[2]), originals: [`${stem}${match[3]}`, `${stem}-scaled${match[3]}`] };
}

/** The key in the R2 bucket behind a row's address, as the /anh-goc/ route reads it (keys are stored percent-encoded in D1, plain in R2). `null`: not ours. */
export function objectKey(column: "r2_key" | "url", value: string): string | null {
	const path = column === "r2_key" ? `${MEDIA_BASE}/${value}` : mediaUrl(value);
	if (!path?.startsWith("/anh-goc/")) return null;
	const raw = path.slice("/anh-goc/".length);
	try {
		return raw.split("/").map(decodeURIComponent).join("/");
	} catch {
		return raw;
	}
}

const sourceOf = (object: string): string | null => {
	const [bucket, ...key] = object.split("/");
	return mediaSource(bucket, key)?.origin ?? null;
};
const baseOf = (address: string) => address.slice(address.lastIndexOf("/") + 1);
const folderOf = (object: string) => object.slice(0, object.lastIndexOf("/") + 1);

/** Splits rows into the ones on a resized copy of a picture of ours, the ones left alone with a reason, and (not returned) all others. */
export function findResized(rows: MediaRow[]): { resized: Resized[]; skipped: Skipped[] } {
	const resized: Resized[] = [];
	const skipped: Skipped[] = [];
	for (const row of rows) {
		const column = row.r2_key ? "r2_key" : "url";
		const from = row[column] ?? "";
		const parsed = parseResized(from);
		if (!parsed) continue;
		const skip = (reason: string) => skipped.push({ id: row.id, from, reason });
		// The library names files itself: "…-1200x800.webp" under cms/ is what the editor called the picture, not a WordPress copy.
		if (from.startsWith("cms/")) {
			skip("library upload (cms/), not a WordPress copy");
			continue;
		}
		const candidates = parsed.originals.flatMap((to) => {
			const object = objectKey(column, to);
			return object ? [{ to, object }] : [];
		});
		if (!candidates.length) skip("address on another host");
		else if (/\.gif$/i.test(from)) skip("gif: has no variants");
		else if (!hasVariants(candidates[0].object)) skip("outside VARIANT_PREFIXES: the site would send the original itself");
		else resized.push({ row, column, from, w: parsed.w, h: parsed.h, candidates });
	}
	return { resized, skipped };
}

/** The folders to list to know which originals exist: a few hundred listings instead of one call per key. */
export const foldersOf = (resized: Resized[]): string[] => [...new Set(resized.flatMap((item) => item.candidates.map((c) => folderOf(c.object))))].sort();

export function buildPlan(rows: MediaRow[], listing: Listing, albums: AlbumItem[], scope: string, now = new Date()): Plan {
	const { resized, skipped } = findResized(rows);
	const planned: Planned[] = [];
	const missing: Missing[] = [];
	for (const { row, column, from, w, h, candidates } of resized) {
		const found = candidates.find((c) => listing.has(c.object));
		if (!found) {
			missing.push({ id: row.id, from, object: candidates[0].object, source: sourceOf(candidates[0].object) });
			continue;
		}
		const stored = listing.get(found.object)!;
		planned.push({ row, column, from, to: found.to, object: found.object, etag: stored.etag, bytes: stored.size, w, h });
	}

	// Rows that end on the same file: resized twice in two sizes, or a row that is on the original already.
	const target = new Map(planned.map((p) => [p.row.id, p.object]));
	const users = new Map<string, string[]>();
	for (const row of rows) {
		const column = row.r2_key ? "r2_key" : "url";
		const object = target.get(row.id) ?? objectKey(column, row[column] ?? "");
		if (object) users.set(object, [...(users.get(object) ?? []), row.id]);
	}
	const shared = [...new Set(target.values())].flatMap((to) => (users.get(to)!.length > 1 ? [{ to, ids: users.get(to)! }] : []));

	const sharedObject = new Map(shared.flatMap(({ to, ids }) => ids.map((id) => [id, to] as const)));
	const inAlbum = new Map<string, AlbumTwin>();
	for (const item of albums) {
		const to = sharedObject.get(item.media_id);
		if (!to) continue;
		const key = `${item.album_id}\n${to}`;
		const twin = inAlbum.get(key) ?? { albumId: item.album_id, to, positions: [], ids: [] };
		twin.positions.push(item.position);
		twin.ids.push(item.media_id);
		inAlbum.set(key, twin);
	}
	// The same row twice in an album is how the editors left it, not something the switch does.
	const albumTwins = [...inAlbum.values()].filter((twin) => new Set(twin.ids).size > 1);
	return { createdAt: now.toISOString(), scope, scanned: rows.length, rows: planned, missing, skipped, shared, albumTwins };
}

export const keysOf = (plan: Plan): string[] => [...new Set(plan.rows.map((row) => row.object))].sort();

// ---------------------------------------------------------------- the manifest of media-variants.mjs

export type Built = { W: number; H: number; bytes: number; etag: string; variants: number; failed: boolean };

/** What the variant runs say about each original. Lines are in time order: a new run of a picture ("image") starts its record again. */
export function readManifests(texts: string[]): Map<string, Built> {
	const built = new Map<string, Built>();
	for (const text of texts) {
		for (const line of text.split(/\r?\n/)) {
			if (!line.trim()) continue;
			let record: Row;
			try {
				record = JSON.parse(line) as Row;
			} catch {
				continue; // a run that was cut off leaves half a line; the picture then lacks what that line said
			}
			const key = String(record.key ?? "");
			if (record.type === "image") {
				built.set(key, { W: Number(record.W), H: Number(record.H), bytes: Number(record.bytes), etag: String(record.etag ?? ""), variants: 0, failed: false });
				continue;
			}
			const entry = built.get(key);
			if (!entry) continue;
			if (record.type === "error") entry.failed = true;
			// "would-write" (a dry run), "gate" and "bigger" leave nothing in the bucket.
			else if (record.type === "variant" && (record.status === "written" || record.status === "exists")) entry.variants++;
		}
	}
	return built;
}

/** Why a planned row must not be switched, or `null` when every condition holds. */
export function refusal(item: Planned, built: Built | undefined): string | null {
	if (!built) return "no manifest line: the variants have not been made";
	if (!(built.W > 0 && built.H > 0 && built.bytes > 0)) return "size of the original unknown";
	if (built.etag !== item.etag) return "the manifest is about another file (etag differs from R2): local run, or the original changed";
	if (built.failed) return "the variant run failed part-way: run it again";
	if (built.variants < 1) return "no variant was written";
	if (built.W <= item.w || built.H <= item.h) return `original ${built.W}x${built.H} is not larger than ${item.w}x${item.h}`;
	const off = Math.abs(built.W / built.H / (item.w / item.h) - 1);
	if (off > RATIO_TOLERANCE) return `shape differs by ${(off * 100).toFixed(1)}%: original ${built.W}x${built.H}, copy ${item.w}x${item.h} (a crop, or another picture)`;
	return null;
}

// ---------------------------------------------------------------- SQL

const quote = (value: string | number | null) => (value === null ? "NULL" : typeof value === "number" ? String(value) : `'${value.replace(/'/g, "''")}'`);

/**
 * The statement that switches a row and the one that puts it back. Both only touch a row that still holds the address they expect, so running
 * them again, or after an editor replaced the picture, changes nothing.
 *  - id, version, updated_at, updated_by stay: no form of the admin checks a media row's version or time, the new address is its own cache
 *    key, and an editor's name must not stand beside a time that is not theirs. The change is in audit_log instead.
 *  - filename follows the key, as it does when the admin replaces a file, unless somebody gave the row another name.
 *  - size_bytes is the original's; checksum belonged to the resized file, and a stale one would call a new upload a duplicate.
 */
export function switchStatements(item: Planned, built: Built): { apply: string; rollback: string } {
	const { row, column, from, to } = item;
	const filename = row.filename === baseOf(from) ? baseOf(to) : row.filename;
	const update = (address: string, name: string, width: number | null, height: number | null, bytes: number | null, checksum: string | null, expected: string) =>
		`UPDATE media SET ${column} = ${quote(address)}, filename = ${quote(name)}, width = ${quote(width)}, height = ${quote(height)}, size_bytes = ${quote(bytes)}, checksum = ${quote(checksum)} WHERE id = ${quote(row.id)} AND ${column} = ${quote(expected)}`;
	return {
		apply: update(to, filename, built.W, built.H, built.bytes, null, from),
		rollback: update(from, row.filename, row.width, row.height, row.size_bytes, row.checksum, to),
	};
}

/** One line of the activity log per batch and direction; the request id keeps a second run of the file from adding another. */
function auditSql(action: string, tag: string, count: number, at: string): string {
	return `INSERT INTO audit_log (user_id, user_email, action, entity_type, entity_id, data_before, data_after, ip, user_agent, request_id, created_at) SELECT NULL, ${quote(ACTOR)}, ${quote(action)}, 'media', ${quote(tag)}, NULL, ${quote(JSON.stringify({ count }))}, '', 'scripts/media-originals.ts', ${quote(`${action}:${tag}`)}, ${quote(at)} WHERE NOT EXISTS (SELECT 1 FROM audit_log WHERE request_id = ${quote(`${action}:${tag}`)})`;
}

export type Batch = { sql: string }[];

export function buildBatches(plan: Plan, built: Map<string, Built>, batchSize: number, now = new Date()): { apply: Batch[]; rollback: Batch[]; switched: Planned[]; skipped: Skipped[] } {
	const switched: Planned[] = [];
	const skipped: Skipped[] = [...plan.skipped, ...plan.missing.map((m) => ({ id: m.id, from: m.from, reason: "original not in R2" }))];
	for (const item of plan.rows) {
		const reason = refusal(item, built.get(item.object));
		if (reason) skipped.push({ id: item.row.id, from: item.from, reason });
		else switched.push(item);
	}
	const at = now.toISOString();
	const apply: Batch[] = [];
	const rollback: Batch[] = [];
	for (let start = 0; start < switched.length; start += batchSize) {
		const chunk = switched.slice(start, start + batchSize);
		const pairs = chunk.map((item) => switchStatements(item, built.get(item.object)!));
		const tag = `${at}#${apply.length + 1}`;
		apply.push([...pairs.map((pair) => ({ sql: pair.apply })), { sql: auditSql("media.use_original", tag, chunk.length, at) }]);
		rollback.push([...pairs.map((pair) => ({ sql: pair.rollback })), { sql: auditSql("media.use_original_rollback", tag, chunk.length, at) }]);
	}
	return { apply, rollback, switched, skipped };
}

// ---------------------------------------------------------------- input

/** Rows of a JSON file: a plain array of objects, or what `cf d1 raw` / `cf d1 query` print. */
export function parseRows(text: string): Row[] {
	const start = text.indexOf("[");
	if (start < 0) throw new Error(`no JSON array in: ${text.slice(0, 200)}`);
	const data = JSON.parse(text.slice(start)) as Row[];
	if (!data.length || !("results" in data[0])) return data;
	return data.flatMap((part) => {
		if (part.success === false) throw new Error(`D1 answered with an error: ${JSON.stringify(part).slice(0, 300)}`);
		const results = part.results as Row[] | { columns: string[]; rows: unknown[][] };
		if (Array.isArray(results)) return results;
		return results.rows.map((row) => Object.fromEntries(results.columns.map((name, i) => [name, row[i]])));
	});
}

const run = promisify(execFile);

async function cf(argv: string[]): Promise<string> {
	for (let attempt = 0; ; attempt++) {
		try {
			// Run by node itself, without a shell: SQL and keys carry quotes, spaces and %.
			const { stdout } = await run(process.execPath, [CF_BIN, ...argv, "--profile", "tlhp"], { env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: ACCOUNT }, maxBuffer: 256 * 1024 * 1024, windowsHide: true });
			return stdout;
		} catch (error) {
			const { stderr, message } = error as { stderr?: string; message?: string };
			if (attempt >= 3) throw new Error(`cf ${argv.slice(0, 3).join(" ")}: ${String(stderr || message).replace(/\s+/g, " ").slice(0, 300)}`, { cause: error });
			await new Promise((done) => setTimeout(done, 2000 * (attempt + 1)));
		}
	}
}

/** Reads D1. The only statements this script ever sends are SELECTs. */
async function select(sql: string): Promise<Row[]> {
	if (!/^SELECT\b/.test(sql) || sql.includes(";")) throw new Error("only a single SELECT may be sent");
	return parseRows(await cf(["d1", "raw", D1_ID, "--sql", sql]));
}

async function selectAll(columns: string, from: string, where: string, key: string): Promise<Row[]> {
	const size = 5000;
	const all: Row[] = [];
	for (;;) {
		const page = await select(`SELECT ${key} AS page_key, ${columns} FROM ${from} WHERE ${where}${all.length ? ` AND ${key} > ${quote(all[all.length - 1].page_key as string | number)}` : ""} ORDER BY ${key} LIMIT ${size}`);
		all.push(...page);
		if (page.length < size) return all;
	}
}

const MEDIA_COLUMNS = "m.id, m.r2_key, m.url, m.filename, m.width, m.height, m.size_bytes, m.checksum";

async function fetchMedia(post: string | undefined): Promise<MediaRow[]> {
	if (post && !/^[\w:-]+$/.test(post)) throw new Error(`--post: not an id: ${post}`);
	// The post's album, and the pictures at its head (list tile, banner, share picture).
	const where = post
		? `m.deleted_at IS NULL AND (m.id IN (SELECT ai.media_id FROM post p JOIN album_item ai ON ai.album_id = p.album_id WHERE p.id = ${quote(post)}) OR EXISTS (SELECT 1 FROM post p WHERE p.id = ${quote(post)} AND m.id IN (p.thumbnail_media_id, p.banner_media_id, p.og_media_id)))`
		: "m.deleted_at IS NULL";
	return (await selectAll(MEDIA_COLUMNS, "media m", where, "m.id")) as MediaRow[];
}

async function pool<T>(items: T[], limit: number, task: (item: T) => Promise<void>): Promise<void> {
	let next = 0;
	await Promise.all(
		Array.from({ length: Math.min(limit, items.length) }, async () => {
			while (next < items.length) await task(items[next++]);
		}),
	);
}

/** Every original (no "@" variants) under the folders. Asks until an empty page: R2 may give a short page before the end, and may
 *  hand the last keys out again for ever (seen on 24/12/2026): a page with nothing new ends the folder. */
export async function listFolders(folders: string[], page: (folder: string, after: string) => Promise<{ key: string; size: number; etag: string }[]>): Promise<Listing> {
	const listing: Listing = new Map();
	await pool(folders, 4, async (folder) => {
		let after = "";
		const seen = new Set<string>();
		for (;;) {
			const objects = await page(folder, after);
			if (objects.every((o) => seen.has(o.key))) return;
			for (const o of objects) seen.add(o.key);
			for (const o of objects) if (!o.key.includes("@")) listing.set(o.key, { size: o.size, etag: o.etag });
			after = objects[objects.length - 1].key;
		}
	});
	return listing;
}

const listPage = async (folder: string, after: string) =>
	JSON.parse(await cf(["r2", "objects", "list", "--bucket-name", BUCKET, "--per-page", "1000", "--prefix", folder, ...(after ? ["--start-after", after] : [])])) as { key: string; size: number; etag: string }[];

// ---------------------------------------------------------------- copying originals into R2

/** One line of the copy manifest. "putting" is written before the put, with what the object must be, so a run that was cut off can be judged. */
export type CopyRecord = { key: string; status: "putting" | "copied" | "exists" | "failed"; size?: number; md5?: string; W?: number; H?: number; reason?: string; at: string };
export type CopyStore = {
	/** The object at exactly this key, or `null`. */
	stat(key: string): Promise<Stored | null>;
	put(key: string, body: Buffer, type: string): Promise<void>;
};
export type CopyJob = { object: string; sizes: { w: number; h: number }[] };
type Fetched = { buffer: Buffer; contentType: string };
export type CopyIo = { store: CopyStore; fetchSource(url: string): Promise<Fetched>; log(record: CopyRecord): void; remember(key: string): void; say(line: string): void };
export type CopyResult = { copied: number; already: number; failed: number; bytes: number; sourceBytes: number };

/** Why nothing may ever be put at this key, or `null`. */
export function badKey(object: string): string | null {
	if (object.includes("@")) return "key contains @ (reserved for variants)";
	if (parseResized(object)) return "key is a resized copy, not an original";
	if (object.split("/").some((part) => !part || part === "." || part === "..") || object.includes("..")) return "key has an empty or dotted part";
	if (!hasVariants(object) || !sourceOf(object)) return "key is outside the folders this script works on";
	return null;
}

/** One job per file, however many rows lead to it, with every size its copies have. */
export function copyJobs(missing: Missing[]): CopyJob[] {
	const jobs = new Map<string, CopyJob>();
	for (const { object, from } of missing) {
		const parsed = parseResized(from);
		if (!object || !parsed) throw new Error(`not an entry of missing-in-r2.json: ${JSON.stringify({ object, from }).slice(0, 200)}`);
		const job = jobs.get(object) ?? { object, sizes: [] };
		job.sizes.push({ w: parsed.w, h: parsed.h });
		jobs.set(object, job);
	}
	return [...jobs.values()];
}

/** Later lines win; "putting" is kept apart, for it says what this script itself sent to a key. */
export function readCopyManifest(text: string): { last: Map<string, CopyRecord>; sent: Map<string, CopyRecord> } {
	const last = new Map<string, CopyRecord>();
	const sent = new Map<string, CopyRecord>();
	for (const line of text.split(/\r?\n/)) {
		if (!line.trim()) continue;
		let record: CopyRecord;
		try {
			record = JSON.parse(line) as CopyRecord;
		} catch {
			continue; // cut off in the middle of a line
		}
		last.set(record.key, record);
		if (record.status === "putting") sent.set(record.key, record);
	}
	return { last, sent };
}

/** R2's etag of a plain put is the MD5 of the body; any other form of etag is not judged. */
const sameObject = (stored: Stored, size: number | undefined, md5: string | undefined) => stored.size === size && (!/^[0-9a-f]{32}$/.test(stored.etag) || stored.etag === md5);

/** The picture as it will be stored, or an error that says why it must not be. */
async function preparePicture(job: CopyJob, fetched: Fetched): Promise<{ body: Buffer; type: string; W: number; H: number }> {
	const type = contentTypeOf(job.object, fetched.contentType);
	// A full decode: a page of HTML and a file that stops half-way both fail here. (clean() itself forgives broken files.)
	await sharp(fetched.buffer, { failOn: "truncated", limitInputPixels: false }).stats();
	const { buffer: body } = await clean(fetched.buffer, type);
	const { info } = await sharp(body, { failOn: "truncated", limitInputPixels: false }).rotate().raw().toBuffer({ resolveWithObject: true });
	const { width: W, height: H } = info;
	const fits = job.sizes.some(({ w, h }) => W > w && H > h && Math.abs(W / H / (w / h) - 1) <= RATIO_TOLERANCE);
	if (!fits) throw new Error(`picture is ${W}x${H}: not a larger one of the same shape as ${job.sizes.map(({ w, h }) => `${w}x${h}`).join(", ")}`);
	return { body, type, W, H };
}

/**
 * Copies the jobs that are not done yet. A key that holds anything is never written: if this script sent it (the manifest knows its size and
 * MD5) and it matches, it counts as copied; if it does not match what was sent, that is a failure for a person to look at.
 */
export async function copyAll(jobs: CopyJob[], history: ReturnType<typeof readCopyManifest>, io: CopyIo, options: { concurrency: number; limit?: number; dryRun: boolean; now?: () => Date }): Promise<CopyResult> {
	const result: CopyResult = { copied: 0, already: 0, failed: 0, bytes: 0, sourceBytes: 0 };
	const at = () => (options.now?.() ?? new Date()).toISOString();
	const log = (record: Omit<CopyRecord, "at">) => {
		if (!options.dryRun) io.log({ ...record, at: at() });
	};
	const finished = (job: CopyJob) => ["copied", "exists"].includes(history.last.get(job.object)?.status ?? "");
	const open = jobs.filter((job) => !finished(job));
	result.already = jobs.length - open.length;
	const todo = open.slice(0, options.limit ?? open.length);
	let done = 0;
	await pool(todo, options.concurrency, async (job) => {
		const key = job.object;
		const say = (line: string) => io.say(`[${++done}/${todo.length}] ${key}: ${line}`);
		const occupied = (stored: Stored) => {
			const sent = history.sent.get(key);
			if (sent && !sameObject(stored, sent.size, sent.md5)) throw new Error(`object in R2 (${stored.size} B) is not what an earlier run sent (${sent.size} B); left as it is`);
			log({ key, status: sent ? "copied" : "exists", size: stored.size });
			result.already++;
			say("already in R2, left as it is");
		};
		try {
			const refused = badKey(key);
			if (refused) throw new Error(refused);
			const before = await io.store.stat(key);
			if (before) return occupied(before);
			// The address is worked out from the key, not read from the file: what is stored at a key is always that key's picture.
			const fetched = await io.fetchSource(sourceOf(key)!);
			const { body, type, W, H } = await preparePicture(job, fetched);
			const md5 = createHash("md5").update(body).digest("hex");
			if (!options.dryRun) {
				// Again, right before the put: the download took time, and the API has no "only when absent".
				const now = await io.store.stat(key);
				if (now) return occupied(now);
				io.remember(key);
				log({ key, status: "putting", size: body.length, md5, W, H });
				await io.store.put(key, body, type);
				const after = await io.store.stat(key);
				if (!after || !sameObject(after, body.length, md5)) throw new Error(`after the put R2 has ${after ? `${after.size} B, etag ${after.etag}` : "nothing"}, sent ${body.length} B, md5 ${md5}`);
				log({ key, status: "copied", size: body.length, md5, W, H });
			}
			result.copied++;
			result.bytes += body.length;
			result.sourceBytes += fetched.buffer.length;
			say(`${W}x${H} ${body.length} B ${options.dryRun ? "would be copied" : "copied"}`);
		} catch (error) {
			const reason = (error instanceof Error ? error.message : String(error)).slice(0, 300);
			result.failed++;
			log({ key, status: "failed", reason });
			say(`FAILED ${reason}`);
		}
	});
	return result;
}

const statObject = async (key: string): Promise<Stored | null> => {
	// The key itself sorts before everything else that starts with it.
	const page = JSON.parse(await cf(["r2", "objects", "list", "--bucket-name", BUCKET, "--per-page", "2", "--prefix", key])) as { key: string; size: number; etag: string }[];
	const found = page.find((object) => object.key === key);
	return found ? { size: found.size, etag: found.etag } : null;
};

/** Whether the file is where the site falls back to; a missing original can then be copied into R2. */
async function checkSource(missing: Missing[], limit: number): Promise<void> {
	const distinct = [...new Set(missing.flatMap((m) => (m.source ? [m.source] : [])))];
	// Spread over the list, so a small number is a sample of every year.
	const step = Math.max(1, distinct.length / limit);
	const asked = Array.from({ length: Math.min(limit, distinct.length) }, (_, i) => distinct[Math.floor(i * step)]);
	const answers = new Map<string, boolean>();
	await pool(asked, 8, async (source) => {
		const response = await fetch(source, { method: "HEAD", signal: AbortSignal.timeout(30_000) });
		if (response.ok || response.status === 404) answers.set(source, response.ok);
		else throw new Error(`HEAD ${source}: ${response.status}`);
	});
	for (const item of missing) if (item.source && answers.has(item.source)) item.inSource = answers.get(item.source);
}

// ---------------------------------------------------------------- commands

const VALUE_FLAGS: Record<string, string[]> = {
	plan: ["out", "post", "limit", "rows", "albums", "check-source"],
	copy: ["missing", "manifest", "limit", "concurrency"],
	sql: ["plan", "manifest", "out", "batch-size"],
	check: ["max", "max-missing", "post", "rows"],
};

/** Unknown or empty flags stop the script: a misspelt --post must not turn into a run over everything. */
export function parseArgs(argv: string[]): { command: string; args: Map<string, string> } {
	const [command = "", ...rest] = argv;
	const known = VALUE_FLAGS[command];
	if (!known) throw new Error(`command must be one of: ${Object.keys(VALUE_FLAGS).join(", ")}`);
	const args = new Map<string, string>();
	for (const arg of rest) {
		if (command === "copy" && arg === "--dry-run") {
			args.set("dry-run", "true");
			continue;
		}
		const match = /^--([\w-]+)=(.+)$/.exec(arg);
		if (!match || !known.includes(match[1])) throw new Error(`unknown argument ${arg}; ${command} takes ${known.map((name) => `--${name}=…`).join(" ")}`);
		args.set(match[1], match[2]);
	}
	return { command, args };
}

function numberOf(args: Map<string, string>, name: string, min: number): number | undefined {
	const value = args.get(name);
	if (value === undefined) return undefined;
	const number = Number(value);
	if (!Number.isInteger(number) || number < min) throw new Error(`--${name} must be a whole number from ${min}`);
	return number;
}

function required(args: Map<string, string>, name: string): string {
	const value = args.get(name);
	if (!value) throw new Error(`--${name}=… is required`);
	return value;
}

async function makePlan(args: Map<string, string>): Promise<Plan> {
	const post = args.get("post");
	const file = args.get("rows");
	if (post && file) throw new Error("--post reads D1, --rows reads a file: give one of them");
	const albumsFile = args.get("albums");
	if (albumsFile && !file) throw new Error("--albums goes with --rows");
	let rows = file ? (parseRows(readFileSync(file, "utf8")) as MediaRow[]) : await fetchMedia(post);
	if (!rows.length) throw new Error("no media row found");
	const limit = numberOf(args, "limit", 1);
	if (limit) {
		// The first N rows on a resized copy; all other rows are dropped, so "shared" is only judged within them.
		const wanted = new Set(findResized(rows).resized.slice(0, limit).map((item) => item.row.id));
		rows = rows.filter((row) => wanted.has(row.id));
	}
	const folders = foldersOf(findResized(rows).resized);
	console.error(`${rows.length} media rows read; listing ${folders.length} folders of ${BUCKET}`);
	const listing = await listFolders(folders, listPage);
	let albums: AlbumItem[] = [];
	if (albumsFile) albums = parseRows(readFileSync(albumsFile, "utf8")) as AlbumItem[];
	else if (!file) albums = (await selectAll("ai.album_id, ai.position, ai.media_id", "album_item ai", post ? `ai.album_id = (SELECT album_id FROM post WHERE id = ${quote(post)})` : "1 = 1", "ai.rowid")) as AlbumItem[];
	return buildPlan(rows, listing, albums, post ?? file ?? "all live rows");
}

function summary(plan: Plan): string {
	const reasons = new Map<string, number>();
	for (const { reason } of plan.skipped) reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
	const checked = plan.missing.filter((m) => m.inSource !== undefined);
	return [
		`Scope: ${plan.scope}; ${plan.scanned} media rows`,
		`On a resized copy: ${plan.rows.length + plan.missing.length}`,
		`  original in R2:      ${plan.rows.length} rows, ${keysOf(plan).length} files`,
		`  original NOT in R2:  ${plan.missing.length} rows, ${new Set(plan.missing.map((m) => m.object)).size} files${checked.length ? ` (asked B2/WordPress for ${checked.length} rows: ${checked.filter((m) => m.inSource).length} there, ${checked.filter((m) => !m.inSource).length} not)` : ""}`,
		...[...reasons].map(([reason, count]) => `  left alone: ${count} (${reason})`),
		`Originals used by more than one row: ${plan.shared.length}; albums that would show one picture twice: ${new Set(plan.albumTwins.map((t) => t.albumId)).size}`,
	].join("\n");
}

const writeJson = (file: string, value: unknown) => writeFileSync(file, JSON.stringify(value, null, "\t"));

async function planCommand(args: Map<string, string>): Promise<number> {
	const out = resolve(required(args, "out"));
	const sample = numberOf(args, "check-source", 1);
	const plan = await makePlan(args);
	if (sample) await checkSource(plan.missing, sample);
	mkdirSync(out, { recursive: true });
	writeJson(join(out, "plan.json"), plan);
	writeFileSync(join(out, "keys.txt"), keysOf(plan).map((key) => `${key}\n`).join(""));
	writeJson(join(out, "missing-in-r2.json"), plan.missing);
	console.log(summary(plan));
	console.log(`Written to ${out}: plan.json, keys.txt, missing-in-r2.json`);
	if (plan.missing.length) console.log("The originals in missing-in-r2.json must be copied into R2 first (copy); then run plan again.");
	return 0;
}

async function copyCommand(args: Map<string, string>): Promise<number> {
	const jobs = copyJobs(JSON.parse(readFileSync(required(args, "missing"), "utf8")) as Missing[]);
	const manifest = resolve(required(args, "manifest"));
	const rollback = `${manifest}.rollback-keys.txt`;
	const dryRun = args.has("dry-run");
	const read = (file: string) => (existsSync(file) ? readFileSync(file, "utf8") : "");
	const history = readCopyManifest(read(manifest));
	const remembered = new Set(read(rollback).split("\n").filter(Boolean));
	if (!dryRun) {
		mkdirSync(dirname(manifest), { recursive: true });
		// After a cut-off run the last line may be half a line: the next record must not be glued to it.
		if (read(manifest) && !read(manifest).endsWith("\n")) appendFileSync(manifest, "\n");
	}
	const temp = mkdtempSync(join(tmpdir(), "media-originals-"));
	let files = 0;
	const store: CopyStore = {
		stat: statObject,
		put: async (key, body, type) => {
			const file = join(temp, `${files++}${extname(key).toLowerCase()}`);
			writeFileSync(file, body);
			try {
				await putFile(key, file, type);
			} finally {
				rmSync(file, { force: true });
			}
		},
	};
	const io: CopyIo = {
		store,
		fetchSource: async (url) => {
			const got = await download(url);
			if ("fail" in got) throw new Error(`download ${got.fail.kind}: ${got.fail.detail}`);
			return got;
		},
		log: (record) => appendFileSync(manifest, `${JSON.stringify(record)}\n`),
		remember: (key) => {
			if (!remembered.has(key)) appendFileSync(rollback, `${key}\n`);
			remembered.add(key);
		},
		say: (line) => console.error(line),
	};
	const started = Date.now();
	try {
		const result = await copyAll(jobs, history, io, { concurrency: numberOf(args, "concurrency", 1) ?? 3, limit: numberOf(args, "limit", 1), dryRun });
		console.log(`${dryRun ? "DRY RUN, nothing written: " : ""}${jobs.length} originals asked for; ${result.copied} ${dryRun ? "would be copied" : "copied"} (${result.bytes} B to R2, ${result.sourceBytes} B from the source), ${result.already} already there, ${result.failed} failed, ${jobs.length - result.copied - result.already - result.failed} not tried; ${Math.round((Date.now() - started) / 1000)} s`);
		if (!dryRun) console.log(`Manifest: ${manifest}\nKeys this script put, to remove if the copy is undone (put the rows back first): ${rollback}`);
		return result.failed ? 1 : 0;
	} finally {
		rmSync(temp, { recursive: true, force: true });
	}
}

function sqlCommand(args: Map<string, string>): number {
	const plan = JSON.parse(readFileSync(required(args, "plan"), "utf8")) as Plan;
	const manifests = required(args, "manifest").split(",").map((file) => readFileSync(file, "utf8"));
	const out = resolve(required(args, "out"));
	const { apply, rollback, switched, skipped } = buildBatches(plan, readManifests(manifests), numberOf(args, "batch-size", 1) ?? 250);
	mkdirSync(out, { recursive: true });
	// Files of an earlier run would be applied with these: an old apply without its rollback is what must not happen.
	for (const name of readdirSync(out)) if (/^(apply|rollback)-\d+\.json$/.test(name)) rmSync(join(out, name));
	const name = (kind: string, index: number) => join(out, `${kind}-${String(index + 1).padStart(3, "0")}.json`);
	apply.forEach((batch, i) => writeJson(name("apply", i), batch));
	rollback.forEach((batch, i) => writeJson(name("rollback", i), batch));
	writeJson(join(out, "skipped.json"), skipped);
	console.log(`${switched.length} rows to switch in ${apply.length} batches, ${skipped.length} left alone (skipped.json)`);
	const reasons = new Map<string, number>();
	for (const { reason } of skipped) {
		const kind = reason.replace(/\b\d[\d.]*(x\d+)?%?/g, "N");
		reasons.set(kind, (reasons.get(kind) ?? 0) + 1);
	}
	for (const [reason, count] of reasons) console.log(`  ${count}: ${reason}`);
	const twins = plan.albumTwins.filter((twin) => twin.ids.some((id) => switched.some((item) => item.row.id === id)));
	if (twins.length) console.log(`Look at ${twins.length} place(s) in albums that will show one picture twice: albumTwins in the plan`);
	if (apply.length) console.log(`Nothing was sent. With the owner's consent, one file at a time from ${out}:\n  CLOUDFLARE_ACCOUNT_ID=${ACCOUNT} npx cf d1 query ${D1_ID} --profile tlhp --batch @apply-001.json     (undo: @rollback-001.json)`);
	return 0;
}

export const verdict = (plan: Plan, max: number, maxMissing: number | undefined): number => (plan.rows.length > max || (maxMissing !== undefined && plan.missing.length > maxMissing) ? 1 : 0);

async function checkCommand(args: Map<string, string>): Promise<number> {
	const max = numberOf(args, "max", 0) ?? 0;
	const maxMissing = numberOf(args, "max-missing", 0);
	const plan = await makePlan(args);
	console.log(summary(plan));
	const code = verdict(plan, max, maxMissing);
	console.log(`${code ? "FAIL" : "OK"}: ${plan.rows.length} rows could use their original now (allowed ${max}); ${plan.missing.length} originals are not in R2 (allowed ${maxMissing ?? "any"})`);
	return code;
}

async function main(): Promise<number> {
	const { command, args } = parseArgs(process.argv.slice(2));
	if (command === "plan") return planCommand(args);
	if (command === "copy") return copyCommand(args);
	if (command === "sql") return sqlCommand(args);
	return checkCommand(args);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
	main().then(
		(code) => (process.exitCode = code),
		(error: unknown) => {
			console.error(error instanceof Error ? error.message : error);
			process.exitCode = 2;
		},
	);
}
