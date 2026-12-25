// A ZIP file made in the browser, with no library: pictures are already compressed, so each file is stored as it is (method 0). Names are
// UTF-8 (flag bit 11). The old 32-bit format is enough: the caller keeps far below its limits (4 GB, 65,535 files). Pure, tested on its own.
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
	let c = n;
	for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
	return c;
});

export function crc32(bytes: Uint8Array): number {
	let crc = 0xffffffff;
	for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
	return (crc ^ 0xffffffff) >>> 0;
}

export type ZipEntry = { name: string; data: Blob; crc: number };

const UTF8_NAME = 0x0800;
const VERSION = 20;

/** The date and time as MS-DOS writes them (two-second steps, from 1980). */
function dosTime(at: Date): [time: number, date: number] {
	return [(at.getHours() << 11) | (at.getMinutes() << 5) | (at.getSeconds() >> 1), ((Math.max(1980, at.getFullYear()) - 1980) << 9) | ((at.getMonth() + 1) << 5) | at.getDate()];
}

/** The bytes of numbers written low byte first; each number comes with its length in bytes. */
function fields(...parts: [value: number, bytes: 2 | 4][]): Uint8Array<ArrayBuffer> {
	const out = new Uint8Array(parts.reduce((sum, [, bytes]) => sum + bytes, 0));
	const view = new DataView(out.buffer);
	let at = 0;
	for (const [value, bytes] of parts) {
		if (bytes === 2) view.setUint16(at, value, true);
		else view.setUint32(at, value, true);
		at += bytes;
	}
	return out;
}

/** The ZIP of `entries` in their order. The picture data is only referred to (Blob parts), not copied into memory again. */
export function zipBlob(entries: readonly ZipEntry[], at = new Date()): Blob {
	const [time, date] = dosTime(at);
	const body: BlobPart[] = [];
	const directory: BlobPart[] = [];
	let offset = 0;
	let directorySize = 0;
	for (const { name, data, crc } of entries) {
		const encoded = new TextEncoder().encode(name);
		const shared: [number, 2 | 4][] = [[VERSION, 2], [UTF8_NAME, 2], [0, 2], [time, 2], [date, 2], [crc, 4], [data.size, 4], [data.size, 4], [encoded.length, 2], [0, 2]];
		const local = fields([0x04034b50, 4], ...shared);
		const central = fields([0x02014b50, 4], [VERSION, 2], ...shared, [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]);
		body.push(local, encoded, data);
		directory.push(central, encoded);
		offset += local.length + encoded.length + data.size;
		directorySize += central.length + encoded.length;
	}
	const end = fields([0x06054b50, 4], [0, 2], [0, 2], [entries.length, 2], [entries.length, 2], [directorySize, 4], [offset, 4], [0, 2]);
	return new Blob([...body, ...directory, end], { type: "application/zip" });
}

/** A name that every system can write: no folders, no signs Windows refuses, never empty. */
const safeName = (name: string): string =>
	name
		.normalize("NFC")
		// eslint-disable-next-line no-control-regex -- the control characters are what is taken out
		.replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, "-")
		.replace(/^\.+|[. ]+$/g, "")
		.slice(0, 150) || "anh";

/** The name a picture is saved under: its file name, with the extension of the file really served (a row can carry the name of an older file). */
export function fileNameOf({ url, filename }: { url: string; filename: string }): string {
	const last = url.split(/[?#]/)[0].split("/").pop() ?? "";
	let served = last;
	try {
		served = decodeURIComponent(last);
	} catch {
		// a stray %: the name is kept as it is written
	}
	const ext = /\.[A-Za-z0-9]{2,5}$/.exec(served)?.[0] ?? "";
	if (!filename) return safeName(served);
	return safeName(!ext || filename.toLowerCase().endsWith(ext.toLowerCase()) ? filename : filename.replace(/\.[A-Za-z0-9]{2,5}$/, "") + ext);
}

/** The same names with " (2)", " (3)"… before the extension where one repeats; capitals do not tell two names apart, as on Windows. */
export function uniqueNames(names: readonly string[]): string[] {
	const taken = new Set<string>();
	return names.map((name) => {
		const dot = name.lastIndexOf(".");
		const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
		let free = name;
		for (let n = 2; taken.has(free.toLowerCase()); n++) free = `${stem} (${n})${ext}`;
		taken.add(free.toLowerCase());
		return free;
	});
}
