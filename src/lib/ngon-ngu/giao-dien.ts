// RV-13: the interface text of the public site that is translated, and the rules both sides follow. The public site (V3,
// src/lib/ngon-ngu/giao-dien.ts) holds a byte copy; a test there compares the two. Pure: no imports.
//
// A string is found by its Vietnamese source text, not by an id: moving a menu item or deleting and making it again keeps its
// translation, and a text that was changed is a new text, which has no translation until somebody writes and approves one.
//   - FIXED_STRINGS are written in the site's code. A language is open only while every one of them is approved.
//   - The dynamic ones (menu labels, site.info, home.*) are typed by the admin and read from D1. Approving needs those that exist at that
//     moment; one that appears later is left out of the translated pages until it is translated and approved.

export const LANGS = ["en", "zh", "ja", "bo"] as const;
export type Lang = (typeof LANGS)[number];
export const isLang = (value: unknown): value is Lang => (LANGS as readonly unknown[]).includes(value);
/** Each language in its own writing, for the language switch. */
export const LANG_NAMES: Record<Lang, string> = { en: "English", zh: "简体中文", ja: "日本語", bo: "བོད་ཡིག" };

export type Strings = Record<string, string>;

/** The key of a source text. */
export const textKey = (value: string) => value.normalize("NFC").replace(/\s+/g, " ").trim();

