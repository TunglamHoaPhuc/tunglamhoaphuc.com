// The list as a CSV file Excel opens by itself: UTF-8 with its mark, CRLF, every cell quoted. A cell that begins like a formula gets an
// apostrophe in front, because the names and notes are typed by strangers (CSV injection).
const cell = (value: string | number): string => {
	const plain = String(value).replace(/\r\n?/g, "\n");
	const safe = /^[\s\u00a0\ufeff]*[=+\-@\uff1d\uff0b\uff0d\uff20]|^[\t\n]/.test(plain) ? `'${plain}` : plain;
	return `"${safe.replace(/"/g, '""')}"`;
};

export const BOM = "\ufeff";
export const csvLine = (cells: (string | number)[]): string => `${cells.map(cell).join(",")}\r\n`;

/** 0912345678 as "0912 345 678": with spaces Excel keeps it as text and the leading zero stays. */
export const phoneText = (phone: string): string => phone.replace(/^(\d{4})(\d{3})(\d+)$/, "$1 $2 $3");
