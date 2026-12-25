// The words of the reminder mail: a text with {placeholders} the owner edits on the screen "Đăng ký khóa tu". Pure, so the screen shows the same
// preview the job sends. The mail switch is off until the owner has approved these words.

export const PLACEHOLDERS = {
	ho_ten: "Họ tên người đăng ký",
	khoa_tu: "Tên khóa tu",
	ngay: "Ngày bắt đầu",
	thoi_gian: "Ngày và giờ như ghi trên lịch",
	dia_diem: "Địa điểm",
	so_nguoi: "Số người đăng ký",
	ma_dang_ky: "Mã đăng ký",
	y_phuc: "Lời dặn về y phục",
	luu_y: "Lưu ý ghi trong buổi tu",
	trang_khoa_tu: "Địa chỉ trang của buổi tu",
} as const;
export type Placeholder = keyof typeof PLACEHOLDERS;
export type TemplateValues = Record<Placeholder, string>;

/** The sentence about clothes the public page of every event already shows (DRESS_NOTE in the v3 branch). */
export const DRESS_NOTE = "Trang nghiêm, kín đáo. Khuyến khích mặc áo tràng lam hoặc áo tràng nâu Phật tử khi bước vào chánh điện.";

export const DEFAULT_SUBJECT = "Nhắc lịch {ngay}: {khoa_tu}";
export const DEFAULT_BODY = `Kính gửi {ho_ten},

Hai ngày nữa là đến khóa tu Quý vị đã đăng ký.

Khóa tu: {khoa_tu}
Thời gian: {thoi_gian}
Địa điểm: {dia_diem}
Số người: {so_nguoi}
Mã đăng ký: {ma_dang_ky}

Y phục: {y_phuc}
Lưu ý: {luu_y}

Thư có kèm tệp lịch để thêm vào điện thoại và mã QR chứa mã đăng ký.
{trang_khoa_tu}`;

const MARK = /\{([^{}\n]*)\}/g;

/** What is wrong with a template, or null. The body must carry the registration code: it is what the mail is for. */
export function templateProblem(template: string, isBody: boolean): string | null {
	for (const [, name] of template.matchAll(MARK)) if (!Object.hasOwn(PLACEHOLDERS, name)) return `Không có ô thay thế {${name}}. Các ô dùng được: ${Object.keys(PLACEHOLDERS).map((key) => `{${key}}`).join(", ")}.`;
	if (isBody && !template.includes("{ma_dang_ky}")) return "Nội dung thư phải có {ma_dang_ky}.";
	return null;
}

/** Fills the template in. A line that has placeholders and all of them are empty is left out ("Lưu ý: {luu_y}" with nothing to say). */
export function fill(template: string, values: TemplateValues): string {
	const lines = template.replace(/\r\n?/g, "\n").split("\n").flatMap((line) => {
		const names = [...line.matchAll(MARK)].map(([, name]) => name as Placeholder);
		if (names.length && names.every((name) => !values[name]?.trim())) return [];
		// A function, so a "$&" in somebody's name stays what it is.
		return [line.replace(MARK, (whole, name: string) => (Object.hasOwn(PLACEHOLDERS, name) ? values[name as Placeholder] : whole))];
	});
	return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export const SAMPLE: TemplateValues = {
	ho_ten: "Nguyễn Văn A",
	khoa_tu: "Tên khóa tu",
	ngay: "01/01/2027",
	thoi_gian: "01/01/2027, 08h00",
	dia_diem: "Địa điểm của khóa tu",
	so_nguoi: "2",
	ma_dang_ky: "TL-MAUT-HU00",
	y_phuc: DRESS_NOTE,
	luu_y: "Lưu ý ghi trong buổi tu, nếu có.",
	trang_khoa_tu: "https://www.tunglamhoaphuc.com/lich-tu-hoc/dia-chi-khoa-tu",
};
