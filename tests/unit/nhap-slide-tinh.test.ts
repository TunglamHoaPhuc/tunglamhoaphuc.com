import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { applyMigrations, openDatabase } from "../../src/db/nodeSqlite";
import { dedupe, fileKey, loadItems, runImport, scheduleTitles, sqliteIo, titleFor, type Io } from "../../scripts/nhap-slide-tinh";

const NAMES = [
	"thang-01-quy-y-tam-bao",
	"thang-02-tu-hoc-phat-phap",
	"thang-03-dung-bo-cuoc",
	"thang-04-tich-cuc-nang-cao",
	"thang-05-tu-tap-khiem-ha",
	"thang-06-tinh-thuong-phung-su",
	"thang-07-biet-minh-biet-ta",
	"thang-08-ve-ben-thay",
	"thang-09-nhan-moi-la-suc-manh",
	"thang-10-tim-ve-yen-lang",
	"thang-11-ve-ben-thay",
	"thang-12-kho-dau-la-chat-lieu",
];

/** Một WebP VP8X nhỏ nhưng đủ để sniffImage đọc kích thước; `seed` làm khác byte. */
function fakeWebp(seed: number): Buffer {
	const b = Buffer.alloc(48, seed);
	b.write("RIFF", 0, "ascii");
	b.writeUInt32LE(40, 4);
	b.write("WEBP", 8, "ascii");
	b.write("VP8X", 12, "ascii");
	b.writeUInt32LE(10, 16);
	b.writeUIntLE(1079, 24, 3); // rộng 1080
	b.writeUIntLE(1349, 27, 3); // cao 1350
	return b;
}

const dirs: string[] = [];
function sourceDir(): string {
	const dir = mkdtempSync(join(tmpdir(), "nhap-slide-src-"));
	dirs.push(dir);
	NAMES.forEach((name, i) => {
		// tháng 11 cùng byte với tháng 8
		writeFileSync(join(dir, `${name}.webp`), fakeWebp(name.includes("ve-ben-thay") ? 200 : i + 1));
	});
	return dir;
}

function world() {
	const raw = openDatabase();
	applyMigrations(raw);
	const r2 = mkdtempSync(join(tmpdir(), "nhap-slide-r2-"));
	dirs.push(r2);
	const dbFile = join(r2, "..", `nhap-slide-${Date.now()}-${Math.random().toString(36).slice(2)}.sqlite`);
	raw.close();
	const file = openDatabase(dbFile);
	applyMigrations(file);
	file.close();
	return { dbFile, r2, io: sqliteIo(dbFile, r2) };
}

const run = (io: Io, src: string, apply: boolean, extra: Partial<{ folderId: string | null }> = {}) => {
	const out: string[] = [];
	const err: string[] = [];
	const code = runImport({ src, apply, folderId: extra.folderId ?? null, schedule: null }, io, (l) => out.push(l), (l) => err.push(l));
	return { code, out: out.join("\n"), err: err.join("\n") };
};
const n = (io: Io, sql: string) => Number(io.read(sql)[0]?.n);

afterEach(() => void (dirs.length = 0));

describe("tiêu đề và gộp ảnh trùng", () => {
	it("lấy quoteTitle từ schedule-data nếu có, không thì tiêu đề đã duyệt, không thì dựng từ tên tệp", () => {
		const schedule = scheduleTitles(`{"month": 1, "quoteImg": "/images/x/thang-01-a.webp", "quoteTitle": "Tên \\"riêng\\""}, {"month": 2, "quoteImg": "/images/x/thang-02-b.webp"}`);
		expect(schedule.get("thang-01-a.webp")).toBe('Tên "riêng"');
		expect(schedule.has("thang-02-b.webp")).toBe(false);
		expect(titleFor(1, "thang-01-a.webp", schedule)).toBe('Tên "riêng"');
		expect(titleFor(8, "thang-08-ve-ben-thay.webp", schedule)).toBe("Về bên Thầy");
		expect(titleFor(13, "thang-13-mot-hai-ba.webp", schedule)).toBe("Mot hai ba");
	});
	it("giữ tháng đứng trước khi trùng byte", () => {
		const { items } = loadItems(sourceDir(), null);
		const { kept, merged } = dedupe(items);
		expect(kept).toHaveLength(11);
		expect(kept.map((i) => i.month)).not.toContain(11);
		expect(merged).toEqual([{ month: 11, into: 8 }]);
	});
	it("khóa R2 theo quy ước của admin", () => {
		expect(fileKey("media-abc", "thang-01-quy-y-tam-bao.webp", "webp")).toBe("cms/media-abc/v1/thang-01-quy-y-tam-bao.webp");
	});
});

