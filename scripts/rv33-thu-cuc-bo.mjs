// Dựng D1 và R2 CỤC BỘ (miniflare, .cloudflare/state) để xem thử các trang /khoa-tu của RV-33. Không đụng D1, R2 thật.
//   node scripts/rv33-thu-cuc-bo.mjs <tệp.sqlite có dữ liệu thật> <tệp migration 0009 của admin>
// Tệp nguồn chỉ được chép ra. Mọi chữ thêm vào đều ghi rõ là nội dung mẫu. Các bước đầy đủ: docs/rv-33-thu-cuc-bo.md.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";

const [source, migration] = process.argv.slice(2);
if (!source || !migration || !existsSync(source) || !existsSync(migration)) {
	console.error("Cách dùng: node scripts/rv33-thu-cuc-bo.mjs <tệp.sqlite> <0009_dong-su-kien-khoa-tu.sql>");
	process.exit(1);
}

const STATE = path.resolve(".cloudflare/state/v3");
const D1_DIR = path.join(STATE, "d1/miniflare-D1DatabaseObject");
const AUDIO_KEY = "audio/2026/08/phap-thoai-mau-0a1b2c3d.wav";

// 1. Tệp tiếng mẫu trong R2 cục bộ: 10 phút, mỗi phút một cao độ, để nghe là biết đã tua tới đâu.
function toneWav(seconds, rate = 8000) {
	const data = Buffer.alloc(seconds * rate);
	for (let i = 0; i < data.length; i++) {
		const t = i / rate;
		const pitch = 220 + 40 * Math.floor(t / 60);
		data[i] = 128 + Math.round(40 * Math.sin(2 * Math.PI * pitch * t) * (t % 1 < 0.6 ? 1 : 0));
	}
	const head = Buffer.alloc(44);
	head.write("RIFF", 0);
	head.writeUInt32LE(36 + data.length, 4);
	head.write("WAVEfmt ", 8);
	head.writeUInt32LE(16, 16);
	head.writeUInt16LE(1, 20);
	head.writeUInt16LE(1, 22);
	head.writeUInt32LE(rate, 24);
	head.writeUInt32LE(rate, 28);
	head.writeUInt16LE(1, 32);
	head.writeUInt16LE(8, 34);
	head.write("data", 36);
	head.writeUInt32LE(data.length, 40);
	return Buffer.concat([head, data]);
}
mkdirSync(STATE, { recursive: true });
const mf = new Miniflare(convertV4MiniflareOptions({ modules: true, script: "export default { fetch() { return new Response() } }", r2Buckets: { MEDIA: "tlhp-media" }, r2Persist: path.join(STATE, "r2") }));
await (await mf.getR2Bucket("MEDIA")).put(AUDIO_KEY, toneWav(600), { httpMetadata: { contentType: "audio/wav" } });
await mf.dispose();

// 2. D1: chép tệp nguồn đè lên tệp mà máy chủ thử đã tạo ở lần chạy đầu, rồi áp migration 0009.
const target = existsSync(D1_DIR) && readdirSync(D1_DIR).find((name) => /^[0-9a-f]{64}\.sqlite$/.test(name));
if (!target) {
	console.error("Chưa có D1 cục bộ. Chạy máy chủ thử một lần, mở một trang, tắt đi, rồi chạy lại lệnh này.");
	process.exit(1);
}
const file = path.join(D1_DIR, target);
for (const extra of ["-wal", "-shm"]) rmSync(file + extra, { force: true });
copyFileSync(source, file);
const db = new DatabaseSync(file);
if (!db.prepare("select 1 from sqlite_master where name = 'event_series'").get()) db.exec(readFileSync(migration, "utf8"));
db.exec("delete from event_instance_link; delete from event_instance; delete from event_series;");

