// Kệ sách của admin cho trang Trí Tuệ Phật Pháp. Tách khỏi source.ts để trang danh sách không phải nạp lời văn của năm sách đóng gói.
import { EMPTY_SHELF, readShelf, type Shelf } from "@/lib/books/read";
import type { D1Like } from "@/lib/tlhp-content/sources/d1";
import { siteDb } from "@/lib/v3-db";

/** Kệ sách của admin; lỗi nào cũng thành kệ rỗng, để trang Trí Tuệ Phật Pháp vẫn như cũ. */
export async function loadShelf(db?: D1Like | null): Promise<Shelf> {
	try {
		const source = db === undefined ? await siteDb() : db;
		return source ? await readShelf(source) : EMPTY_SHELF;
	} catch (error) {
		console.error("[sach] không đọc được kệ sách từ D1", error);
		return EMPTY_SHELF;
	}
}
