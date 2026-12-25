// RV-13.4: what may leave the draft. The public site reads the column `approved`, so most of these ask that column what a visitor would get.
import { describe, expect, it } from "vitest";
import { DRAFTS, UNSURE } from "@/admin/translations/drafts";
import type { ArticleDoc, InterfaceDoc } from "@/admin/translations/documents";
import type { TranslationDetail } from "@/admin/translations/service";
import { FIXED_STRINGS, missingStrings, samePlaceholders } from "@/libs/translations/interface";
import { contentWorld, type ContentWorld } from "../helpers/contentWorld";
import { customAccount } from "../helpers/sec2";

const UI = (lang: string) => `translations/interface/ui/${lang}`;
const PAGE = (lang: string) => `translations/page/page-1/${lang}`;
type Reply = { status: number; data: TranslationDetail; error: { code: string; fields?: Record<string, string> } };
type Client = { call: (method: string, path: string, body?: unknown) => Promise<unknown> };
const ask = async (who: Client, method: string, path: string, body?: unknown) => (await who.call(method, path, body)) as Reply;
const approvedOf = (w: ContentWorld, kind: string, lang: string) => (w.raw.prepare("SELECT approved FROM translation WHERE kind = ? AND lang = ?").get(kind, lang) as { approved: string | null } | undefined)?.approved ?? null;

const PAGE_DOC: Partial<ArticleDoc> = { title: "History", subtitle: "", summary: "", contentHtml: "<p>The old temple</p>", milestones: [{ label: "1990", title: "Founded", description: "The Master came to the mountain" }] };

async function save(who: Client, path: string, doc: unknown) {
	const now = (await ask(who, "GET", path)).data;
	return ask(who, "PUT", path, { version: now.version, sourceHash: now.source.hash, doc });
}
const approve = async (who: Client, path: string, more: object = {}) => {
	const now = (await ask(who, "GET", path)).data;
	return ask(who, "POST", `${path}/approve`, { version: now.version, sourceHash: now.source.hash, ...more });
};
/** Every text of the interface with a stand-in translation. */
const fullDoc = (detail: TranslationDetail): InterfaceDoc => {
	if (detail.source.kind !== "interface") throw new Error("not the interface");
	return { strings: Object.fromEntries(detail.source.content.groups.flatMap((group) => group.items.map((item) => [item.source, `x ${[...item.source.matchAll(/\{\w+\}/g)].join(" ")}`]))), unsure: [] };
};

