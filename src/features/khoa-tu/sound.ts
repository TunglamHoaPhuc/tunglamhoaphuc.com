// Trang chỉ có một nguồn tiếng mỗi lúc: mở video thì âm thanh dừng, âm thanh phát thì video đang mở trở về ảnh bìa. Khung YouTube không cho
// trang tạm dừng nếu không nạp thêm mã của YouTube, nên cách chắc chắn là gỡ khung. Tách khỏi TalkPlayer để thử được mà không cần trình duyệt.
type Player = Pick<HTMLAudioElement, "pause">;

/** Cách đóng của từng video đang mở, của mọi bài trên trang. */
const openVideos = new Set<() => void>();

/** Gọi khi một video vừa mở. Trả về hàm gọi khi video đó đóng hoặc rời trang. */
export function videoStarts(players: Iterable<Player>, close: () => void): () => void {
	for (const player of players) player.pause();
	for (const other of openVideos) other();
	openVideos.add(close);
	return () => void openVideos.delete(close);
}

/** Gọi khi một trình phát âm thanh bắt đầu phát. */
export function audioStarts(player: Player, players: Iterable<Player>) {
	for (const other of players) if (other !== player) other.pause();
	for (const close of openVideos) close();
}
