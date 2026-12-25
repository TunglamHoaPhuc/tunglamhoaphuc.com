// The QR code of a registration code, for the reminder mail: as a small PNG to attach, and as an HTML table so it shows inside the mail even where
// pictures are blocked. The PNG is written here (1 bit a pixel, no compression), so no image library goes into the Worker.
export type Matrix = { size: number; dark(row: number, column: number): boolean };

/** The empty border a reader needs, in modules. */
const QUIET = 4;

export async function qrMatrix(text: string): Promise<Matrix> {
	// The core of `qrcode` only: its main file wants a canvas or the file system.
	const { default: core } = await import("qrcode/lib/core/qrcode.js");
	const { modules } = core.create(text, { errorCorrectionLevel: "M" });
	return { size: modules.size, dark: (row, column) => !!modules.data[row * modules.size + column] };
}

const CRC = Array.from({ length: 256 }, (_, n) => {
	let c = n;
	for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
	return c >>> 0;
});
const crc32 = (bytes: Uint8Array) => {
	let c = 0xffffffff;
	for (const byte of bytes) c = CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
	return (c ^ 0xffffffff) >>> 0;
};
const u32 = (value: number) => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];

function chunk(type: string, data: number[] | Uint8Array): number[] {
	const body = Uint8Array.from([...new TextEncoder().encode(type), ...data]);
	return [...u32(data.length), ...body, ...u32(crc32(body))];
}

export function qrPng(matrix: Matrix, scale = 10): Uint8Array {
	const side = (matrix.size + QUIET * 2) * scale;
	const stride = Math.ceil(side / 8);
	const raw = new Uint8Array(side * (stride + 1));
	for (let y = 0; y < side; y++) {
		for (let x = 0; x < side; x++) {
			const row = Math.floor(y / scale) - QUIET;
			const column = Math.floor(x / scale) - QUIET;
			const inside = row >= 0 && column >= 0 && row < matrix.size && column < matrix.size;
			if (!(inside && matrix.dark(row, column))) raw[y * (stride + 1) + 1 + (x >> 3)] |= 0x80 >> (x & 7); // 1 is white
		}
	}
	// zlib with stored blocks: at most 65535 bytes each.
	const zlib: number[] = [0x78, 0x01];
	for (let at = 0; at < raw.length; at += 65535) {
		const part = raw.subarray(at, at + 65535);
		zlib.push(at + 65535 >= raw.length ? 1 : 0, part.length & 0xff, part.length >> 8, ~part.length & 0xff, (~part.length >> 8) & 0xff, ...part);
	}
	let a = 1;
	let b = 0;
	for (const byte of raw) {
		a = (a + byte) % 65521;
		b = (b + a) % 65521;
	}
	zlib.push(...u32(((b << 16) | a) >>> 0));
	return Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunk("IHDR", [...u32(side), ...u32(side), 1, 0, 0, 0, 0]), ...chunk("IDAT", zlib), ...chunk("IEND", [])]);
}

/** The same code as a table: runs of one colour are one cell, so it stays small. */
export function qrTable(matrix: Matrix, pixel = 6): string {
	const total = matrix.size + QUIET * 2;
	const at = (row: number, column: number) => {
		const [r, c] = [row - QUIET, column - QUIET];
		return r >= 0 && c >= 0 && r < matrix.size && c < matrix.size && matrix.dark(r, c);
	};
	const rows = Array.from({ length: total }, (_, row) => {
		let cells = "";
		for (let column = 0; column < total; ) {
			const dark = at(row, column);
			let run = 1;
			while (column + run < total && at(row, column + run) === dark) run++;
			cells += `<td colspan="${run}" width="${run * pixel}" height="${pixel}" bgcolor="${dark ? "#000000" : "#ffffff"}" style="padding:0;font-size:0;line-height:0"></td>`;
			column += run;
		}
		return `<tr>${cells}</tr>`;
	});
	// A first row of single cells fixes the column widths; without it a mail client shares them out unevenly.
	const ruler = `<tr>${`<td width="${pixel}" height="0" style="padding:0;font-size:0;line-height:0"></td>`.repeat(total)}</tr>`;
	return `<table role="img" aria-label="Mã QR của mã đăng ký" width="${total * pixel}" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="border-collapse:collapse;table-layout:fixed;width:${total * pixel}px">${ruler}${rows.join("")}</table>`;
}
