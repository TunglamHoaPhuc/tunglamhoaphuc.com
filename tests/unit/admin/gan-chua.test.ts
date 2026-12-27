// scripts/gan-chua.ts (RV-28.3): the list the temple marks, and the SQL files made from it. The files run here on a temporary database.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildCsv, buildSql, ID_COLUMN, MARK_COLUMN, planChanges, readMarks, reasonOf, type PostRow, type SuspectRow } from "../../../scripts/gan-chua";
import { contentWorld, type ContentWorld } from "../helpers/contentWorld";

const suspect = (id: string, over: Partial<SuspectRow> = {}): SuspectRow => ({ id, title: "Bài", subtitle: "", summary: "", intro: "", content_html: "", section: "dong-chay-hoang-phap", slug: id, published_date: "2024-01-01", ...over });
const csv = (...lines: string[]) => [`${ID_COLUMN},Tiêu đề,${MARK_COLUMN}`, ...lines].join("\r\n");
const post = (id: string, over: Partial<PostRow> = {}): PostRow => ({ id, title: "Bài", version: 1, temple: "", deleted_at: null, ...over });
const plan = (text: string, posts: PostRow[]) => {
	const { marks, problems } = readMarks(text);
	const result = planChanges(marks, posts);
	return { ...result, problems: [...problems, ...result.problems] };
};

describe("the list", () => {
	it("takes the posts that name Quỳnh Nhai, and says where", () => {
		expect(reasonOf(suspect("a", { title: "QUỲNH NHAI đón Tết", content_html: "<p>Tại <b>Quỳnh Nhai</b> Cam Lộ Tự</p>" }))).toBe('Có chữ "Quỳnh Nhai" ở tiêu đề, nội dung. Trích: Tại Quỳnh Nhai Cam Lộ Tự');
		// "nước cam lộ" is a Buddhist expression, not the name of the temple.
		expect(reasonOf(suspect("b", { content_html: "giọt nước cam lộ" }))).toBeNull();
		expect(reasonOf(suspect("c", { subtitle: "Quỳnh Nhai".normalize("NFD") }))).toContain("tiêu đề phụ");
	});

	it("is a UTF-8 file with a BOM that reads back unmarked", () => {
		const { csv: text, count } = buildCsv([suspect("a", { title: 'Lễ "lớn", Quỳnh Nhai\nphần 2' }), suspect("b"), suspect("c", { intro: "Quỳnh Nhai", published_date: "2025-01-01" })]);
		expect(count).toBe(2);
		expect(text.startsWith("\uFEFFMã bài,")).toBe(true);
		expect(text).toContain("https://www.tunglamhoaphuc.com/dong-chay-hoang-phap/a");
		expect(readMarks(text)).toEqual({ marks: [{ line: 2, id: "c", temple: "" }, { line: 3, id: "a", temple: "" }], blank: 2, problems: [] });
	});
});

describe("reading the marks", () => {
	it("takes either temple however it is typed, and the separators Excel saves with", () => {
		const text = csv("a,x,Quỳnh Nhai", "b,x,chùa quynh nhai", "c,x,quynh-nhai", "d,x,Hoà Phúc", "e,x,Tùng Lâm Hòa Phúc", "f,x,", ",,");
		const temples = ["quynh-nhai", "quynh-nhai", "quynh-nhai", "hoa-phuc", "hoa-phuc", ""];
		for (const separator of [",", ";", "\t"]) {
			const read = readMarks(text.replaceAll(",", separator));
			expect(read.problems).toEqual([]);
			expect(read.marks.map((mark) => mark.temple)).toEqual(temples);
			expect(read.blank).toBe(1);
		}
	});

	it("refuses a wrong mark, a repeated id, an unknown id and a missing id, naming the line", () => {
		const { problems } = plan(csv("a,x,x", "b,x,Quỳnh Nhai", "b,x,", "khong-co,x,Quỳnh Nhai", ",x,Quỳnh Nhai"), [post("a"), post("b")]);
		expect(problems).toEqual([
			'Dòng 2: "x" không hợp lệ (bài a). Chỉ ghi "Quỳnh Nhai", "Hòa Phúc" hoặc để trống.',
			'Dòng 4: mã bài "b" trùng với dòng 3.',
			"Dòng 6: thiếu mã bài.",
			'Dòng 5: không có bài nào mang mã "khong-co".',
		]);
	});

	it("refuses a post in the bin or given to the other temple, and leaves one already right alone", () => {
		const result = plan(csv("a,x,Quỳnh Nhai", "b,x,Quỳnh Nhai", "c,x,Quỳnh Nhai"), [post("a", { deleted_at: "2026" }), post("b", { temple: "hoa-phuc" }), post("c", { temple: "quynh-nhai" })]);
		expect(result.problems.map((line) => line.slice(0, 7))).toEqual(["Dòng 2:", "Dòng 3:"]);
		expect(result.already).toEqual(["c"]);
		expect(result.changes).toEqual([]);
	});

	it("refuses a file without its columns or with a quote left open", () => {
		expect(() => readMarks("Mã bài,Tiêu đề\r\na,b")).toThrow(MARK_COLUMN);
		expect(() => readMarks(csv('a,"x,Quỳnh Nhai'))).toThrow("mở mà không đóng");
	});
});

