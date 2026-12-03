// Cứng hóa trang Trí Tuệ Phật Pháp: header của xem thử, khóa PREVIEW_SECRET, API công khai (dựng 12 mục, muc, phanh), chuyển hướng mã sai,
// một quy tắc loại, bộ thứ 51, CSS tách riêng và cấp tiêu đề.
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { NextRequest } from "next/server";
import nextConfig from "../../next.config";
import { GET } from "@/app/api/public/tri-tue/route";
import { kindHref } from "@/features/tri-tue/model";
import { isKnownMuc, kindOfSlug, subPage } from "@/features/tri-tue-sub/query";
import { seriesOfPost } from "@/features/tri-tue-sub/source";
import { TRI_TUE_PREVIEW, readTriTuePreview } from "@/lib/tlhp-site/triTuePreview";
import { createD1Repository } from "@/lib/tlhp-content/sources/d1";
import type { ContentRepository, PostSummary } from "@/lib/tlhp-content/types";
import { overLimit } from "@/lib/rate-limit";
import { livePost } from "@/lib/v3-live";
import { TRI_TUE_SECTION } from "@/lib/wisdom";
import { createFakeD1 } from "../helpers/d1";

const read = (file: string) => readFileSync(file, "utf8").replace(/\r\n/g, "\n");
type Rule = { source: string; has?: { type: string; key?: string; value?: string }[]; headers?: { key: string; value: string }[]; destination?: string };

// ── 1. header của xem thử theo query ──────────────────────────────────────────────────────────────────────────────

test("?xem-thu=<mã> không lưu đệm: có luật header theo query ở đường dẫn gốc, và luật rewrite dùng đúng query ấy", async () => {
	const headers = (await nextConfig.headers!()) as Rule[];
	const rule = headers.find((r) => r.source === "/tri-tue-phat-phap" && r.has?.some((c) => c.type === "query" && c.key === "xem-thu"));
	assert.ok(rule, "thiếu luật header cho /tri-tue-phat-phap?xem-thu");
	assert.deepEqual(rule.headers, [{ key: "Cache-Control", value: "private, no-store" }]);
	// Trang thường (không có query) KHÔNG bị luật no-store: mọi luật có source này phải có điều kiện query.
	for (const r of headers.filter((x) => x.source === "/tri-tue-phat-phap")) assert.ok(r.has?.some((c) => c.type === "query"), "trang thường vẫn lưu đệm được");
	assert.ok(headers.some((r) => r.source === "/tri-tue-phat-phap/xem-thu" && r.headers?.some((h) => h.value === "private, no-store")), "đường đích cũng no-store");
	// Referrer-Policy vẫn đến từ luật chung (áp mọi đường dẫn, gồm cả trang này).
	const common = headers.find((r) => r.source === "/:path*" && !r.has && r.headers?.some((h) => h.key === "Referrer-Policy"));
	assert.equal(common?.headers?.find((h) => h.key === "Referrer-Policy")?.value, "strict-origin-when-cross-origin");
	const rewrites = (await nextConfig.rewrites!()) as { beforeFiles: Rule[] };
	const rewrite = rewrites.beforeFiles.find((r) => r.source === "/tri-tue-phat-phap");
	assert.equal(rewrite?.destination, "/tri-tue-phat-phap/xem-thu?ma=:ma");
	assert.ok(rewrite?.has?.some((c) => c.type === "query" && c.key === "xem-thu"));
});

// ── 2. PREVIEW_SECRET ─────────────────────────────────────────────────────────────────────────────────────────────

const sign = (secret: string, exp = Date.now() + 60_000) => {
	const payload = Buffer.from(JSON.stringify([TRI_TUE_PREVIEW.kind, TRI_TUE_PREVIEW.id, 0, exp])).toString("base64url");
	return `${payload}.${createHmac("sha256", secret).update(`preview:${payload}`).digest("base64url")}`;
};
const repo = { getTriTueSettings: async () => ({ header: { title: "Nháp" } }) };

async function withEnv<T>(env: Record<string, string | undefined>, run: () => Promise<T>): Promise<T> {
	const saved = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
	const put = (values: Record<string, string | undefined>) => {
		for (const [k, v] of Object.entries(values)) {
			if (v === undefined) delete process.env[k];
			else process.env[k] = v;
		}
	};
	put(env);
	try {
		return await run();
	} finally {
		put(saved);
	}
}

