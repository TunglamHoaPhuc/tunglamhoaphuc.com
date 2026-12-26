// Đầu trang và mốc của /kho-anh do admin nhập (khóa `setting` page.kho-anh.header / .moc). Chỉ đọc khóa đã xuất bản, không đọc "<khóa>.draft".
// Đọc khoan dung: không có D1, thiếu dòng, JSON hỏng hay truy vấn lỗi thì dùng mặc định trong mã, trang không bao giờ lỗi vì phần này.
// Ảnh: id thư viện → địa chỉ đúng như admin (dòng `media` chưa xóa; `r2_key` trước, không có thì `url` qua mediaUrl).
import { cache } from "react";
import type { CauHinhKhoAnh } from "@/features/kho-anh/DongThoiGian";
import { MEDIA_BASE, mediaUrl } from "@/lib/tlhp-content/media";
import type { D1Like } from "@/lib/tlhp-content/sources/d1";
import { KHO_ANH_KEYS, readKhoAnh } from "@/lib/tlhp-site/khoAnhSettings";
import { siteDb } from "@/lib/v3-db";

const text = (value: unknown) => (typeof value === "string" ? value : "");
const parse = (value: unknown): unknown => {
	try {
		return JSON.parse(text(value));
	} catch {
		return null;
	}
};
const fail = (what: string) => (error: unknown) => {
	console.error(`[kho-anh] không đọc được ${what}, dùng mặc định`, error);
	return { results: [] as Record<string, unknown>[] };
};

async function pictures(db: D1Like, ids: string[]): Promise<Map<string, string>> {
	if (!ids.length) return new Map();
	// Tối đa 81 id (đầu trang và 80 mốc), dưới giới hạn 100 tham số của D1.
	const { results } = await (async () => db.prepare(`select id, r2_key, url from media where id in (${ids.map(() => "?").join(",")}) and deleted_at is null`).bind(...ids).all())().catch(fail("ảnh"));
	return new Map(
		results.map((row) => {
			const key = text(row.r2_key);
			const url = text(row.url);
			return [text(row.id), key ? `${MEDIA_BASE}/${key}` : (mediaUrl(url) ?? url)];
		}),
	);
}

export async function readKhoAnhConfig(db: D1Like | null): Promise<CauHinhKhoAnh> {
	const rows = db ? (await (async () => db.prepare("select key, value from setting where key in (?, ?)").bind(KHO_ANH_KEYS.header, KHO_ANH_KEYS.moc).all())().catch(fail("cấu hình"))).results : [];
	const saved = new Map(rows.map((row) => [text(row.key), parse(row.value)]));
	const { header, mocTheoNam } = readKhoAnh(saved.get(KHO_ANH_KEYS.header) ?? null, saved.get(KHO_ANH_KEYS.moc) ?? null);
	const moc = Object.values(mocTheoNam);
	const ids = [...new Set([header.imageMediaId, ...moc.map((row) => row.imageMediaId)].filter((id): id is string => !!id))];
	const src = db ? await pictures(db, ids) : new Map<string, string>();
	const of = (id: string | null) => (id ? src.get(id) || undefined : undefined);
	return {
		title: header.title,
		text: header.text,
		image: of(header.imageMediaId) ?? null,
		imagePosition: header.imagePosition,
		years: Object.fromEntries(moc.map((row) => [String(row.year), { label: row.label, text: row.text, image: of(row.imageMediaId) }])),
	};
}

/** Một lượt dựng trang chỉ đọc một lần (metadata và thân trang dùng chung). */
export const loadKhoAnhConfig = cache(async (): Promise<CauHinhKhoAnh> => readKhoAnhConfig(await siteDb()));
