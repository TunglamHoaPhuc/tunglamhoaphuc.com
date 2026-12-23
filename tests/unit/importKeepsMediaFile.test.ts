// The default import (no --merge) writes `media` again by id, and the id is the hash of the address the SOURCE names, which for the
// old WordPress albums is a resized copy (…-668x444.jpg). Once a row points at a better file (the original, or a picture the admin put
// in its place), importing again must not send it back to the copy: that is how the blurry albums would return.
import type { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { buildStatements, mediaRowId, type ImportContent } from "../../src/db/import";
import { applyMigrations, applyStatements, openDatabase } from "../../src/db/nodeSqlite";
import { B2, content, post } from "./helpers/importContent";

const WP = "https://admin.tunglamhoaphuc.com/wp-content/uploads";
const B2_COPY = `${B2}/uploads/2024/05/le-hoi-668x444.jpg`;
const WP_COPY = `${WP}/2026/07/khoa-tu-668x444.jpg`;
const PLAIN = `${B2}/a/anh-khac.webp`;

const album = (...srcs: string[]): ImportContent => content({ posts: [post("1", { gallery: srcs.map((src) => ({ src, title: "", caption: "" })) })] });

function run(db: DatabaseSync, data: ImportContent) {
	applyStatements(db, buildStatements(data).statements);
}

function imported(): DatabaseSync {
	const db = openDatabase();
	applyMigrations(db);
	run(db, album(B2_COPY, WP_COPY, PLAIN));
	return db;
}

const row = (db: DatabaseSync, src: string) => db.prepare("select r2_key, url, filename, width, height, version from media where id = ?").get(mediaRowId(src) as string);

describe("importing again after a media row was pointed at a better file", () => {
	it("keeps the original of a B2 picture and its size", () => {
		const db = imported();
		expect(row(db, B2_COPY)).toMatchObject({ r2_key: "uploads/2024/05/le-hoi-668x444.jpg", width: null });
		db.prepare("update media set r2_key = 'uploads/2024/05/le-hoi.jpg', filename = 'le-hoi.jpg', width = 1500, height = 997 where id = ?").run(mediaRowId(B2_COPY));
		const repaired = row(db, B2_COPY);
		run(db, album(B2_COPY, WP_COPY, PLAIN));
		expect(row(db, B2_COPY)).toEqual(repaired);
	});

	it("keeps the original of a WordPress picture, whose address is in url", () => {
		const db = imported();
		db.prepare("update media set url = ?, filename = 'khoa-tu.jpg', width = 1500, height = 997 where id = ?").run(`${WP}/2026/07/khoa-tu.jpg`, mediaRowId(WP_COPY));
		const repaired = row(db, WP_COPY);
		run(db, album(B2_COPY, WP_COPY, PLAIN));
		expect(row(db, WP_COPY)).toEqual(repaired);
	});

	it("keeps the file the admin put in place of an imported one (the old file is gone from R2)", () => {
		const db = imported();
		const id = mediaRowId(PLAIN) as string;
		db.prepare("update media set r2_key = ?, filename = 'moi.webp', width = 2000, height = 1500, version = 2 where id = ?").run(`cms/${id}/v2/moi.webp`, id);
		const replaced = row(db, PLAIN);
		run(db, album(B2_COPY, WP_COPY, PLAIN));
		expect(row(db, PLAIN)).toEqual(replaced);
	});

	it("still adds the pictures that are new in the source, and the album still points at the same rows", () => {
		const db = imported();
		db.prepare("update media set r2_key = 'uploads/2024/05/le-hoi.jpg' where id = ?").run(mediaRowId(B2_COPY));
		const added = `${B2}/a/moi-them.webp`;
		run(db, album(B2_COPY, added));
		expect(row(db, added)).toMatchObject({ r2_key: "a/moi-them.webp", url: null, filename: "moi-them.webp" });
		const items = db.prepare("select media_id from album_item order by position").all() as { media_id: string }[];
		expect(items.map((item) => item.media_id)).toEqual([mediaRowId(B2_COPY), mediaRowId(added)]);
		expect(db.prepare("pragma foreign_key_check").all()).toEqual([]);
	});
});