describe("translations: draft, approval, withdrawal", () => {
	it("keeps a draft out of the approved copy until somebody approves it", async () => {
		const w = await contentWorld();
		const editor = await w.as("editor@example.test");
		const saved = await save(editor, PAGE("en"), PAGE_DOC);
		expect(saved.status).toBe(200);
		expect(saved.data).toMatchObject({ state: "draft", version: 1, problems: [], translatedBy: { name: "Biên tập" } });
		expect(approvedOf(w, "page", "en")).toBeNull();

		expect((await approve(editor, PAGE("en"))).data).toMatchObject({ state: "approved", approvedBy: { name: "Biên tập" } });
		expect(JSON.parse(approvedOf(w, "page", "en")!)).toMatchObject({ title: "History", contentHtml: "<p>The old temple</p>" });

		// a new draft does not change what is out
		await save(editor, PAGE("en"), { ...PAGE_DOC, title: "SECRET DRAFT" });
		expect(approvedOf(w, "page", "en")).not.toContain("SECRET DRAFT");
		const detail = (await ask(editor, "GET", PAGE("en"))).data;
		expect(detail.state).toBe("approved-draft");

		const withdrawn = await ask(editor, "POST", `${PAGE("en")}/withdraw`, { version: detail.version });
		expect(withdrawn.status).toBe(200);
		expect(approvedOf(w, "page", "en")).toBeNull();
		expect((await ask(editor, "GET", PAGE("en"))).data).toMatchObject({ state: "draft", doc: { title: "SECRET DRAFT" } });
	});

	it("never writes to the Vietnamese original", async () => {
		const w = await contentWorld();
		const before = w.raw.prepare("SELECT * FROM page").all();
		const root = await w.as("root@example.test");
		await save(root, PAGE("en"), PAGE_DOC);
		await approve(root, PAGE("en"));
		expect(w.raw.prepare("SELECT * FROM page").all()).toEqual(before);
	});

	it("refuses an unfinished translation and says what is missing", async () => {
		const w = await contentWorld();
		const root = await w.as("root@example.test");
		await save(root, PAGE("en"), { ...PAGE_DOC, contentHtml: "", milestones: [] });
		const refused = await approve(root, PAGE("en"));
		expect([refused.status, refused.error.code]).toEqual([422, "incomplete"]);
		expect((await ask(root, "GET", PAGE("en"))).data.problems).toEqual(["Chưa dịch đủ: Dấu mốc.", "Chưa dịch: Nội dung."]);
	});

	it("tells when the original changed, and refuses to approve against an original nobody compared with", async () => {
		const w = await contentWorld();
		const root = await w.as("root@example.test");
		await save(root, PAGE("en"), PAGE_DOC);
		const seen = (await approve(root, PAGE("en"))).data;
		expect([seen.draftStale, seen.approvedStale]).toEqual([false, false]);
		w.raw.prepare("UPDATE page SET content_html = '<p>Chùa xưa, đoạn mới</p>' WHERE id = 'page-1'").run();
		const now = (await ask(root, "GET", PAGE("en"))).data;
		expect([now.draftStale, now.approvedStale]).toEqual([true, true]);
		const refused = await ask(root, "POST", `${PAGE("en")}/approve`, { version: now.version, sourceHash: seen.source.hash });
		expect([refused.status, refused.error.code]).toEqual([409, "source_changed"]);
	});

	it("stops the second of two people who opened the same draft", async () => {
		const w = await contentWorld();
		const root = await w.as("root@example.test");
		const editor = await w.as("editor@example.test");
		const seen = (await ask(root, "GET", PAGE("ja"))).data;
		const body = { version: seen.version, sourceHash: seen.source.hash, doc: PAGE_DOC };
		expect((await ask(root, "PUT", PAGE("ja"), body)).status).toBe(200);
		const late = await ask(editor, "PUT", PAGE("ja"), body);
		expect([late.status, late.error.code]).toEqual([409, "conflict"]);
	});

	it("cleans the HTML of a translated body like the body of a post", async () => {
		const w = await contentWorld();
		const saved = await save(await w.as("root@example.test"), PAGE("en"), { ...PAGE_DOC, contentHtml: '<p onclick="x()">Hi</p><script>alert(1)</script>' });
		expect((saved.data.doc as ArticleDoc).contentHtml).toBe("<p>Hi</p>");
	});

	it("writes a revision and an audit line with every change", async () => {
		const w = await contentWorld();
		const root = await w.as("root@example.test");
		await save(root, PAGE("en"), PAGE_DOC);
		await approve(root, PAGE("en"));
		expect(w.raw.prepare("SELECT COUNT(*) AS n FROM revision WHERE entity_type = 'translation'").get()).toEqual({ n: 2 });
		expect((w.raw.prepare("SELECT action FROM audit_log WHERE entity_type = 'translation' ORDER BY rowid").all() as { action: string }[]).map((row) => row.action)).toEqual(["translation.create", "translation.approve"]);
	});

	it("offers only what the public can open", async () => {
		const w = await contentWorld();
		const root = await w.as("root@example.test");
		w.raw.prepare("UPDATE page SET status = 'draft' WHERE id = 'page-1'").run();
		expect((await ask(root, "GET", PAGE("en"))).status).toBe(404);
		expect((await ask(root, "GET", "translations/items/page")).data).toEqual([]);
		expect((await ask(root, "GET", "translations/items/post?q=B%C3%A1o%20Hi%E1%BA%BFu")).data).toMatchObject([{ refId: "post-1060", publicPath: "/dong-chay-hoang-phap/le-vu-lan", states: { en: "none" } }]);
		expect((await ask(root, "GET", "translations/items/post?q=khongco")).data).toEqual([]);
	});
});

