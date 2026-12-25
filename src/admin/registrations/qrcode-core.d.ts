// The part of `qrcode` that makes the matrix and nothing else (the package's types cover its main file only).
declare module "qrcode/lib/core/qrcode.js" {
	const core: { create(text: string, options?: { errorCorrectionLevel?: "L" | "M" | "Q" | "H" }): { modules: { size: number; data: Uint8Array } } };
	export default core;
}
