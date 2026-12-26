// The files a person applies to D1: `cf d1 query --batch` needs JSON, for on Windows npx cuts --sql at the first line break.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

it("writes every statement of the .sql files to a .json file for --batch", () => {
	const dir = mkdtempSync(join(tmpdir(), "photo-month-"));
	try {
		const row = (id: string, month: string) => ({ id, r2_key: `x/wp-content/uploads/${month}/a.jpg`, url: null, folder: null, created_at: null, photo_month: null });
		writeFileSync(join(dir, "rows.json"), JSON.stringify([row("a", "2018/07"), row("b", "2019/01")]));
		execFileSync(process.execPath, ["--import", "tsx", "scripts/media-photo-month.ts", `--rows=${join(dir, "rows.json")}`, `--out=${dir}`]);
		for (const name of ["photo-month", "photo-month-rollback"]) {
			const batch = JSON.parse(readFileSync(join(dir, `${name}.json`), "utf8")) as { sql: string }[];
			expect(batch).toHaveLength(2);
			expect(batch.map(({ sql }) => sql)).toEqual(readFileSync(join(dir, `${name}.sql`), "utf8").trim().split("\n"));
		}
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
