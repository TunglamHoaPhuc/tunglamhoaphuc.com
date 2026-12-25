// Which admin writes change what the public site shows, so the edge cache of the pages (Workers Cache, made again every 5
// minutes otherwise) must be dropped at once: a published, hidden, edited or deleted article shows or goes within seconds.

/** The first part of an admin address (`posts/<id>/publish` → `posts`) for every area whose data reaches a public page. */
const PUBLIC_AREAS = new Set(["posts", "teachings", "pages", "categories", "menus", "menu-items", "media", "home", "tri-tue", "series", "events", "statues", "areas", "quotes", "quote-images", "seo", "redirects", "settings", "trash", "icons", "link-targets"]);
PUBLIC_AREAS.add("assistant"); // bật, tắt trợ lý hỏi đáp: nút ở trang chủ hiện hoặc mất

/** True when a write (POST, PUT, PATCH, DELETE) to this admin address can change a public page. Reads never do. */
export function affectsPublicSite(method: string, path: string, write: { publish?: boolean } = {}): boolean {
	if (method === "GET" || method === "HEAD" || method === "OPTIONS") return false;
	const [area = "", second = "", third = ""] = path.split("/");
	// Dòng sự kiện và khóa tu: the public pages read published holdings only. A new series or holding, a saved draft, a preview link, the AI
	// suggestions and deleting a holding (refused while it is live) show nothing; publishing, taking off and editing the series do.
	if (area === "event-series") return second !== "" && third === "";
	if (area === "event-instances") return third === "publish" || third === "unpublish";
	// Đồng bộ YouTube makes drafts only; the series and topics picked for one may be of a post that has been published since.
	if (area === "youtube-sync") return path.endsWith("/apply");
	// Sách: the public reads the published copy only, so nothing shows before a publish. Deleting a live book takes it off.
	if (area === "books") return third === "publish" || third === "unpublish" || (method === "DELETE" && third === "");
	if (area === "book-groups") return second === "publish";
	if (!PUBLIC_AREAS.has(area)) return false;
	// A new article, page or teaching starts as a draft, and a preview link or a copy shows nothing on the site either: they must not
	// let any author drop the whole site's cache over and over.
	if (method === "POST" && second === "" && ["posts", "teachings", "pages"].includes(area)) return false;
	if (method === "POST" && (third === "preview-token" || third === "duplicate")) return false;
	// The page Trí Tuệ Phật Pháp: the public page never reads a draft, so a preview code, saving a draft (a PUT that does not publish) and
	// dropping a draft change nothing it shows; only publishing does. `write.publish` is what the PUT's body said (unknown: counts as publishing).
	if (area === "tri-tue") {
		if (second === "preview-token") return false;
		if (method === "DELETE" && third === "draft") return false;
		if (method === "PUT" && third === "" && write.publish === false) return false;
	}
	// Writes that show nothing on the site: a new picture or folder in the library (nothing uses it yet), a test mail, an SVG check.
	if (area === "media" && method === "POST" && (second === "" || second === "folders")) return false;
	if (area === "settings" && second === "smtp") return false;
	if (area === "icons" && second === "sanitize-svg") return false;
	return true;
}