describe("the SQL", () => {
	let w: ContentWorld;
	const rows = (table: string) => w.raw.prepare(`SELECT * FROM ${table}`).all() as Record<string, unknown>[];
	const one = (id = "post-1060") => rows("post").find((row) => row.id === id)!;
	const revisions = () => rows("revision").filter((row) => row.entity_type === "post" && row.entity_id === "post-1060");
	const run = (statements: string[]) => statements.reduce((sum, sql) => sum + Number(w.raw.prepare(sql).run().changes), 0);
	const change = (version = Number(one().version)) => buildSql([{ id: "post-1060", title: "", version, from: "", to: "quynh-nhai" }]);
	const without = (row: Record<string, unknown>) => ({ ...row, temple: null, version: null, updated_at: null });

	/** A post with the kinds of value a revision has to keep: a flag, JSON columns (one of them broken) and topics. */
	const enrich = (target: ContentWorld) =>
		target.raw.exec(`UPDATE post SET pinned = 1, videos = '[{"id":"aF0dR5P-74U","url":"https://www.youtube.com/watch?v=aF0dR5P-74U"}]', extra = '{"duration":"4:07"}', keywords = 'hỏng', content_json = '{"type":"doc","content":[]}' WHERE id = 'post-1060';
			INSERT INTO topic (id, slug, title) VALUES ('topic-z', 'z', 'Z'), ('topic-a', 'a', 'A');
			INSERT INTO topic_item (topic_id, entity_type, entity_id, position) VALUES ('topic-z', 'post', 'post-1060', 0), ('topic-a', 'post', 'post-1060', 1);`);

	beforeEach(async () => {
		w = await contentWorld();
		enrich(w);
	});

	it("changes temple only, with a revision, a log line and the next version", () => {
		w.raw.exec("INSERT INTO post (id, slug, title, section, published_date, status) VALUES ('khac', 'khac', 'Khác', 'dong-chay-hoang-phap', '2025-01-01', 'published')");
		const [before, other] = [one(), one("khac")];
		expect(run(change().apply)).toBe(4);
		const after = one();
		expect(after).toMatchObject({ temple: "quynh-nhai", version: 2 });
		expect(without(after)).toEqual(without(before));
		expect(one("khac")).toEqual(other);
		expect(revisions().map((row) => row.version)).toEqual([1, 2]);
		expect(rows("audit_log").at(-1)).toMatchObject({ action: "post.update", entity_id: "post-1060", data_before: '{"temple":""}', data_after: '{"temple":"quynh-nhai"}' });
	});

	it("keeps the same revisions as a save in the admin", async () => {
		const twin = await contentWorld();
		enrich(twin);
		const editor = twin.client();
		await editor.signIn("root@example.test");
		expect((await editor.call("PATCH", "posts/post-1060", { version: 1, temple: "quynh-nhai" })).status).toBe(200);
		run(change().apply);
		const saved = twin.raw.prepare("SELECT version, snapshot FROM revision WHERE entity_id = 'post-1060' ORDER BY version").all() as { version: number; snapshot: string }[];
		const parse = (list: { version: unknown; snapshot: unknown }[]) => list.map((row) => ({ version: row.version, snapshot: JSON.parse(String(row.snapshot)) as unknown }));
		expect(saved).toHaveLength(2);
		expect(parse(revisions() as never)).toEqual(parse(saved));
	});

	it("does nothing to a post somebody saved in the meantime, nor when run twice", () => {
		const { apply } = change();
		w.raw.exec("UPDATE post SET version = 2 WHERE id = 'post-1060'");
		expect(run(apply)).toBe(0);
		expect(one().temple).toBe("");
		expect(revisions()).toEqual([]);
		w.raw.exec("UPDATE post SET version = 1 WHERE id = 'post-1060'");
		expect(run(apply)).toBe(4);
		expect(run(apply)).toBe(0);
	});

	it("goes back as a new version, and leaves alone a post edited since", () => {
		const before = one();
		const { apply, rollback } = change();
		run(apply);
		expect(run(rollback)).toBe(3);
		expect(one()).toMatchObject({ temple: "", version: 3 });
		expect(without(one())).toEqual(without(before));
		expect(revisions().map((row) => row.version)).toEqual([1, 2, 3]);
		const again = change();
		run(again.apply);
		w.raw.exec("UPDATE post SET version = version + 1 WHERE id = 'post-1060'");
		expect(run(again.rollback)).toBe(0);
		expect(one().temple).toBe("quynh-nhai");
	});

	it("does not undo what somebody chose on the admin after the version was read", () => {
		const { apply, rollback } = change();
		w.raw.exec("UPDATE post SET temple = 'quynh-nhai', version = version + 1 WHERE id = 'post-1060'");
		expect(run(apply)).toBe(0);
		expect(run(rollback)).toBe(0);
		expect(one().temple).toBe("quynh-nhai");
	});

	it("gives no SQL function more than the 32 arguments D1 takes", () => {
		// Counted in the text: only newer versions of Node can set the limit itself. Text in quotes goes first, it may hold commas and brackets.
		const most = (sql: string) => {
			let max = 0;
			const open: number[] = [];
			for (const char of sql.replace(/'(?:[^']|'')*'/g, "x")) {
				if (char === "(") open.push(1);
				else if (char === ")") max = Math.max(max, open.pop() ?? 0);
				else if (char === "," && open.length) open[open.length - 1]++;
			}
			return max;
		};
		expect(most("f(a, g('x,y(', b), c)")).toBe(3);
		const { apply, rollback } = change();
		for (const sql of [...apply, ...rollback]) expect(most(sql)).toBeLessThanOrEqual(32);
		expect(Math.max(...apply.map(most))).toBeGreaterThan(15);
	});
});

