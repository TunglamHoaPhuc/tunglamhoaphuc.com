// Tells an editor that a picture is too small to be sharp on the site. A note only: nothing is refused because of it.
// No server code and no browser API, so it is tested on its own.

/**
 * The longer side a picture needs, in pixels. The largest album tile is about 800 CSS px (the lightbox: 896) and a common laptop screen
 * draws 1.5 pixels for each: 800 x 1.5 = 1200. Under it the browser stretches the picture and it looks blurry. The originals of the old
 * WordPress albums are about 1500 px, their resized copies 168 to 888.
 */
export const SHARP_SIDE = 1200;

/** `name` is a file name or an address; `width` and `height` are null (or 0) when nobody knows them, as for most pictures of the old site. */
export type PictureFacts = { name: string; width: number | null; height: number | null };

/** The size WordPress adds to the name of a resized copy: "le-hoi-668x444.jpg". */
const COPY_SUFFIX = /.-(\d{2,5})x(\d{2,5})\.(?:jpe?g|jfif|png|webp|avif)$/i;
/** Drawings, moving pictures, and what is named as an icon or a logo: shown small, so a small file is right. */
const NOT_A_PHOTO = /\.(?:svg|gif)$|(?:^|[-_.\s])(?:logo|icon|favicon|bieu-tuong)(?=[-_.\s\d])/i;

const fileName = (address: string) => address.split(/[?#]/)[0].split("/").pop() ?? "";

/** "size": its pixels are known and too few; "copy": they are unknown and the name says it is a small resized copy; null: nothing to say. */
export function smallPicture({ name, width, height }: PictureFacts): "size" | "copy" | null {
	const file = fileName(name);
	if (NOT_A_PHOTO.test(file)) return null;
	if (width && height) return Math.max(width, height) < SHARP_SIDE ? "size" : null;
	const suffix = COPY_SUFFIX.exec(file);
	return suffix && Math.max(Number(suffix[1]), Number(suffix[2])) < SHARP_SIDE ? "copy" : null;
}

/** The note beside one picture, "" when there is nothing to say. */
export function smallPictureNote(picture: PictureFacts): string {
	const kind = smallPicture(picture);
	if (kind === "size") return `Ảnh nhỏ (${picture.width} × ${picture.height} px), dễ bị mờ trên trang.`;
	return kind === "copy" ? "Tên tệp cho thấy đây là bản thu nhỏ của ảnh gốc, dễ bị mờ trên trang." : "";
}

/** How many pictures of a gallery are too small (a gallery knows addresses, not file names). */
export const countSmall = (items: readonly { url: string; width: number | null; height: number | null }[]): number =>
	items.filter((item) => smallPicture({ name: item.url, width: item.width, height: item.height }) !== null).length;

/** What to do about small pictures, said once for the whole list. */
export const SMALL_PICTURE_ADVICE = `Ảnh cần cạnh dài từ ${SHARP_SIDE} px để rõ nét. Nếu có ảnh gốc lớn hơn, hãy dùng ảnh đó.`;