// 3. Dòng Vu Lan 2024, 2025, 2026 và một dòng có kỳ sắp tới.
const insert = (table, row) => {
	const keys = Object.keys(row);
	db.prepare(`insert into ${table} (${keys.join(",")}) values (${keys.map(() => "?").join(",")})`).run(...Object.values(row));
};
const album = (postId, count) => db.prepare("select i.media_id from album_item i join media m on m.id = i.media_id and m.deleted_at is null where i.album_id = ? order by i.position limit ?").all(`post:${postId}`, count).map((row, i) => ({ mediaId: row.media_id, title: i === 0 ? "Ảnh mẫu lấy từ album có sẵn" : "", caption: i === 0 ? "Chú thích mẫu." : "" }));
const cover = (postId) => db.prepare("select coalesce(banner_media_id, thumbnail_media_id) as id from post where id = ?").get(postId)?.id ?? null;
const base = (title, startDate, endDate, over) => ({
	title, startDate, endDate, location: "Tùng Lâm Hòa Phúc", coverMediaId: null, eventCategoryId: null, description: "", introHtml: "", sessions: [], talks: [], newsTitle: "", newsCategoryId: null, newsHtml: "",
	gallery: [], tags: [], seoTitle: "", seoDescription: "", linked: [], ...over,
});
const line = (i) => `[${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}] Đoạn ${i + 1} của bản chép lời mẫu. Chữ này chỉ để thử cách trình bày, không phải lời giảng của quý Thầy. Một đoạn thật thường dài ba bốn câu như thế này, nên đoạn mẫu cũng kéo cho đủ độ dài.`;
const emptyTalk = { speaker: "Người giảng (mẫu)", audioUrl: "", duration: "", videoId: "", points: [], transcript: "", quotes: [], clips: [] };

const vuLan2026 = base("Vu Lan 2026", "2026-08-26", "2026-08-27", {
	coverMediaId: cover("post-28288"),
	description: "Nội dung mẫu để xem thử giao diện. Đại lễ Vu Lan hai ngày: khai mạc, pháp thoại, dâng hoa đăng và cúng dường trai tăng.",
	introHtml: "<p><strong>Đây là lời mời mẫu.</strong> Khi dùng thật, ban biên tập viết ở đây lời mời, ý nghĩa ngày lễ và những điều cần biết trước khi về chùa.</p><h3>Quý Phật tử cần chuẩn bị</h3><ul><li>Trang phục kín đáo, áo tràng nếu có.</li><li>Có mặt trước giờ lễ 15 phút.</li><li>Đoàn đông người nên báo trước để chùa sắp xếp chỗ ngồi.</li></ul>",
	sessions: [
		{ label: "Khai mạc và tụng kinh Vu Lan", date: "2026-08-26", start: "08:00", end: "10:30" },
		{ label: "Dâng hoa đăng", date: "2026-08-26", start: "19:00", end: "21:00" },
		{ label: "Pháp thoại", date: "2026-08-27", start: "08:30", end: "10:00" },
		{ label: "Cúng dường trai tăng", date: "2026-08-27", start: "10:30", end: "" },
	],
	talks: [
		{
			...emptyTalk, key: "t1", title: "Bài pháp thoại mẫu thứ nhất", audioUrl: `/anh-goc/${AUDIO_KEY}`, duration: "10:00", videoId: "M7lc1UVf-VE", // video thử của YouTube
			points: ["Ý mẫu thứ nhất, dài khoảng một câu để thấy chữ xuống dòng ra sao trên điện thoại.", "Ý mẫu thứ hai.", "Ý mẫu thứ ba, cũng chỉ là chữ thử.", "Ý mẫu thứ tư.", "Ý mẫu thứ năm, là ý cuối của phần tóm tắt."],
			transcript: Array.from({ length: 19 }, (_, i) => line(i)).join("\n\n"),
			quotes: [{ text: "Lời trích mẫu, sẽ thay bằng câu thật khi có bản chép lời.", time: "02:30" }, { text: "Lời trích mẫu thứ hai.", time: "07:00" }],
			clips: [{ youtubeId: "M7lc1UVf-VE", title: "Clip mẫu (video thử của YouTube)" }],
		},
		{ ...emptyTalk, key: "t2", title: "Bài pháp thoại mẫu thứ hai", points: ["Bài này chưa có tệp âm thanh nên mốc giờ chỉ là chữ."], transcript: "[00:15] Đoạn mẫu thứ nhất.\n\n[01:40] Đoạn mẫu thứ hai." },
		{ ...emptyTalk, key: "t3", title: "Bài pháp thoại mẫu chỉ có video", videoId: "M7lc1UVf-VE" },
	],
	newsTitle: "Bài tin mẫu sau lễ Vu Lan 2026",
	newsHtml: "<p>Đoạn tin mẫu thứ nhất. Khi dùng thật, đây là bài tường thuật sau khóa tu.</p><blockquote><p>Đoạn dẫn mẫu trong bài tin.</p></blockquote><p>Đoạn tin mẫu thứ hai.</p>",
	gallery: album("post-28288", 40),
	// Có mục trùng khác chữ hoa và một mục dài 60 ký tự, để thử gộp và xuống dòng.
	tags: ["Vu Lan (mẫu)", "vu lan (mẫu)", "Báo hiếu (mẫu)", "Chủ đề mẫu dài đúng sáu mươi ký tự để thử xuống dòng ở 320px"],
	linked: [{ type: "post", id: "post-3491" }, { type: "post", id: "post-28428" }],
});
const vuLan2025 = base("Vu Lan 2025", "2025-09-05", "2025-09-06", { coverMediaId: cover("post-28428"), description: "Nội dung mẫu cho kỳ 2025.", gallery: album("post-28428", 20), linked: [{ type: "post", id: "post-28288" }] });
const vuLan2024 = base("Vu Lan 2024", "2024-08-18", "2024-08-18", { description: "Nội dung mẫu cho kỳ 2024.", gallery: album("post-20022", 30), newsTitle: "Bài tin mẫu 2024", newsHtml: "<p>Đoạn tin mẫu của năm 2024.</p>" });
const phatDan2027 = base("Phật Đản 2027", "2027-05-20", "2027-05-20", { description: "Nội dung mẫu cho một kỳ sắp tới.", introHtml: "<p>Lời mời mẫu cho lễ Phật Đản.</p>", sessions: [{ label: "Lễ tắm Phật (mẫu)", date: "2027-05-20", start: "08:00", end: "10:30" }] });

