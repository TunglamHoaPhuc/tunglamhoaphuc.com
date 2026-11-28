// A stand-in for the Trí Tuệ Phật Pháp admin API (tasks/trang-tri-tue-hop-dong.md), for the pages' tests while the real routes are
// not on this branch. It answers only `tri-tue/**`, `series/**` and the post search of the Trí Tuệ Phật Pháp section; everything
// else (sign-in, /auth/me, the rest of the admin) goes through to the real server. Set TT_REAL_API=1 to skip it and test the real routes.
import type { Page, Route } from "@playwright/test";

type Block = { block: string; key: string; label: string; live: unknown; draft: unknown; hasDraft: boolean };
type Part = { id: string; title: string; position: number; kind: string; date: string };
type Series = { id: string; slug: string; title: string; description: string; coverMediaId: string | null; status: string; version: number; parts: Part[] };

export const POSTS = [
	{ id: "p1", title: "Pháp âm Kinh Địa Tạng", kind: "audio", date: "2026-11-01" },
	{ id: "p2", title: "Bài giảng về Bát Chánh Đạo", kind: "article", date: "2026-10-20" },
	{ id: "p3", title: "Video Lễ Vu Lan", kind: "video", date: "2026-08-30" },
	{ id: "p4", title: "Sách Đi Qua Khổ Vui", kind: "book", date: "2026-05-01" },
];

const LABELS: Record<string, string> = { header: "Đầu trang", layout: "Bố cục", featured: "Nổi bật", book: "Sách & Ấn phẩm", article: "Bài viết", audio: "Pháp âm", video: "Video", reading: "Phòng đọc", invite: "Cuối trang" };

export type TriTueMock = ReturnType<typeof createMock>;