describe("the commands", () => {
	let dir: string;
	beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), "gan-chua-"))));
	afterEach(() => rmSync(dir, { recursive: true, force: true }));
	const cli = (...args: string[]) => spawnSync(process.execPath, ["--import", "tsx", "scripts/gan-chua.ts", ...args], { encoding: "utf8" });

	it("goes from the database to the list to the files, and never writes the database", async () => {
		const w = await contentWorld();
		w.raw.exec("UPDATE post SET title = 'Tết Quỳnh Nhai' WHERE id = 'post-1060'");
		const file = join(dir, "copy.sqlite");
		w.raw.exec(`VACUUM INTO '${file.replaceAll("\\", "/")}'`);
		const bytes = readFileSync(file);
		expect(cli("danh-sach", `--db=${file}`, `--out=${dir}`).status).toBe(0);
		const list = join(dir, "danh-sach.csv");
		const text = readFileSync(list, "utf8");
		// A list that may be marked by now is not written over.
		expect(cli("danh-sach", `--db=${file}`, `--out=${dir}`)).toMatchObject({ status: 1 });

		writeFileSync(list, text.trimEnd() + "Sai");
		const refused = cli("sql", `--csv=${list}`, `--db=${file}`, `--out=${dir}`);
		expect(refused.status).toBe(1);
		expect(refused.stderr).toContain('Dòng 2: "Sai" không hợp lệ');
		expect(existsSync(join(dir, "ap.sql"))).toBe(false);

		writeFileSync(list, text.trimEnd() + "Quỳnh Nhai");
		expect(cli("sql", `--csv=${list}`, `--db=${file}`, `--out=${dir}`).status).toBe(0);
		for (const name of ["ap", "lui"]) {
			const batch = (JSON.parse(readFileSync(join(dir, `${name}.json`), "utf8")) as { sql: string }[]).map(({ sql }) => sql);
			expect(batch).toHaveLength(4);
			expect(batch).toEqual(readFileSync(join(dir, `${name}.sql`), "utf8").trim().split("\n"));
		}
		expect(readFileSync(join(dir, "tom-tat.md"), "utf8")).toContain("| Sẽ gán Chùa Quỳnh Nhai | 1 |");
		expect(readFileSync(file).equals(bytes)).toBe(true);

		const copy = new DatabaseSync(file);
		const temple = () => copy.prepare("SELECT temple FROM post WHERE id = 'post-1060'").get();
		copy.exec(readFileSync(join(dir, "ap.sql"), "utf8"));
		expect(temple()).toEqual({ temple: "quynh-nhai" });
		copy.exec(readFileSync(join(dir, "lui.sql"), "utf8"));
		expect(temple()).toEqual({ temple: "" });
		copy.close();
	}, 60_000);
});