const now = "2026-12-22T03:00:00.000Z";
insert("event_series", { id: "mau-vu-lan", slug: "vu-lan", title: "Đại lễ Vu Lan", description: "Nội dung mẫu: đại lễ Vu Lan báo hiếu hằng năm.", cover_media_id: cover("post-28288"), position: 1, created_at: now });
insert("event_series", { id: "mau-phat-dan", slug: "phat-dan", title: "Đại lễ Phật Đản", description: "Nội dung mẫu: lễ Phật Đản hằng năm.", position: 2, created_at: now });
const instance = (id, series, slug, published, over = {}) => insert("event_instance", { id, series_id: series, slug, title: published.title, start_date: published.startDate, end_date: published.endDate, status: "published", draft_json: JSON.stringify(published), published_json: JSON.stringify(published), published_at: now, first_published_at: now, preview_nonce: `mau-${id}`, created_at: now, ...over });
instance("mau-vl26", "mau-vu-lan", "vu-lan-2026", vuLan2026, { draft_json: JSON.stringify({ ...vuLan2026, title: "Vu Lan 2026 (bản nháp mới)", description: "Bản nháp mẫu, chưa xuất bản." }) });
instance("mau-vl25", "mau-vu-lan", "vu-lan-2025", vuLan2025);
instance("mau-vl24", "mau-vu-lan", "vu-lan-2024", vuLan2024);
instance("mau-pd27", "mau-phat-dan", "phat-dan-2027", phatDan2027);

const link = (instanceId, type, id, role, managed) => insert("event_instance_link", { instance_id: instanceId, entity_type: type, entity_id: id, role, managed, position: 0 });
link("mau-vl26", "post", "post-3491", "linked", 0);
link("mau-vl26", "post", "post-28428", "linked", 0);
link("mau-vl25", "post", "post-28288", "linked", 0);
link("mau-vl24", "post", "post-20022", "news", 1);
link("mau-vl26", "calendar_event", "e-2026-12-06", "event", 1);
db.close();
console.log("Đã dựng D1 và R2 cục bộ: /khoa-tu, /khoa-tu/vu-lan, /khoa-tu/vu-lan/vu-lan-2026, /khoa-tu/phat-dan/phat-dan-2027");
