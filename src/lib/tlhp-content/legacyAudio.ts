// Âm thanh của bài cũ (24/12/2026): 31 bài năm 2024 mang một dòng chỉ có địa chỉ tệp trên WordPress cũ, nơi tệp không còn (404).
// Bản gốc của cả 31 tệp vẫn ở kho B2, cùng đường dẫn sau /wp-content/uploads/. Nội dung bài trong D1 giữ nguyên; trang đổi dòng đó thành trình phát.
const B2_UPLOADS = "https://s2-cnv03.s3.us-east-005.backblazeb2.com/tunglamhoaphuc-com/wp-content/uploads/";
const OLD_FILE = /^https?:\/\/(?:(?:www|admin|old)\.)?tunglamhoaphuc\.com\/wp-content\/uploads\/(\d{4}\/\d{2}\/[\w.-]+\.(?:mp3|m4a))$/i;
const LINK_LINE = /^\[([^\]]+)\]\(([^)\s]+)\)$/;

/**
 * Địa chỉ phát được của một dòng chỉ gồm địa chỉ tệp âm thanh cũ, viết trần hay là liên kết mang chính địa chỉ đó làm chữ; dòng khác trả `null`.
 * Liên kết có chữ riêng ("Nghe tại đây") giữ nguyên là liên kết, để không mất chữ người viết đặt.
 */
export function legacyAudioSrc(line: string): string | null {
	const text = line.trim();
	const link = LINK_LINE.exec(text);
	if (link && !OLD_FILE.test(link[1].trim())) return null;
	const file = OLD_FILE.exec(link ? link[2] : text);
	return file ? B2_UPLOADS + file[1] : null;
}