test("mã xem thử chỉ kiểm bằng PREVIEW_SECRET: ADMIN_JWT_SECRET không còn được đọc, thiếu PREVIEW_SECRET thì từ chối mọi mã", async () => {
	const P = "preview-secret-thu-nghiem-0123456789abcdef";
	const A = "admin-jwt-secret-thu-nghiem-0123456789abcdef";
	assert.deepEqual(await withEnv({ PREVIEW_SECRET: P, ADMIN_JWT_SECRET: A }, () => readTriTuePreview(sign(P), { repo })), { header: { title: "Nháp" } });
	assert.equal(await withEnv({ PREVIEW_SECRET: P, ADMIN_JWT_SECRET: A }, () => readTriTuePreview(sign(A), { repo })), null, "mã ký bằng khóa đăng nhập bị từ chối");
	assert.equal(await withEnv({ PREVIEW_SECRET: undefined, ADMIN_JWT_SECRET: A }, () => readTriTuePreview(sign(A), { repo })), null, "chỉ có ADMIN_JWT_SECRET: từ chối");
	assert.equal(await withEnv({ PREVIEW_SECRET: undefined, ADMIN_JWT_SECRET: undefined }, () => readTriTuePreview(sign(P), { repo })), null, "không có khóa nào: từ chối");
	const code = read("src/lib/tlhp-site/triTuePreview.ts").split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
	assert.doesNotMatch(code, /ADMIN_JWT_SECRET/);
});

// ── 3. API công khai ──────────────────────────────────────────────────────────────────────────────────────────────

const cat = (slug: string, name = slug) => ({ slug, name });
const summary = (id: string, slug: string): PostSummary =>
	({ id, slug: `bai-${id}`, title: `Bài ${id}`, subtitle: "", section: TRI_TUE_SECTION, category: cat(slug), author: "", publishedDate: "2026-01-05", views: 0, thumbnail: null, banner: null, summary: "", galleryCount: 0, pinned: false }) as PostSummary;

test("subPage chỉ dựng thẻ (postToItem) cho 12 mục của trang, không dựng cả danh sách", async () => {
	const built = new Set<string>();
	const posts = Array.from({ length: 80 }, (_, i) => {
		const post = summary(`a${i}`, "phap-am");
		Object.defineProperty(post, "thumbnail", { get: () => (built.add(post.id), null), enumerable: true });
		return post;
	});
	const fake = {
		async listPosts(query: { page?: number; pageSize?: number } = {}) {
			const size = query.pageSize ?? 12;
			const page = query.page ?? 1;
			return { items: posts.slice((page - 1) * size, page * size), total: posts.length, page, pageSize: size, pageCount: Math.ceil(posts.length / size) };
		},
		async listCategories() {
			return [{ ...cat("phap-am"), count: 80 }];
		},
		async listSeries() {
			return [];
		},
	} as unknown as ContentRepository;
	const page = await subPage({ kind: "audio" }, fake);
	assert.equal(page.items.length, 12);
	assert.equal(page.total, 80);
	assert.equal(built.size, 12, `dựng ${built.size} thẻ`);
	built.clear();
	const searched = await subPage({ kind: "audio", q: "bai a7" }, fake);
	assert.ok(searched.total > 0 && searched.total <= 12);
	assert.ok(built.size <= 12);
});

test("isKnownMuc: chỉ nhận slug có trong listCategories của section (còn bài), rỗng là không lọc, lỗi đọc là không nhận", async () => {
	const fake = { listCategories: async () => [{ ...cat("cau-chuyen"), count: 3 }, { ...cat("rong"), count: 0 }] } as unknown as ContentRepository;
	assert.equal(await isKnownMuc(fake, ""), true);
	assert.equal(await isKnownMuc(fake, "cau-chuyen"), true);
	assert.equal(await isKnownMuc(fake, "rong"), false);
	assert.equal(await isKnownMuc(fake, "khong-co"), false);
	const broken = {
		listCategories: async () => {
			throw new Error("x");
		},
	} as unknown as ContentRepository;
	assert.equal(await isKnownMuc(broken, "cau-chuyen"), false);
});

