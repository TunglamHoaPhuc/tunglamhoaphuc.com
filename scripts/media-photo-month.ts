// Gives the pictures that were in the library before migration 0010 their month (`media.photo_month`, RV-22.1), as a SQL FILE that a
// person applies after the owner has agreed: this script never writes to a database and never talks to Cloudflare.
//
//   npx tsx scripts/media-photo-month.ts --db=<copy of the database.sqlite> --out=<dir>
//   npx tsx scripts/media-photo-month.ts --rows=<media.json> --out=<dir>
//
// --rows is a JSON export of D1 (an array of rows, or what `cf d1 raw` prints) with id, r2_key, url, folder, created_at and photo_month.
//
// The month is the /YEAR/MONTH/ of the file's path, read from r2_key, then url, then folder (a row that was pointed at its original keeps
// the same folder). A picture uploaded in the new admin has no month in its path: there it is the month of created_at, in Vietnam. A leap
// month cannot be read from a path; only a person can choose it.
//
// Writes <dir>/photo-month.sql (one UPDATE per line, to read) and photo-month.json (the same, to apply with `cf d1 query --batch @file`;
// docs/van-hanh/d1.md section 6 says why not --sql), and photo-month-rollback.sql / .json. Every UPDATE says `photo_month IS NULL`, so a month
// somebody chose is never written over and running the file twice changes nothing more. No other column is touched.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { monthInPath, vietnamMonth } from "../src/admin/media/photoMonth";

export type MonthRow = { id: string; r2_key: string | null; url: string | null; folder: string | null; created_at: string | null; photo_month?: string | null };
/** About 12 KB a statement: D1 takes 100 KB. */
const IDS_A_STATEMENT = 500;
const quote = (value: string) => `'${value.replace(/'/g, "''")}'`;

export function monthOf(row: MonthRow): string | null {
	const inPath = monthInPath(row.r2_key) ?? monthInPath(row.url) ?? monthInPath(row.folder);
	if (inPath) return inPath;
	const created = row.created_at ? new Date(row.created_at) : null;
	return created && !Number.isNaN(created.getTime()) ? vietnamMonth(created) : null;
}

export function buildSql(rows: MonthRow[]): { apply: string[]; rollback: string[]; found: number; kept: number; unknown: number; byMonth: Map<string, string[]> } {
	const byMonth = new Map<string, string[]>();
	let kept = 0;
	let unknown = 0;
	for (const row of rows) {
		if (row.photo_month) {
			kept++;
			continue;
		}
		const month = monthOf(row);
		if (!month) unknown++;
		else if (byMonth.has(month)) byMonth.get(month)!.push(row.id);
		else byMonth.set(month, [row.id]);
	}
	const apply: string[] = [];
	const rollback: string[] = [];
	for (const [month, ids] of [...byMonth].sort(([a], [b]) => a.localeCompare(b))) {
		for (let start = 0; start < ids.length; start += IDS_A_STATEMENT) {
			const list = ids.slice(start, start + IDS_A_STATEMENT).map(quote).join(",");
			apply.push(`UPDATE media SET photo_month = ${quote(month)} WHERE photo_month IS NULL AND id IN (${list});`);
			rollback.push(`UPDATE media SET photo_month = NULL WHERE photo_month = ${quote(month)} AND id IN (${list});`);
		}
	}
	return { apply, rollback, found: [...byMonth.values()].reduce((sum, ids) => sum + ids.length, 0), kept, unknown, byMonth };
}

function readRows(db: string | undefined, file: string | undefined): MonthRow[] {
	if (db) {
		const raw = new DatabaseSync(db, { readOnly: true });
		try {
			return raw.prepare("SELECT id, r2_key, url, folder, created_at, photo_month FROM media").all() as MonthRow[];
		} finally {
			raw.close();
		}
	}
	type Part = { results?: MonthRow[] | { columns: string[]; rows: unknown[][] } };
	const data = JSON.parse(readFileSync(file!, "utf8")) as (MonthRow & Part)[] | Part;
	return (Array.isArray(data) ? data : [data]).flatMap((part) => {
		if (!part.results) return [part as MonthRow];
		const results = part.results;
		return Array.isArray(results) ? results : results.rows.map((row) => Object.fromEntries(results.columns.map((name, i) => [name, row[i]])) as MonthRow);
	});
}

function main() {
	const option = (name: string) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
	const [db, file, out] = [option("db"), option("rows"), option("out")];
	if (!out || !db === !file) throw new Error("usage: --db=<copy.sqlite> or --rows=<media.json>, and --out=<dir>");
	const rows = readRows(db, file);
	const { apply, rollback, found, kept, unknown, byMonth } = buildSql(rows);
	mkdirSync(out, { recursive: true });
	for (const [name, statements] of Object.entries({ "photo-month": apply, "photo-month-rollback": rollback })) {
		writeFileSync(join(out, `${name}.sql`), `${statements.join("\n")}\n`);
		writeFileSync(join(out, `${name}.json`), JSON.stringify(statements.map((sql) => ({ sql })), null, 1));
	}
	const years = new Map<string, number>();
	for (const [month, ids] of byMonth) years.set(month.slice(0, 4), (years.get(month.slice(0, 4)) ?? 0) + ids.length);
	const share = rows.length ? (((found + kept) / rows.length) * 100).toFixed(2) : "0";
	console.log(`${rows.length} pictures: ${found} get a month, ${kept} have one already, ${unknown} stay without (${share}% with a month)`);
	console.log([...years].sort().map(([year, count]) => `${year}: ${count}`).join(", "));
	console.log(`${apply.length} statements, the longest ${Math.max(0, ...apply.map((line) => Buffer.byteLength(line)))} bytes, in ${resolve(out)}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
	try {
		main();
	} catch (error) {
		console.error((error as Error).message);
		process.exit(1);
	}
}