describe("translations: rights", () => {
	it("a person who may only translate cannot approve or withdraw", async () => {
		const w = await contentWorld();
		const author = await w.as("author@example.test");
		expect((await save(author, PAGE("en"), PAGE_DOC)).status).toBe(200);
		expect((await approve(author, PAGE("en"))).status).toBe(403);
		expect((await ask(author, "POST", `${PAGE("en")}/withdraw`, { version: 1 })).status).toBe(403);
		expect(approvedOf(w, "page", "en")).toBeNull();
	});

	it("a person who may only approve cannot write, and one without the module sees nothing", async () => {
		const w = await contentWorld();
		const judge = await w.as(customAccount(w.raw, "judge", ["translations.view", "translations.publish"]));
		expect((await save(judge, PAGE("en"), PAGE_DOC)).status).toBe(403);
		const viewer = await w.as("viewer@example.test");
		for (const path of ["translations", PAGE("en"), "translation-terms"]) expect((await ask(viewer, "GET", path)).status, path).toBe(403);
	});
});

describe("translations: Tibetan needs a second pair of eyes", () => {
	it("refuses the translator's own approval, and takes another account's", async () => {
		const w = await contentWorld();
		const root = await w.as("root@example.test");
		await save(root, PAGE("bo"), PAGE_DOC);
		expect((await ask(root, "GET", PAGE("bo"))).data.needsReviewer).toBe(true);
		const alone = await approve(root, PAGE("bo"));
		expect([alone.status, alone.error.code]).toEqual([422, "reviewer_required"]);
		// a name without the confirmation, or a confirmation without a name, is not enough
		expect((await approve(root, PAGE("bo"), { externalReviewer: "Người đọc duyệt" })).status).toBe(422);
		expect((await approve(root, PAGE("bo"), { confirmed: true, externalReviewer: " " })).status).toBe(422);
		expect(approvedOf(w, "page", "bo")).toBeNull();
		expect((await approve(await w.as("editor@example.test"), PAGE("bo"))).data.state).toBe("approved");
	});

	it("takes the name of an outside reviewer the translator vouches for, and keeps it", async () => {
		const w = await contentWorld();
		const root = await w.as("root@example.test");
		await save(root, PAGE("bo"), PAGE_DOC);
		expect((await approve(root, PAGE("bo"), { externalReviewer: "Người đọc duyệt", confirmed: true })).data).toMatchObject({ state: "approved", externalReviewer: "Người đọc duyệt" });
	});

	it("counts everyone who touched the draft since the last approval, not only the last one", async () => {
		const w = await contentWorld();
		const [root, editor] = [await w.as("root@example.test"), await w.as("editor@example.test")];
		await save(root, PAGE("bo"), PAGE_DOC);
		await save(editor, PAGE("bo"), { ...PAGE_DOC, title: "Khác" });
		expect((await approve(root, PAGE("bo"))).status).toBe(422);
	});

	it("does not ask for it in the other languages, and has no ready draft for Tibetan", async () => {
		const w = await contentWorld();
		const root = await w.as("root@example.test");
		await save(root, PAGE("en"), PAGE_DOC);
		expect((await approve(root, PAGE("en"))).status).toBe(200);
		const none = await ask(root, "POST", "translation-drafts/bo", { version: 0 });
		expect([none.status, none.error.code]).toEqual([409, "no_draft"]);
	});
});