test("API /api/public/tri-tue: phanh theo người dùng cho MỌI yêu cầu (không chỉ có q), 429 không lưu đệm; tìm kiếm có phanh chặt hơn", async () => {
	const request = (ip: string, query = "") => new NextRequest(`http://localhost/api/public/tri-tue${query}`, { headers: { "cf-connecting-ip": ip } });
	// Dùng hết hạn mức chung của một người (cùng bộ đếm trong isolate) rồi gọi: bị chặn trước khi đọc kho.
	for (let i = 0; i < 120; i++) assert.equal(await overLimit(request("203.0.113.9"), "tri-tue", 120), false);
	const blocked = await GET(request("203.0.113.9", "?kind=audio&trang=2"));
	assert.equal(blocked.status, 429);
	assert.equal(blocked.headers.get("Cache-Control"), "no-store");
	assert.equal(blocked.headers.get("Retry-After"), "60");
	for (let i = 0; i < 40; i++) assert.equal(await overLimit(request("203.0.113.10"), "tri-tue-search", 40), false);
	const search = await GET(request("203.0.113.10", "?q=vu+lan"));
	assert.equal(search.status, 429, "có q: phanh tìm kiếm");
	const src = read("src/app/api/public/tri-tue/route.ts");
	assert.ok(src.indexOf('overLimit(request, "tri-tue"') < src.indexOf("subRepo()"), "phanh chung chạy trước khi đọc kho");
	assert.ok(src.indexOf("isKnownMuc(") > src.indexOf("subRepo()") && src.indexOf("isKnownMuc(") < src.indexOf("subPage("), "muc được kiểm trước khi dựng danh sách");
	assert.match(src, /status: 400/);
});

// ── 4. mã xem thử sai ─────────────────────────────────────────────────────────────────────────────────────────────

test("trang xem thử: mã sai hay hết hạn thì redirect về /tri-tue-phat-phap, không dựng động cả trang", () => {
	const page = read("src/app/(public)/tri-tue-phat-phap/xem-thu/page.tsx");
	assert.match(page, /import \{ redirect \} from 'next\/navigation'/);
	assert.match(page, /if \(!draft\) redirect\('\/tri-tue-phat-phap'\)/);
	assert.ok(page.indexOf("redirect('/tri-tue-phat-phap')") < page.indexOf("loadTriTuePage("), "chuyển hướng trước khi dựng trang");
	assert.match(page, /noindex: true/);
});

// ── 5. một quy tắc loại ───────────────────────────────────────────────────────────────────────────────────────────

test("trang chính và trang con dùng cùng một quy tắc loại: `an-pham-sach-2` là bài viết ở cả hai nơi", () => {
	assert.equal(kindOfSlug("an-pham-sach-2"), "article");
	assert.equal(kindOfSlug("an-pham-sach"), "book");
	const cats = [{ slug: "an-pham-sach-2", name: "x", count: 9 }];
	assert.equal(kindHref("book", cats), "/tri-tue-phat-phap/an-pham-sach", "không còn coi là sách");
	assert.equal(kindHref("article", cats), "/tri-tue-phat-phap/an-pham-sach-2");
	assert.doesNotMatch(read("src/features/tri-tue/model.ts"), /kindOfCategory/);
});

// ── 6. bộ thứ 51 ──────────────────────────────────────────────────────────────────────────────────────────────────

