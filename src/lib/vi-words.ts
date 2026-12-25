// Từ tiếng Việt để so khớp có dấu. Hai cách đặt dấu thanh ("hoà" và "hòa", "thuý" và "thúy") phải là một từ, nên khóa của một từ là
// các chữ cái (giữ â, ê, ô, ơ, ư, ă, đ) với dấu thanh dồn về cuối.
const TONES = /[̣̀́̃̉]/g;

/** Các từ của một đoạn chữ, đúng như `bare` tách. */
export const WORD = /[\p{L}\p{M}\p{N}]+/gu;

const keys = new Map<string, string>();

/** Khóa có dấu của một từ: "Hoà" và "hòa" cùng một khóa, "tâm" khác "tam". */
export function wordKey(word: string): string {
	const kept = keys.get(word);
	if (kept !== undefined) return kept;
	const letters = word.toLowerCase().normalize("NFD");
	const tones = letters.match(TONES);
	const key = tones ? letters.replace(TONES, "") + tones.join("") : letters;
	// Vốn từ của cả trang chỉ vài nghìn từ; chặn trên để chuỗi lạ của khách không làm đầy bộ nhớ.
	if (keys.size < 20_000 && word.length < 24) keys.set(word, key);
	return key;
}

export const wordKeys = (text: string): string[] => (text.match(WORD) ?? []).map(wordKey);

/** Có dấu thanh, dấu mũ, dấu móc hay chữ đ: người gõ đang gõ tiếng Việt có dấu. */
export const hasMarks = (text: string): boolean => /[đĐ]|\p{M}/u.test(text.normalize("NFD"));