describe("translations: the interface text", () => {
	const menu = (w: ContentWorld, id: string, label: string) => {
		w.raw.prepare("INSERT OR IGNORE INTO menu (id, name) VALUES ('header', 'Menu')").run();
		w.raw.prepare("INSERT INTO menu_item (id, menu_id, label, href, position) VALUES (?, 'header', ?, '/x', 1)").run(id, label);
	};

	it("approves only a whole set, and says how many texts came later", async () => {
		const w = await contentWorld();
		menu(w, "m1", "Lịch tu học");
		const root = await w.as("root@example.test");
		const whole = fullDoc((await ask(root, "GET", UI("en"))).data);
		expect(whole.strings["Lịch tu học"]).toBeDefined();
		const partial = { ...whole, strings: Object.fromEntries(Object.entries(whole.strings).slice(1)) };
		await save(root, UI("en"), partial);
		expect((await approve(root, UI("en"))).status).toBe(422);
		await save(root, UI("en"), { ...whole, unsure: ["Lịch tu học"] });
		expect((await approve(root, UI("en"))).status).toBe(422);
		await save(root, UI("en"), whole);
		expect((await approve(root, UI("en"))).status).toBe(200);

		const langs = async () => (await ask(root, "GET", "translations")).data as unknown as { langs: { lang: string; open: boolean; waiting: number }[] };
		expect((await langs()).langs.map(({ lang, open, waiting }) => [lang, open, waiting])).toEqual([["en", true, 0], ["zh", false, 0], ["ja", false, 0], ["bo", false, 0]]);
		menu(w, "m2", "Mục mới thêm");
		expect((await langs()).langs[0]).toMatchObject({ open: true, waiting: 1 });
	});

	it("refuses a text that lost its {name}", async () => {
		const w = await contentWorld();
		const root = await w.as("root@example.test");
		const whole = fullDoc((await ask(root, "GET", UI("en"))).data);
		await save(root, UI("en"), { ...whole, strings: { ...whole.strings, "Theo dõi {name}": "Follow" } });
		expect((await approve(root, UI("en"))).status).toBe(422);
	});

	it("loads the ready drafts as a draft, only into empty fields, and not a second time", async () => {
		const w = await contentWorld();
		const root = await w.as("root@example.test");
		await save(root, UI("ja"), { strings: { "Tìm kiếm": "さがす" }, unsure: [] });
		const loaded = await ask(root, "POST", "translation-drafts/ja", { version: 1 });
		expect(loaded.status).toBe(200);
		const doc = loaded.data.doc as InterfaceDoc;
		expect(doc.strings["Tìm kiếm"]).toBe("さがす");
		expect(doc.unsure).toContain("Phật lịch");
		expect(loaded.data.state).toBe("draft");
		expect(approvedOf(w, "interface", "ja")).toBeNull();
		// the marks keep it from being approved as it is
		expect((await approve(root, UI("ja"))).status).toBe(422);
		expect((await ask(root, "POST", "translation-drafts/ja", { version: 2 })).status).toBe(409);
	});

	it("has a ready draft for every text of the site's code in en, zh and ja", () => {
		for (const lang of ["en", "zh", "ja"] as const) expect([lang, missingStrings(FIXED_STRINGS, DRAFTS[lang]!)]).toEqual([lang, []]);
		for (const lang of ["en", "zh", "ja"] as const) for (const [source, value] of Object.entries(DRAFTS[lang]!)) expect(samePlaceholders(source, value), `${lang}: ${source}`).toBe(true);
		for (const source of UNSURE) expect(DRAFTS.en, source).toHaveProperty([source]);
		expect(DRAFTS.bo).toBeUndefined();
	});
});

describe("translation terms", () => {
	const TERM = { vi: "Tịnh độ", en: "Pure Land", zh: "净土", ja: "浄土", bo: "", note: "", reviewer: "" };
	it("adds, edits, refuses a second one of the same name, and removes", async () => {
		const w = await contentWorld();
		const root = await w.as("root@example.test");
		expect((await ask(root, "GET", "translation-terms")).data).toEqual({ terms: [] });
		const made = (await ask(root, "POST", "translation-terms", TERM)).data as unknown as { id: string; version: number };
		const twice = await ask(root, "POST", "translation-terms", TERM);
		expect([twice.status, twice.error.code]).toEqual([409, "term_taken"]);
		expect((await ask(root, "PUT", `translation-terms/${made.id}`, { ...TERM, reviewer: "Ban dịch thuật", version: 1 })).data).toMatchObject({ reviewer: "Ban dịch thuật", version: 2 });
		expect((await ask(root, "PUT", `translation-terms/${made.id}`, { ...TERM, version: 1 })).status).toBe(409);
		expect((await ask(root, "DELETE", `translation-terms/${made.id}`)).status).toBe(204);
		expect((await ask(root, "GET", "translation-terms")).data).toEqual({ terms: [] });
	});
});