describe("nhập vào sqlite dựng từ migration", () => {
	it("chạy thử không ghi gì", () => {
		const { io, r2 } = world();
		const before = n(io, "SELECT COUNT(*) AS n FROM audit_log");
		const result = run(io, sourceDir(), false);
		expect(result.code).toBe(0);
		expect(result.out).toContain("chưa ghi gì");
		expect(n(io, "SELECT COUNT(*) AS n FROM media")).toBe(0);
		expect(n(io, "SELECT COUNT(*) AS n FROM quote_image")).toBe(0);
		expect(n(io, "SELECT COUNT(*) AS n FROM audit_log")).toBe(before);
		expect(existsSync(join(r2, "s2-cnv03"))).toBe(false);
	});

	it("--apply: 11 media, 11 quote_image, usage, nhật ký, tệp trong kho; chạy lần hai không đổi gì", () => {
		const { io, r2 } = world();
		const src = sourceDir();
		const first = run(io, src, true);
		expect(first.code).toBe(0);
		expect(n(io, "SELECT COUNT(*) AS n FROM media")).toBe(11);
		expect(n(io, "SELECT COUNT(*) AS n FROM quote_image")).toBe(11);
		expect(n(io, "SELECT COUNT(*) AS n FROM media_usage WHERE entity_type = 'quote_image' AND field = 'image'")).toBe(11);
		expect(n(io, "SELECT COUNT(*) AS n FROM audit_log WHERE action = 'media.upload'")).toBe(11);
		expect(n(io, "SELECT COUNT(*) AS n FROM audit_log WHERE action = 'quote_image.create'")).toBe(11);
		expect(n(io, "SELECT COUNT(*) AS n FROM audit_log WHERE user_id IS NULL")).toBe(22);

		const rows = io.read("SELECT q.id, q.title, q.position, m.r2_key, m.mime, m.width, m.height, m.size_bytes, m.version, m.checksum, m.title AS mtitle, m.uploaded_by, m.folder_id FROM quote_image q JOIN media m ON m.id = q.media_id ORDER BY q.position");
		expect(rows.map((r) => r.id)).toEqual(["quote-1", "quote-2", "quote-3", "quote-4", "quote-5", "quote-6", "quote-7", "quote-8", "quote-9", "quote-10", "quote-12"]);
		expect(rows.map((r) => Number(r.position))).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
		expect(rows[7].title).toBe("Về bên Thầy");
		for (const row of rows) {
			expect(String(row.r2_key)).toMatch(/^cms\/media-[0-9a-z]+\/v1\/thang-\d\d-[a-z-]+\.webp$/);
			expect(row.mime).toBe("image/webp");
			expect([Number(row.width), Number(row.height), Number(row.size_bytes), Number(row.version)]).toEqual([1080, 1350, 48, 1]);
			expect(String(row.checksum)).toMatch(/^[0-9a-f]{64}$/);
			expect(row.uploaded_by).toBeNull();
			expect(row.folder_id).toBeNull();
			expect(row.mtitle).toBe(row.title);
			expect(readFileSync(join(r2, "s2-cnv03", String(row.r2_key))).length).toBe(48);
		}

		const state = JSON.stringify([io.read("SELECT * FROM media ORDER BY id"), io.read("SELECT * FROM quote_image ORDER BY id"), n(io, "SELECT COUNT(*) AS n FROM audit_log")]);
		const second = run(io, src, true);
		expect(second.code).toBe(0);
		expect(second.out).toContain("đã có: quote-1");
		expect(second.out).not.toContain("đã ghi:");
		expect(JSON.stringify([io.read("SELECT * FROM media ORDER BY id"), io.read("SELECT * FROM quote_image ORDER BY id"), n(io, "SELECT COUNT(*) AS n FROM audit_log")])).toBe(state);
	});

	it("checksum đã có trong media thì dùng lại, không đưa tệp lên kho và không tạo media mới", () => {
		const { io, r2 } = world();
		const src = sourceDir();
		const { items } = loadItems(src, null);
		const target = items.find((i) => i.month === 3)!;
		io.write([
			`INSERT INTO media (id, r2_key, filename, mime, width, height, size_bytes, checksum, created_at, title) VALUES ('media-cu', 'cms/media-cu/v1/cu.webp', 'cu.webp', 'image/webp', 1080, 1350, 48, '${target.checksum}', '2026-01-01T00:00:00.000Z', 'Ảnh cũ')`,
		]);
		const result = run(io, src, true);
		expect(result.code).toBe(0);
		expect(n(io, "SELECT COUNT(*) AS n FROM media")).toBe(11);
		expect(io.read("SELECT media_id FROM quote_image WHERE id = 'quote-3'")[0].media_id).toBe("media-cu");
		expect(io.read("SELECT entity_id FROM media_usage WHERE media_id = 'media-cu'")[0].entity_id).toBe("quote-3");
		expect(n(io, "SELECT COUNT(*) AS n FROM audit_log WHERE action = 'media.upload'")).toBe(10);
		expect(existsSync(join(r2, "s2-cnv03", "cms", "media-cu"))).toBe(false);
	});

	it("dữ liệu thật: 12 dòng quote_image cũ trỏ tới ảnh tĩnh -> chuyển sang thư viện, giữ id, tiêu đề, vị trí; quote-11 để nguyên", () => {
		const { io } = world();
		const seed: string[] = [];
		NAMES.forEach((name, i) => {
			const month = i + 1;
			seed.push(
				`INSERT INTO media (id, url, filename) VALUES ('cu-${month}', '/images/lich-tu-hoc/quotes/${name}.jpg', '${name}.jpg')`,
				`INSERT INTO quote_image (id, title, media_id, position) VALUES ('quote-${month}', 'Tiêu đề cũ ${month}', 'cu-${month}', ${i})`,
				`INSERT INTO media_usage (media_id, entity_type, entity_id, field) VALUES ('cu-${month}', 'quote_image', 'quote-${month}', 'image')`,
			);
		});
		io.write(seed);
		const src = sourceDir();
		const dry = run(io, src, false);
		expect(dry.code).toBe(0);
		expect(dry.out).toContain("chuyển sang ảnh trong thư viện");
		expect(dry.out).toContain("(không đụng tới) quote-11");
		expect(n(io, "SELECT COUNT(*) AS n FROM media")).toBe(12);

		expect(run(io, src, true).code).toBe(0);
		expect(n(io, "SELECT COUNT(*) AS n FROM quote_image")).toBe(12);
		expect(n(io, "SELECT COUNT(*) AS n FROM media")).toBe(23);
		const rows = io.read("SELECT id, title, position, media_id FROM quote_image ORDER BY position");
		expect(rows.map((r) => r.title)).toEqual(NAMES.map((_, i) => `Tiêu đề cũ ${i + 1}`));
		expect(rows.map((r) => Number(r.position))).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
		expect(rows.filter((r) => String(r.media_id).startsWith("cu-")).map((r) => r.id)).toEqual(["quote-11"]);
		expect(n(io, "SELECT COUNT(*) AS n FROM media_usage WHERE entity_type = 'quote_image'")).toBe(12);
		expect(n(io, "SELECT COUNT(*) AS n FROM media_usage u JOIN media m ON m.id = u.media_id WHERE u.entity_type = 'quote_image' AND m.r2_key LIKE 'cms/%'")).toBe(11);
		expect(n(io, "SELECT COUNT(*) AS n FROM audit_log WHERE action = 'quote_image.update'")).toBe(11);
		expect(n(io, "SELECT COUNT(*) AS n FROM audit_log WHERE action = 'quote_image.create'")).toBe(0);

		const state = JSON.stringify([io.read("SELECT * FROM media ORDER BY id"), io.read("SELECT * FROM quote_image ORDER BY id"), n(io, "SELECT COUNT(*) AS n FROM audit_log")]);
		expect(run(io, src, true).code).toBe(0);
		expect(JSON.stringify([io.read("SELECT * FROM media ORDER BY id"), io.read("SELECT * FROM quote_image ORDER BY id"), n(io, "SELECT COUNT(*) AS n FROM audit_log")])).toBe(state);
	});

	it("dòng quote-N đã có nhưng trỏ tới ảnh khác thì dừng, không ghi gì", () => {
		const { io } = world();
		io.write([
			`INSERT INTO media (id, r2_key, filename, checksum, created_at) VALUES ('media-khac', 'cms/media-khac/v1/k.webp', 'k.webp', 'abc', '2026-01-01T00:00:00.000Z')`,
			`INSERT INTO media (id, r2_key, filename, checksum, created_at) VALUES ('media-x', 'cms/media-x/v1/x.webp', 'x.webp', '${loadItems(sourceDir(), null).items.find((i) => i.month === 2)!.checksum}', '2026-01-01T00:00:00.000Z')`,
			`INSERT INTO quote_image (id, title, media_id, position) VALUES ('quote-2', 'khác', 'media-khac', 0)`,
		]);
		const result = run(io, sourceDir(), true);
		expect(result.code).toBe(2);
		expect(result.err).toContain("quote-2");
		expect(n(io, "SELECT COUNT(*) AS n FROM media")).toBe(2);
		expect(n(io, "SELECT COUNT(*) AS n FROM audit_log WHERE action = 'media.upload'")).toBe(0);
	});

	it("đưa tệp lên kho lỗi thì dừng và không ghi DB cho ảnh đó", () => {
		const { io } = world();
		const failing: Io = {
			...io,
			put: (key, file, mime) => {
				if (key.includes("thang-03")) throw new Error("R2 hỏng");
				io.put(key, file, mime);
			},
		};
		const result = run(failing, sourceDir(), true);
		expect(result.code).toBe(4);
		expect(result.err).toContain("R2 hỏng");
		expect(n(io, "SELECT COUNT(*) AS n FROM quote_image")).toBe(2);
		expect(n(io, "SELECT COUNT(*) AS n FROM media")).toBe(2);
		// chạy lại sau khi kho khỏe: làm tiếp phần còn lại
		expect(run(io, sourceDir(), true).code).toBe(0);
		expect(n(io, "SELECT COUNT(*) AS n FROM quote_image")).toBe(11);
	});

	it("ghi DB lỗi thì in lệnh dọn tệp đã lên kho", () => {
		const { io } = world();
		const failing: Io = { ...io, write: () => { throw new Error("D1 hỏng"); } };
		const result = run(failing, sourceDir(), true);
		expect(result.code).toBe(5);
		expect(result.err).toContain("D1 hỏng");
		expect(result.err.split("\\").join("/")).toContain("s2-cnv03/cms/media-");
	});

	it("thư mục media không tồn tại thì dừng", () => {
		const { io } = world();
		expect(run(io, sourceDir(), true, { folderId: "mfold-khong-co" }).code).toBe(2);
	});

	it("đặt ảnh vào thư mục media khi có --folder", () => {
		const { io } = world();
		io.write([`INSERT INTO media_folder (id, name, slug, position) VALUES ('mfold-1', 'Slide', 'slide', 0)`]);
		expect(run(io, sourceDir(), true, { folderId: "mfold-1" }).code).toBe(0);
		expect(n(io, "SELECT COUNT(*) AS n FROM media WHERE folder_id = 'mfold-1'")).toBe(11);
	});
});

describe("12 tệp thật của V3 (bỏ qua nếu không có)", () => {
	const real = "E:/tlhp-sl-v3/public/images/lich-tu-hoc/quotes";
	it.skipIf(!existsSync(real))("11 ảnh, tháng 11 gộp vào tháng 8", () => {
		const { io } = world();
		expect(run(io, real, true).code).toBe(0);
		expect(n(io, "SELECT COUNT(*) AS n FROM quote_image")).toBe(11);
		expect(n(io, "SELECT COUNT(*) AS n FROM media")).toBe(11);
		expect(n(io, "SELECT COUNT(*) AS n FROM quote_image WHERE id = 'quote-11'")).toBe(0);
	});
});
