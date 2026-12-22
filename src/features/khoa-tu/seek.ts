// Tua trình phát của một bài pháp thoại. Tách khỏi TalkPlayer để thử được mà không cần trình duyệt.

/** Mốc (giây) đang chờ tệp tiếng cho biết độ dài; null là không chờ gì. */
export type Pending = { current: number | null };
type Player = Pick<HTMLAudioElement, "readyState" | "currentTime" | "play" | "load">;

/** Phát từ `seconds`. Gọi play() ngay trong lần bấm, vì Safari chỉ cho phát từ thao tác của người dùng. */
export function playFrom(player: Player, pending: Pending, seconds: number) {
	if (player.readyState >= 1) player.currentTime = seconds;
	else pending.current = seconds; // chưa biết độ dài tệp: tua ngay khi có (applyPending)
	player.play().catch(() => undefined);
}

/** Lúc đã biết độ dài tệp (loadedmetadata). */
export function applyPending(player: Player, pending: Pending) {
	if (pending.current !== null) player.currentTime = pending.current;
	pending.current = null;
}

/** Tải lại tệp vừa lỗi rồi phát từ mốc vừa bấm, mốc còn chờ, hoặc chỗ đang nghe dở. */
export function reload(player: Player, pending: Pending, seconds?: number) {
	pending.current = seconds ?? pending.current ?? player.currentTime;
	player.load();
	player.play().catch(() => undefined);
}