test("bài thuộc bộ thứ 51 vẫn có khối bộ, lấy từ series của bài, không quét các bộ", async () => {
	const db = createFakeD1();
	db.insert("category", { id: "c1", slug: "phap-am", name: "Pháp Âm", kind: "post", section: TRI_TUE_SECTION });
	db.exec("create table series (id text primary key, slug text, section text, title text, description text default '', cover_media_id text, position integer default 0, status text default 'published', deleted_at text); alter table post add series_id text; alter table post add series_position integer default 0;");
	for (let i = 1; i <= 60; i++) {
		db.insert("series", { id: `s${i}`, slug: `bo-${i}`, section: TRI_TUE_SECTION, title: `Bộ ${i}`, position: i });
		db.insert("post", { id: `p${i}`, slug: `phan-${i}`, title: `Phần ${i}`, section: TRI_TUE_SECTION, category_id: "c1", published_date: "2026-05-01", series_id: `s${i}`, series_position: 1 });
		db.insert("post", { id: `q${i}`, slug: `phan-${i}-b`, title: `Phần ${i} b`, section: TRI_TUE_SECTION, category_id: "c1", published_date: "2026-05-02", series_id: `s${i}`, series_position: 2 });
	}
	const real = createD1Repository(db);
	let listed = 0;
	const spy = { ...real, listSeries: async (s: string) => (listed++, real.listSeries(s)) } as ContentRepository;
	const post = await livePost("phan-51", TRI_TUE_SECTION, real);
	assert.equal(post?.series?.slug, "bo-51", "toPostRecord giữ series của bài");
	const detail = await seriesOfPost(spy, post!);
	assert.equal(detail?.slug, "bo-51");
	assert.deepEqual(detail?.parts.map((p) => p.id), ["p51", "q51"]);
	assert.equal(listed, 0, "không quét danh sách bộ");
	// Bài không thuộc bộ nào (D1 đã có bảng series): null ngay, cũng không quét.
	db.insert("post", { id: "x1", slug: "le-loi", title: "Lẻ", section: TRI_TUE_SECTION, category_id: "c1", published_date: "2026-05-03" });
	const alone = await livePost("le-loi", TRI_TUE_SECTION, createD1Repository(db));
	assert.equal(await seriesOfPost(spy, alone!), null);
	assert.equal(listed, 0);
	// Nguồn không nói gì về bộ (series vắng mặt): dò hết các bộ, không còn giới hạn 50.
	const found = await seriesOfPost(spy, { id: "p58" });
	assert.equal(found?.slug, "bo-58");
	assert.equal(listed, 1);
});

// ── 8. CSS ────────────────────────────────────────────────────────────────────────────────────────────────────────

test("trang bài thường không nạp CSS của trang con: SeriesNav và series-nav.css riêng, tri-tue*.css chỉ ở trang con và trang bộ", () => {
	const slugPage = read("src/app/(public)/tri-tue-phat-phap/[slug]/page.tsx");
	assert.doesNotMatch(slugPage, /from ['"]@\/features\/tri-tue-sub\/pages['"]/, "[slug] không import tĩnh pages.tsx");
	assert.match(slugPage, /await import\('@\/features\/tri-tue-sub\/pages'\)/);
	assert.match(slugPage, /from '@\/features\/tri-tue-sub\/SeriesNav'/);
	const nav = read("src/features/tri-tue-sub/SeriesNav.tsx");
	assert.deepEqual([...nav.matchAll(/import "([^"]+\.css)"/g)].map((m) => m[1]), ["./series-nav.css"]);
	assert.doesNotMatch(read("src/features/tri-tue-sub/meta.ts"), /\.css/);
	const pages = read("src/features/tri-tue-sub/pages.tsx");
	assert.match(pages, /import "@\/features\/tri-tue\/tri-tue\.css"/);
	assert.match(pages, /import "\.\/tri-tue-sub\.css"/);
	assert.ok(statSync("src/features/tri-tue-sub/series-nav.css").size < 4096, "CSS của khối bộ nhỏ");
	assert.doesNotMatch(read("src/features/tri-tue-sub/tri-tue-sub.css"), /^\.tt-sub-(nav|step)/m, "không còn lớp nav trong tri-tue-sub.css");
	assert.match(read("src/features/tri-tue-sub/series-nav.css"), /\.tt-sub-step\.is-next/);
});

// ── 9. cấp tiêu đề ────────────────────────────────────────────────────────────────────────────────────────────────

test("cấp tiêu đề không nhảy h1 → h3: có h2 (ẩn) ở trang con và trang bộ; h3 của thẻ nằm trong div, không trong span", () => {
	assert.match(read("src/features/tri-tue-sub/SubList.tsx"), /<h2 className="tt-sub-vh">/);
	assert.match(read("src/features/tri-tue-sub/pages.tsx"), /<h2 className="tt-sub-vh">Các phần của bộ<\/h2>/);
	const cards = read("src/features/tri-tue-sub/cards.tsx");
	assert.doesNotMatch(cards, /<span className="tt-sub-(card|row)-body">/);
	assert.equal([...cards.matchAll(/<div className="tt-sub-(card|row)-body">/g)].length, 2);
});
