// What the services of the screen Sách share: the version guard, addresses and the error of a write that came too late.
import type { AuthContext } from "../auth/service";
import { ApiError } from "../http/errors";
import { freeSlug } from "../eventSeries/common";
import { conflictOf, invalid, slugFor } from "../special/common";
import { slugify } from "../slug";

export { nextVersion } from "../eventSeries/common";

/** Turns what a failed batch throws into the 409 a person can act on; anything else is rethrown. */
export function writeError(error: unknown, slugMessage: string): never {
	const message = error instanceof Error ? error.message : String(error);
	if (/NOT NULL constraint failed: book(_volume|_chapter)?\.version/i.test(message)) throw new ApiError(409, "conflict", "Người khác vừa sửa mục này. Hãy tải lại trang rồi sửa tiếp.");
	conflictOf(error, slugMessage);
}

/** Runs the batch of one write. */
export async function write(ctx: AuthContext, slugMessage: string, statements: Parameters<AuthContext["db"]["batch"]>[0]): Promise<void> {
	try {
		await ctx.db.batch(statements);
	} catch (error) {
		writeError(error, slugMessage);
	}
}

/** An address that was typed is used as it is or refused; one from the title takes the next free one. `refusal`: why an address cannot be used. */
export async function addressFor(typed: string | undefined, title: string, fallback: string, refusal: (slug: string) => Promise<string | null>): Promise<string> {
	if (!typed?.trim()) return freeSlug(slugify(title) || fallback, async (slug) => (await refusal(slug)) !== null);
	const slug = slugFor(typed, title);
	const message = await refusal(slug);
	if (message) throw new ApiError(409, "slug_taken", message, { slug: message });
	return slug;
}

export const slugLocked = () => new ApiError(409, "slug_locked", "Mục này đã từng lên trang nên địa chỉ không đổi được nữa (đường dẫn đã chia sẻ sẽ hỏng).", { slug: "Địa chỉ đã khóa." });
export const emptySlug = () => invalid("slug", "Nhập địa chỉ.");
