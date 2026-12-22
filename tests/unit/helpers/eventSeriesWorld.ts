// The world of the RV-33 tests: contentWorld plus an event type, a fixed clock, one series and a holding with everything filled in, and
// a way to make the n-th write batch fail (before it lands, or after it landed but before the answer came back).
import type { AdminDb, AdminStmt } from "../../../src/admin/db";
import { emptyDoc, emptyTalk, type EventDoc } from "../../../src/libs/eventSeries/document";
import { contentWorld } from "./contentWorld";

export type Raw = Record<string, unknown>;
export const NOW = "2026-09-01T03:00:00.000Z";

export async function eventSeriesWorld() {
	const w = await contentWorld();
	const clock = { now: new Date(NOW) };
	w.deps.now = () => clock.now;
	w.raw.prepare("INSERT INTO category (id, kind, section, slug, name, position) VALUES ('event::khoa-le', 'event', '', 'khoa-le', 'Khóa Lễ', 1)").run();
	const get = (sql: string, ...args: (string | number | null)[]) => ({ ...(w.raw.prepare(sql).get(...args) as Raw) });
	const all = (sql: string, ...args: (string | number | null)[]) => (w.raw.prepare(sql).all(...args) as Raw[]).map((row) => ({ ...row }));
	const count = (from: string, ...args: (string | number | null)[]) => get(`SELECT COUNT(*) AS n FROM ${from}`, ...args).n as number;
	return { ...w, clock, get, all, count };
}
export type EventSeriesWorld = Awaited<ReturnType<typeof eventSeriesWorld>>;
export type Client = Awaited<ReturnType<EventSeriesWorld["as"]>>;

/** Three days in August, all three stages filled in: one event, one news post with two pictures, one talk with sound. */
export const fullDoc = (over: Partial<EventDoc> = {}): EventDoc => ({
	...emptyDoc("Vu Lan 2026", "2026-08-14", "2026-08-16"),
	location: "Chánh điện",
	coverMediaId: "media-a",
	eventCategoryId: "event::khoa-le",
	description: "Khóa tu báo hiếu mùa Vu Lan.",
	introHtml: "<p>Kính mời quý Phật tử.</p>",
	sessions: [
		{ label: "Tụng kinh", date: "2026-08-14", start: "08:00", end: "10:30" },
		{ label: "", date: "2026-08-15", start: "19:00", end: "" },
	],
	talks: [
		{
			...emptyTalk("bai-1"),
			title: "Ý nghĩa Vu Lan",
			speaker: "Thầy trụ trì",
			audioUrl: "/anh-goc/audio/vu-lan.mp3",
			duration: "1:02:03",
			points: ["Hiếu là gốc", "Nhớ ơn <cha> & mẹ"],
			transcript: "[00:10] Kính thưa đại chúng\n<script>alert(1)</script>",
			quotes: [{ text: "Tâm hiếu là tâm Phật", time: "12:30" }],
		},
	],
	newsTitle: "Đại lễ Vu Lan 2026",
	newsCategoryId: "post:dong-chay-hoang-phap:cong-tu",
	newsHtml: "<p>Hơn một nghìn Phật tử về dự.</p>",
	gallery: [
		{ mediaId: "media-a", title: "Sen", caption: "" },
		{ mediaId: "media-b", title: "", caption: "Sân chùa" },
	],
	tags: ["Vu Lan 2026"],
	...over,
});

export async function newSeries(client: Client, title = "Vu Lan"): Promise<Raw> {
	const made = await client.call("POST", "event-series", { title });
	if (made.status !== 200) throw new Error(`series: ${JSON.stringify(made.json)}`);
	return made.data;
}

/** A holding with `doc` saved as its draft. */
export async function newHolding(client: Client, seriesId: string, doc: EventDoc = fullDoc()): Promise<{ id: string; version: number }> {
	const made = await client.call("POST", `event-series/${seriesId}/instances`, { title: doc.title, startDate: doc.startDate, endDate: doc.endDate });
	if (made.status !== 200) throw new Error(`instance: ${JSON.stringify(made.json)}`);
	return save(client, made.data.id, made.data.version, doc);
}

export async function save(client: Client, id: string, version: number, doc: EventDoc): Promise<{ id: string; version: number }> {
	const saved = await client.call("PUT", `event-instances/${id}`, { version, doc });
	if (saved.status !== 200) throw new Error(`save: ${JSON.stringify(saved.json)}`);
	return { id, version: saved.data.version };
}

/** Puts a counter in front of `batch`: the `failAt`-th write batch fails, either undone ("before") or done but not answered ("after"). */
export function breakable(w: EventSeriesWorld) {
	const real = w.deps.env.DB;
	const state = { seen: 0, failAt: 0, mode: "before" as "before" | "after" };
	const db: AdminDb = {
		prepare: (sql) => real.prepare(sql),
		batch: async (statements) => {
			state.seen++;
			if (state.seen === state.failAt && state.mode === "before") throw new Error("D1_ERROR: network connection lost");
			const result = await real.batch(statements);
			if (state.seen === state.failAt) throw new Error("D1_ERROR: network connection lost");
			return result;
		},
	};
	w.deps.env.DB = db;
	return {
		state,
		arm(failAt: number, mode: "before" | "after" = "before") {
			Object.assign(state, { seen: 0, failAt, mode });
		},
		disarm() {
			Object.assign(state, { seen: 0, failAt: 0 });
		},
	};
}

/** Makes the n-th write of the publish lock (`UPDATE event_instance SET publishing_at …`, sent alone with `.run()`) fail once. */
export function breakLock(w: EventSeriesWorld, failAt: number, mode: "before" | "after") {
	const real = w.deps.env.DB;
	const state = { seen: 0 };
	const wrap = (sql: string, statement: AdminStmt): AdminStmt => ({
		...statement,
		bind: (...values) => wrap(sql, statement.bind(...values)),
		run: async () => {
			if (!/^\s*UPDATE event_instance SET publishing_at/.test(sql) || ++state.seen !== failAt) return statement.run();
			if (mode === "after") await statement.run();
			throw new Error("D1_ERROR: network connection lost");
		},
	});
	w.deps.env.DB = { prepare: (sql) => wrap(sql, real.prepare(sql)), batch: (statements) => real.batch(statements) };
	return { state, off: () => void (w.deps.env.DB = real) };
}

/** Counts what D1 counts against "queries per Worker invocation": each statement sent alone, and each batch as one. */
export function countQueries(w: EventSeriesWorld) {
	const real = w.deps.env.DB;
	const state = { queries: 0 };
	const wrap = (statement: AdminStmt): AdminStmt => {
		const one = <T>(work: () => Promise<T>) => {
			state.queries++;
			return work();
		};
		return { ...statement, bind: (...values) => wrap(statement.bind(...values)), first: <T>() => one(() => statement.first<T>()), all: <T>() => one(() => statement.all<T>()), run: () => one(() => statement.run()) };
	};
	w.deps.env.DB = {
		prepare: (sql) => wrap(real.prepare(sql)),
		batch: (statements) => {
			state.queries++;
			return real.batch(statements);
		},
	};
	return { state, off: () => void (w.deps.env.DB = real) };
}