export const INTERFACE_GROUPS: { label: string; strings: string[] }[] = [
	{
		label: "Tên các phần của trang",
		strings: [
			"Tùng Lâm Hòa Phúc",
			"Giới thiệu",
			"Tông Chỉ Tu Học",
			"Dòng Chảy Hoằng Pháp",
			"Trí Tuệ Phật Pháp",
		],
	},
	{
		label: "Đầu trang, chân trang, nút chung",
		strings: [
			"Logo Mộc Ấn Tùng Lâm Hòa Phúc",
			"Tìm kiếm",
			"Menu",
			"THÔN HOÀ TRÚC - XÃ PHÚ CÁT - THÀNH PHỐ HÀ NỘI",
			"Sáng 7:30 – 10:30 | Chiều 13:30 – 17:30 (Ngày thường)",
			"Nơi để trở về – Chốn thiêng bình yên",
			"Logo Tùng Lâm Hòa Phúc",
			"Xem bản đồ chỉ đường đến chùa (mở trong tab mới)",
			"Xem bản đồ chỉ đường",
			"Theo dõi {name}",
			"{label} (mở trong tab mới)",
			"Giờ mở cửa đón Phật tử:",
			"THÔNG TIN LIÊN HỆ",
			"© 2026 {name}. Bảo lưu mọi quyền.",
			"Chọn ngôn ngữ",
			"Biểu tượng",
			"Lên đầu trang",
		],
	},
	{
		label: "Trang chủ",
		strings: [
			"NƠI ĐỂ TRỞ VỀ",
			"LỜI CHÀO",
			"TIN MỚI NHẤT",
			"DẤU ẤN HOẰNG PHÁP",
			"LỊCH TU HỌC",
			"KHU VỰC & BẢO TƯỢNG",
			"TRANG CHỦ",
			"Tùng Lâm Hòa Phúc – Nơi để trở về – Chốn thiêng bình yên",
			"Kênh thông tin chính thức của Chùa Tùng Lâm Hòa Phúc - Lịch tu học, lễ hội, bài giảng Phật pháp và hoạt động Phật sự.",
			"khung",
			"Khung {n} trên {total}",
			"trình chiếu",
			"Khung đầu trang",
			"Khung trước",
			"Xem khung {n} trên {total}: {title}",
			"Khung sau",
			"Tiếp tục tự chuyển khung",
			"Tạm dừng tự chuyển khung",
			"PHÁP THOẠI MỚI NHẤT",
			"KHO ẢNH TƯ LIỆU",
			"ẤN PHẨM PHẬT GIÁO",
			"ĐĂNG KÝ CỘNG TU",
			"TÌM KIẾM & THAM VẤN",
			"CHỐN THIÊNG BÌNH YÊN",
			"Xem video: {label}",
			"Lời chào",
			"Tìm hiểu Bổn tự",
			"Chốn thiêng bình yên – Tùng Lâm Hòa Phúc",
			"Video giới thiệu Tùng Lâm Hòa Phúc",
			"Bài viết Dòng Chảy Hoằng Pháp",
			"Bài giảng, pháp âm, ấn phẩm Trí Tuệ Phật Pháp",
			"Phật lịch",
			"Bối cảnh",
			"Slide trước",
			"Slide sau",
			"Những bài viết được quan tâm & theo dõi nhiều nhất",
			"Khám Phá Dòng Chảy Hoằng Pháp",
		],
	},
	{
		label: "Lịch tu học",
		strings: [
			"Bối cảnh Lịch tu học",
			"LỊCH TU HỌC PHẬT LỊCH {n}",
			"Slide tiếp theo",
			"Bấm để xem ảnh rõ nét",
			"Chuyển sang trang {n}",
			"Tháng trước",
			"THÁNG {month} / {year}",
			"PL. {n}",
			"ÂL {months}",
			"Tháng {months} ÂL",
			"Tháng sau",
			"T2",
			"T3",
			"T4",
			"T5",
			"T6",
			"T7",
			"CN",
			"❖ Chú thích:",
			"Cộng Tu",
			"Khóa Lễ Truyền Thống",
			"Khóa lễ",
			"Đại Lễ Sự Kiện",
			"Đại lễ",
			"Đóng Pop-up",
			"Nội dung buổi lễ",
			"Thời Gian Bắt Đầu",
			"Thời Lượng",
			"Thời Khóa Tiếp",
			"Địa điểm",
			"Lưu ý hành trì:",
			"Xem chi tiết bài viết",
			"Đóng (ESC hoặc click ra ngoài)",
			"Đóng xem ảnh",
			"Thêm vào lịch",
			"Tệp lịch (iPhone, Outlook)",
		],
	},
	{
		label: "Khu vực và bảo tượng nổi bật",
		strings: [
			"CÁC KHU VỰC NỔI BẬT",
			"Sơ đồ kiến trúc & Không gian tâm linh Tùng Lâm Hòa Phúc",
			"Xem khu vực: {name}",
			"Khu vực trước",
			"Khu vực sau",
			"KHÁM PHÁ",
			"XEM TẤT CẢ KHU VỰC (BẢN ĐỒ 2D) ➔",
			"CÁC BẢO TƯỢNG NỔI BẬT",
			"Xem tượng: {name}",
			"CỤM TƯỢNG:",
			"KHU VỰC:",
			"XEM TẤT CẢ BẢO TƯỢNG ➔",
		],
	},
	{
		label: "Trang Giới thiệu",
		strings: [
			"GIỚI THIỆU TÙNG LÂM HÒA PHÚC",
			"Chốn già lam thanh tịnh – Nơi hội tụ truyền thống truyền thừa, tâm nguyện độ sanh và tinh hoa văn hóa Phật giáo Việt Nam.",
			"XEM CHI TIẾT",
			"Tất Cả Mục Giới Thiệu",
			"Tổng Quan Khái Lược",
			"LỜI DẠY",
			"DẤU MỐC LỊCH SỬ & CÔNG HẠNH",
			"HÌNH ẢNH TƯ LIỆU THỰC TẾ",
			"CÁC MỤC GIỚI THIỆU KHÁC",
		],
	},
	{
		label: "Trang bài viết",
		strings: [
			"Bài này chưa có bản dịch. Quý vị đang đọc bản tiếng Việt.",
			"Xem bản tiếng Việt đầy đủ",
		],
	},
	{
		label: "Trang Tông Chỉ Tu Học",
		strings: [
			"Tông chỉ tu học tại Tùng Lâm Hòa Phúc được hình thành trên nền tảng kế thừa tông phong của chư Tổ, với mong muốn xây dựng một lộ trình tu học rõ ràng, nhất quán và phù hợp cho mọi người phát tâm học Phật.",
			"Biểu tượng Tông Chỉ Tu Học",
			"Quay về trang Tông Chỉ Tu Học",
			"Bấm để xem danh mục nội dung",
			"Mục lục trang",
			"Cuộn sang trái",
			"Cuộn sang phải",
			"{n} bài",
			"Đang xem",
			"Chưa có bài nào đang hiển thị.",
		],
	},
	{
		label: "Trang Vũ Trụ Phật Giáo",
		strings: [
			"Vũ Trụ Phật Giáo",
			"Sơ đồ không gian kiến trúc & hệ thống tự viện Tùng Lâm Hòa Phúc.",
			"SƠ ĐỒ 2D",
			"DẠNG LƯỚI GRID",
			"LỰA CHỌN DANH MỤC",
			"Tất cả",
			"Lựa chọn",
			"Phân loại",
			"Mới nhất",
			"Cũ nhất",
			"Từ A đến Z",
			"Từ Z đến A",
			"XEM THÊM KHU VỰC",
			"THU GỌN KHU VỰC",
			"Bật âm thanh nền",
			"Tắt âm thanh nền",
			"Toàn cảnh Tùng Lâm Hòa Phúc",
			"ĐANG TẢI SƠ ĐỒ VŨ TRỤ PHẬT GIÁO...",
			"Tìm hiểu và khám phá",
			"BẮT ĐẦU KHÁM PHÁ",
			"Toàn cảnh bản đồ",
			"Hỏi Trợ lý AI Tùng Lâm",
			"Trợ lý AI Tùng Lâm Hòa Phúc",
			"Hỏi về khu vực, bảo tượng...",
			"KHU VỰC SỐ {n}",
			"Đóng bảng thông tin",
			"BẢO TƯỢNG NỔI BẬT:",
			"NHỮNG CÂU CHUYỆN KHU VỰC",
			"Khám phá chi tiết {name}",
			"Xem Pháp thoại / Video",
			"THƯỚC PHIM TƯ LIỆU THIỀN MÔN",
		],
	},
	{
		label: "Trang Bảo Tượng Phật Giáo",
		strings: [
			"Bảo Tượng Phật Giáo",
			"Hệ thống tượng pháp dát vàng, sơn son thếp vàng tôn thờ tại Tùng Lâm Hòa Phúc.",
			"LỰA CHỌN:",
			"Tìm tên bảo tượng",
			"Hội chúng",
			"Khu vực",
			"Loại",
			"Tượng chính",
			"Nghệ thuật Phật giáo",
			"{n} Bảo tượng",
			"{n} Tôn tượng",
			"KẾT QUẢ TÌM KIẾM",
			"Chưa xếp chúng hội",
			"Các tác phẩm nghệ thuật Phật giáo thể hiện những vị trong hệ thống bảo tượng, tôn thờ tại Tùng Lâm Hòa Phúc.",
			"Không tìm thấy bảo tượng nào phù hợp với bộ lọc hiện tại.",
			"XEM TẤT CẢ {n} BẢO TƯỢNG PHẬT GIÁO",
			"Logo Bảo tượng",
		],
	},
	{
		label: "Trang Văn hóa Việt Nam",
		strings: [
			"Văn Hóa Việt",
			"Hành trình 2.000 năm Phật giáo đồng hành cùng văn hóa Việt Nam qua 52 khung hình hiện vật Bảo tàng Tùng Lâm Hòa Phúc, nhân Ngày Văn hóa Việt Nam 24/11.",
			"Mục lục",
			"Tiếp theo",
			"Trước đó",
			"Phần tiếp theo",
			"Đọc toàn văn",
			"Tiếp tục",
			"Hết phần này. Bấm “Phần tiếp theo” để đi tiếp",
			"Vuốt lên để tiếp tục",
			"Cuộn chuột hoặc nhấn phím ↓ để tiếp tục",
			"Tiến trình",
			"Khung {n}: {title}",
			"Mở đầu phần {n} trên {total}: {title}",
			"Phần {n} / {total}",
			"(mở tab mới)",
			"Tư liệu tham khảo",
			"Ấn phẩm tham khảo",
			"Xem chi tiết & trích đoạn",
			"Phim tư liệu YouTube",
			"Không gian di sản & Bảo tượng Tùng Lâm Hòa Phúc",
			"Xem video ngay tại đây",
			"Nguyên văn chuẩn hóa",
			"Bài viết toàn văn",
			"Trọn bộ 6 phần lập luận, thi kệ & tư liệu Bảo tàng",
			"Mở bản đọc toàn văn",
			"Mục lục triển lãm",
			"Đóng mục lục",
			"Danh sách các phần của triển lãm",
			"Đọc toàn văn bài viết",
			"Tàng Kinh Các →",
			"Toàn văn bài viết · Ngày Văn hóa Việt Nam 24/11",
			"Đóng bản đọc toàn văn",
			"Nội dung toàn văn, cuộn để đọc",
			"Đóng video",
			"Bảo tàng Văn hóa Phật giáo Tùng Lâm Hòa Phúc",
			"Mở trên YouTube",
			"Tủ sách Tàng Kinh Các · Nguồn tham khảo chính",
			"Đóng thông tin sách",
			"Thông tin sách, cuộn để đọc",
			"Tác giả: {name}",
			"Các trang trích dẫn trong triển lãm: {pages}",
			"Đọc Ebook / PDF tại Tàng Kinh Các",
		],
	},
];