export function createMock() {
	const blocks = new Map<string, Block>(Object.entries(LABELS).map(([block, label]) => [block, { block, key: `page.tri-tue.${block}`, label, live: null, draft: null, hasDraft: false }]));
	const series = new Map<string, Series>();
	const log: { method: string; path: string; body: unknown }[] = [];
	let counter = 0;
	const warnings = [{ block: "featured", message: "Một mục ghim trỏ tới bài đã bị xóa hoặc ẩn, trang công khai sẽ bỏ qua mục đó." }];

	const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
	const ok = (route: Route, data: unknown, meta?: unknown) => json(route, 200, meta ? { data, meta } : { data });
	const fail = (route: Route, status: number, code: string, message: string, fields?: Record<string, string>) => json(route, status, { error: { code, message, ...(fields ? { fields } : {}) } });
	const detail = (item: Series) => ({ ...item, coverUrl: null, posts: item.parts });

	async function handle(route: Route) {
		const request = route.request();
		const url = new URL(request.url());
		const path = url.pathname.replace("/api/quan-tri/v1/", "");
		const method = request.method();
		let body: Record<string, unknown>;
		try {
			body = request.postDataJSON() ?? {};
		} catch {
			body = {};
		}

		if (path === "posts" && url.searchParams.get("section") === "tri-tue-phat-phap") {
			const q = (url.searchParams.get("q") ?? "").toLowerCase();
			const rows = POSTS.filter((post) => post.title.toLowerCase().includes(q)).map((post) => ({ id: post.id, title: post.title, publishedDate: post.date }));
			return ok(route, rows, { page: 1, pageSize: 10, total: rows.length });
		}
		if (!path.startsWith("tri-tue") && !path.startsWith("series")) return route.fallback();
		log.push({ method, path: path + (url.search || ""), body });

		// ---- tri-tue
		if (path === "tri-tue" && method === "GET") {
			return ok(route, { blocks: [...blocks.values()], media: {}, defaults: {}, counts: { book: 3, article: 12, audio: 7, video: 5 }, warnings, pinTitles: { "post:p1": POSTS[0].title } });
		}
		if (path === "tri-tue/pin-options") {
			const q = (url.searchParams.get("q") ?? "").toLowerCase();
			const type = url.searchParams.get("type") === "series" ? "series" : "post";
			const rows = type === "series" ? [...series.values()].map((item) => ({ type, id: item.id, title: item.title, kind: "audio", date: "2026-11-02" })) : POSTS.map((post) => ({ type, id: post.id, title: post.title, kind: post.kind, date: post.date }));
			return ok(route, rows.filter((row) => row.title.toLowerCase().includes(q)).slice(0, 20));
		}
		if (path === "tri-tue/preview-token" && method === "POST") return ok(route, { url: "/tri-tue-phat-phap?xem-thu=mau-thu", expiresAt: new Date(Date.now() + 1_800_000).toISOString() });
		const blockMatch = /^tri-tue\/(\w+)(\/draft)?$/.exec(path);
		if (blockMatch && blocks.has(blockMatch[1])) {
			const block = blocks.get(blockMatch[1])!;
			if (method === "DELETE" && blockMatch[2]) {
				block.draft = null;
				block.hasDraft = false;
				return route.fulfill({ status: 204 });
			}
			if (method === "PUT" && !blockMatch[2]) {
				const value = body.value as Record<string, unknown>;
				if (block.block === "header" && !String(value?.title ?? "").trim()) return fail(route, 400, "validation", "Dữ liệu chưa hợp lệ.", { title: "Nhập tiêu đề." });
				if (body.publish) {
					block.live = value;
					block.draft = null;
					block.hasDraft = false;
				} else {
					block.draft = value;
					block.hasDraft = true;
				}
				return ok(route, block);
			}
		}

		// ---- series
		if (path === "series" && method === "GET") return ok(route, [...series.values()].map((item) => ({ id: item.id, slug: item.slug, title: item.title, status: item.status, partCount: item.parts.length, coverUrl: null })));
		if (path === "series" && method === "POST") {
			const title = String(body.title ?? "").trim();
			if (!title) return fail(route, 400, "validation", "Dữ liệu chưa hợp lệ.", { title: "Nhập tên bộ." });
			counter += 1;
			const item: Series = { id: `s${counter}`, slug: String(body.slug || title.toLowerCase().replace(/\s+/g, "-")), title, description: String(body.description ?? ""), coverMediaId: null, status: String(body.status ?? "published"), version: 1, parts: [] };
			series.set(item.id, item);
			return ok(route, detail(item));
		}
		if (path === "series/options") return ok(route, [...series.values()].map((item) => ({ id: item.id, title: item.title, slug: item.slug })));
		const partsMatch = /^series\/([\w-]+)\/parts$/.exec(path);
		const oneMatch = /^series\/([\w-]+)$/.exec(path);
		const target = series.get((partsMatch ?? oneMatch)?.[1] ?? "");
		if ((partsMatch || oneMatch) && !target) return fail(route, 404, "not_found", "Không tìm thấy bộ.");
		if (target && oneMatch) {
			if (method === "GET") return ok(route, detail(target));
			if (method === "DELETE") {
				series.delete(target.id);
				return route.fulfill({ status: 204 });
			}
			if (method === "PUT") {
				if (body.version !== target.version) return fail(route, 409, "conflict", "Bộ đã được sửa ở nơi khác.");
				Object.assign(target, { title: body.title, slug: body.slug || target.slug, description: body.description, status: body.status });
				target.version += 1;
				return ok(route, detail(target));
			}
		}
		if (target && partsMatch && method === "PUT") {
			if (body.version !== target.version) return fail(route, 409, "conflict", "Bộ đã được sửa ở nơi khác.");
			target.parts = (body.postIds as string[]).map((id, index) => {
				const post = POSTS.find((item) => item.id === id)!;
				return { id, title: post.title, position: index + 1, kind: post.kind, date: post.date };
			});
			target.version += 1;
			return ok(route, detail(target));
		}
		return fail(route, 404, "not_found", `Mock: không có ${method} ${path}`);
	}

	return {
		blocks,
		series,
		log,
		/** What the real routes answer to the same calls (the last call of this kind). */
		last: (method: string, pathPrefix: string) => [...log].reverse().find((entry) => entry.method === method && entry.path.startsWith(pathPrefix)),
		/** Someone else saved the series: its version moves on. */
		bump: (id: string) => {
			series.get(id)!.version += 1;
		},
		install: (page: Page) => page.route((url) => url.pathname.startsWith("/api/quan-tri/v1/"), handle),
	};
}