export const FIXED_STRINGS: string[] = [...new Set(INTERFACE_GROUPS.flatMap((group) => group.strings))];

const placeholders = (value: string) => [...value.matchAll(/\{(\w+)\}/g)].map((found) => found[1]).sort().join(",");
/** `{n}`, `{name}`… of the source must all be in the translation, and no other. */
export const samePlaceholders = (source: string, translated: string) => placeholders(source) === placeholders(translated);

/** The source texts with no usable translation in `strings`. */
export const missingStrings = (sources: readonly string[], strings: Strings) =>
	sources.filter((source) => {
		const value = Object.hasOwn(strings, source) ? strings[source] : "";
		return typeof value !== "string" || !value.trim() || !samePlaceholders(source, value);
	});

/** Whether a language may be shown at all. */
export const interfaceIsComplete = (strings: Strings) => missingStrings(FIXED_STRINGS, strings).length === 0;

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);

/** Translates one text of at most `max` characters; `null` when it has no translation. */
export type Translate = (source: string, max: number) => string | null;

/**
 * The settings the public pages draw their frame from, with every text the admin typed put through `translate`. A text without a translation
 * becomes "", and an item whose main text has none is left out (a phone line, a social link, a frame, a figure). Other settings are not returned.
 */
export function mapSettings(settings: Json, translate: Translate): Json {
	const one = (value: unknown, max: number): string | null => (typeof value === "string" && value.trim() ? translate(textKey(value), max) : "");
	const fields = (from: Json, names: Record<string, number>): Json => ({ ...from, ...Object.fromEntries(Object.entries(names).filter(([name]) => name in from).map(([name, max]) => [name, one(from[name], max) ?? ""])) });
	/** The items whose `required` texts all have a translation. */
	const items = (list: unknown, required: Record<string, number>, optional: Record<string, number> = {}): Json[] =>
		(Array.isArray(list) ? list : []).filter(isObject).flatMap((item) => {
			const mapped = fields(item, { ...required, ...optional });
			return Object.keys(required).every((name) => mapped[name]) ? [mapped] : [];
		});
	const out: Json = {};
	const info = settings["site.info"];
	if (isObject(info)) {
		out["site.info"] = {
			...fields(info, { name: 200, address: 300, openingHours: 300, slogan: 300 }),
			...(Array.isArray(info.social) ? { social: items(info.social, { label: 40 }) } : {}),
			...(Array.isArray(info.phones) ? { phones: items(info.phones, { role: 120, name: 120 }) } : {}),
		};
	}
	const hero = settings["home.hero"];
	if (isObject(hero) && Array.isArray(hero.slides)) {
		out["home.hero"] = { ...hero, slides: items(hero.slides.filter((slide) => isObject(slide) && slide.enabled === true), { title: 120 }, { subtitle: 120, text: 300, ctaLabel: 40 }) };
	}
	const welcome = settings["home.welcome"];
	if (isObject(welcome)) out["home.welcome"] = fields(welcome, { quote: 300, author: 120, paragraph: 1200, linkLabel: 40 });
	if (Array.isArray(settings["home.stats"])) out["home.stats"] = items(settings["home.stats"], { label: 80 });
	for (const key of ["home.buddhist_year"]) if (key in settings) out[key] = settings[key];
	return out;
}

/** The texts of the settings that need a translation now, in the order they are shown, each once. */
export function settingStrings(settings: Json): { source: string; max: number }[] {
	const found = new Map<string, number>();
	mapSettings(settings, (source, max) => {
		if (!FIXED_STRINGS.includes(source)) found.set(source, Math.min(found.get(source) ?? max, max));
		return source;
	});
	return [...found].map(([source, max]) => ({ source, max }));
}
