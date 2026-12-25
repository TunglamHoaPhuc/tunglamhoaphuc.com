import { describe, expect, it, vi } from "vitest";
import { countRows, gate, placeArrived, PREPARE_PARALLEL, SEND_BYTES, SEND_PARALLEL, takeBatch, UPLOAD_MAX, UploadQueue, type UploadSteps } from "@/components/admin/media/uploadQueue";
import { leaveText } from "@/components/admin/post-gallery/logic";

const files = (count: number) => Array.from({ length: count }, (_, i) => new File(["x"], `anh-${i + 1}.jpg`));
const wait = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

/** Steps that say what ran at the same time. `fail` names the pictures refused; the picture's name is the value. */
function steps({ bytes = 2_000_000, fail = () => false, sendMs = () => 1 }: { bytes?: number; fail?: (name: string) => boolean; sendMs?: (name: string) => number } = {}) {
	const seen = { preparing: 0, mostPreparing: 0, sending: 0, mostSending: 0, sent: [] as string[], ready: [] as string[][] };
	const plan: UploadSteps<string> = {
		prepare: async (file) => {
			seen.mostPreparing = Math.max(seen.mostPreparing, ++seen.preparing);
			await wait();
			seen.preparing--;
			const form = new FormData();
			form.append("name", file.name);
			return { form, bytes, size: 10 };
		},
		send: async (form) => {
			const name = String(form.get("name"));
			seen.sent.push(name);
			seen.mostSending = Math.max(seen.mostSending, ++seen.sending);
			await wait(sendMs(name));
			seen.sending--;
			if (fail(name)) throw new Error(`hỏng ${name}`);
			return { value: name, status: "done" };
		},
		explain: (error) => (error as Error).message,
		onReady: (values) => void seen.ready.push(values),
	};
	return { plan, seen };
}
const names = (count: number) => files(count).map((file) => file.name);
/** A gallery that takes pictures in as they arrive, the way the screens do. */
function gallery(start: string[] = [], max = 1000) {
	const before = new Set(start);
	const list = { items: start.map((mediaId) => ({ mediaId })), dropped: 0 };
	const onReady = (values: string[], order: string[]) => {
		const { items, dropped } = placeArrived(list.items, values.map((mediaId) => ({ mediaId })), { order, before, max });
		list.items = items;
		list.dropped += dropped;
	};
	return { list, onReady, shown: () => list.items.map((item) => item.mediaId) };
}

describe("the queue", () => {
	it("sends 200 pictures, a few prepared and six on their way at once, and gives them back in the order chosen", async () => {
		const queue = new UploadQueue<string>();
		const { plan, seen } = steps({ sendMs: (name) => (name.length % 3) * 2 });
		const outcome = await queue.start(files(UPLOAD_MAX), plan);
		expect(outcome).toEqual({ values: names(UPLOAD_MAX), failed: 0, stopped: 0 });
		expect(seen.mostPreparing).toBe(PREPARE_PARALLEL);
		expect(seen.mostSending).toBeLessThanOrEqual(SEND_PARALLEL);
		expect(seen.ready.flat()).toEqual(names(UPLOAD_MAX));
		expect(countRows(queue.getState().rows)).toEqual({ total: 200, done: 200, failed: 0, stopped: 0, left: 0 });
		expect(queue.isBusy()).toBe(false);
	});

	it("a picture that fails stops no other, and only it is sent again", async () => {
		const queue = new UploadQueue<string>();
		const first = steps({ fail: (name) => name === "anh-2.jpg" || name === "anh-5.jpg" });
		expect(await queue.start(files(8), first.plan)).toMatchObject({ failed: 2, values: ["anh-1.jpg", "anh-3.jpg", "anh-4.jpg", "anh-6.jpg", "anh-7.jpg", "anh-8.jpg"] });
		const bad = queue.getState().rows.filter((row) => row.status === "error");
		expect(bad.map((row) => row.message)).toEqual(["hỏng anh-2.jpg", "hỏng anh-5.jpg"]);

		const second = steps();
		expect(await queue.retry(second.plan, bad[1].key)).toMatchObject({ values: ["anh-5.jpg"], failed: 0 });
		expect(second.seen.sent).toEqual(["anh-5.jpg"]);
		expect(await queue.retry(steps().plan)).toMatchObject({ values: ["anh-2.jpg"] });
		expect(countRows(queue.getState().rows)).toMatchObject({ total: 8, done: 8 });
		expect(await queue.retry(steps().plan)).toBeNull();
	});

	it("a file that cannot be prepared is an error of its own", async () => {
		const queue = new UploadQueue<string>();
		const { plan } = steps();
		const prepare = plan.prepare;
		plan.prepare = async (file) => (file.name === "anh-1.jpg" ? Promise.reject(new Error("không phải là ảnh")) : prepare(file));
		expect(await queue.start(files(4), plan)).toMatchObject({ failed: 1, values: ["anh-2.jpg", "anh-3.jpg", "anh-4.jpg"] });
	});

	it("stopped: those being sent go through, no other begins, and the rest can go on later", async () => {
		const queue = new UploadQueue<string>();
		// the first is late, so that some behind it have arrived and some have not when it stops
		const { plan, seen } = steps({ sendMs: (name) => (name === "anh-1.jpg" ? 60 : 20) });
		const album = gallery();
		plan.onReady = album.onReady;
		const running = queue.start(files(40), plan);
		await vi.waitFor(() => expect(seen.sent.length).toBeGreaterThanOrEqual(3));
		queue.stop();
		const sentAtStop = seen.sent.length;
		expect(queue.getState().stopping).toBe(true);
		const outcome = (await running)!;
		expect(seen.sent).toHaveLength(sentAtStop);
		expect(outcome.values).toEqual(names(40).filter((name) => seen.sent.includes(name)));
		expect(album.shown()).toEqual(outcome.values);
		expect(outcome.stopped).toBe(40 - sentAtStop);
		expect(queue.getState()).toMatchObject({ busy: false, stopping: false });

		const rest = steps();
		rest.plan.onReady = album.onReady;
		expect((await queue.retry(rest.plan))!.values).toEqual(names(40).filter((name) => !seen.sent.includes(name)));
		expect(album.shown()).toEqual(names(40));
	});

	it("pictures sent again later go to the place they were chosen for, not to the end", async () => {
		const queue = new UploadQueue<string>();
		const album = gallery(["cũ-1", "anh-4.jpg", "cũ-2"]);
		const first = steps({ fail: (name) => ["anh-1.jpg", "anh-3.jpg", "anh-6.jpg"].includes(name) });
		first.plan.onReady = album.onReady;
		await queue.start(files(6), first.plan);
		// anh-4 was in the album before: it stays where it is, and the others do not gather round it
		expect(album.shown()).toEqual(["cũ-1", "anh-4.jpg", "cũ-2", "anh-2.jpg", "anh-5.jpg"]);
		album.list.items = [...album.list.items].filter((item) => item.mediaId !== "anh-5.jpg"); // taken out by hand: it must not come back
		const third = queue.getState().rows.find((row) => row.name === "anh-3.jpg")!;
		for (const only of [third.key, undefined]) {
			const again = steps();
			again.plan.onReady = album.onReady;
			await queue.retry(again.plan, only);
		}
		expect(album.shown()).toEqual(["cũ-1", "anh-4.jpg", "cũ-2", "anh-1.jpg", "anh-2.jpg", "anh-3.jpg", "anh-6.jpg"]);
	});

	it("is busy from the start on, while the folder is being made: the rows are there, and it can be stopped and gone on with", async () => {
		const queue = new UploadQueue<string>();
		const { plan, seen } = steps();
		let ready!: () => void;
		const folder = new Promise<void>((resolve) => (ready = resolve));
		const running = queue.start(files(3), async () => (await folder, plan));
		expect(queue.isBusy()).toBe(true);
		expect(queue.getState().rows).toHaveLength(3);
		queue.stop();
		ready();
		expect(await running).toEqual({ values: [], failed: 0, stopped: 3 });
		expect(seen.sent).toEqual([]);
		expect(await queue.retry(async () => plan)).toMatchObject({ values: names(3) });
	});

	it("two queues at once stay together within what the page and the server can take", async () => {
		const { plan, seen } = steps({ sendMs: () => 3 });
		await Promise.all([new UploadQueue<string>().start(files(15), plan), new UploadQueue<string>().start(files(15), plan)]);
		expect(seen.mostSending).toBeLessThanOrEqual(SEND_PARALLEL);
		expect(seen.mostPreparing).toBeLessThanOrEqual(PREPARE_PARALLEL);
		const large = steps({ bytes: 15 * 1024 * 1024, sendMs: () => 3 });
		await Promise.all([new UploadQueue<string>().start(files(3), large.plan), new UploadQueue<string>().start(files(3), large.plan)]);
		expect(large.seen.mostSending).toBe(Math.floor(SEND_BYTES / (15 * 1024 * 1024)));
	});

	it("large files go few at a time: never more bytes on their way than the server can hold", async () => {
		const queue = new UploadQueue<string>();
		const { plan, seen } = steps({ bytes: 15 * 1024 * 1024, sendMs: () => 3 });
		await queue.start(files(6), plan);
		expect(seen.mostSending).toBe(Math.floor(SEND_BYTES / (15 * 1024 * 1024)));
		const over = steps({ bytes: SEND_BYTES * 2, sendMs: () => 3 });
		expect(await new UploadQueue<string>().start(files(3), over.plan)).toMatchObject({ failed: 0 });
		expect(over.seen.mostSending).toBe(1);
	});

	it("a second upload waits for the first to end, and the list can be cleared only then", async () => {
		const queue = new UploadQueue<string>();
		const { plan } = steps();
		const running = queue.start(files(3), plan);
		expect(await queue.start(files(2), plan)).toBeNull();
		queue.clear();
		expect(queue.getState().rows).toHaveLength(3);
		await running;
		queue.clear();
		expect(queue.getState().rows).toEqual([]);
		expect(await queue.start([], plan)).toBeNull();
	});

	it("a row that does not change stays the same object, so a long list draws only what moved", async () => {
		const queue = new UploadQueue<string>();
		const shots: (readonly unknown[])[] = [];
		queue.subscribe(() => shots.push(queue.getState().rows));
		await queue.start(files(30), steps().plan);
		for (let i = 1; i < shots.length; i++) if (shots[i].length === shots[i - 1].length) expect(shots[i].filter((row, at) => row !== shots[i - 1][at]).length).toBeLessThanOrEqual(1);
	});
});

describe("the parts", () => {
	it("pictures that arrive fill the room there is and never push out one that was there", () => {
		const album = gallery(["cũ-1", "cũ-2"], 4);
		album.onReady(["b"], ["b"]);
		album.onReady(["a", "c"], ["a", "b", "c"]);
		expect(album.shown()).toEqual(["cũ-1", "cũ-2", "a", "b"]);
		expect(album.list.dropped).toBe(1);
		album.onReady(["b"], ["a", "b", "c"]); // the same picture chosen twice
		expect(album.list).toMatchObject({ dropped: 1, items: { length: 4 } });
	});
	it("takes at most 200, and no more than there is room for", () => {
		expect(takeBatch(names(230))).toMatchObject({ left: 30 });
		expect(takeBatch(names(230)).taken).toHaveLength(200);
		expect(takeBatch(names(20), 5)).toEqual({ taken: names(5), left: 15 });
		expect(takeBatch(names(3), 0)).toEqual({ taken: [], left: 3 });
	});
	it("the question before leaving a post names what is lost and what is not", () => {
		expect(leaveText({ words: true, gallery: false, uploading: false })).toBe("Nếu tiếp tục, những gì bạn vừa nhập sẽ mất.");
		expect(leaveText({ words: false, gallery: true, uploading: false })).toBe("Nếu tiếp tục, phần vừa đổi trong thư viện ảnh của bài sẽ mất. Ảnh đã tải lên vẫn nằm trong kho Media.");
		expect(leaveText({ words: true, gallery: true, uploading: true })).toBe(
			"Nếu tiếp tục, những gì bạn vừa nhập và phần vừa đổi trong thư viện ảnh của bài sẽ mất. Ảnh chưa tải xong sẽ không được tải. Ảnh đã tải lên vẫn nằm trong kho Media.",
		);
		expect(leaveText({ words: false, gallery: false, uploading: true })).toBe("Nếu tiếp tục, ảnh chưa tải xong sẽ không được tải.");
	});
	it("the gate serves in turn and gives back once", async () => {
		const door = gate(10);
		const order: string[] = [];
		const a = await door.take(8);
		const b = door.take(9).then((back) => (order.push("b"), back));
		const c = door.take(1).then((back) => (order.push("c"), back));
		await wait();
		expect(order).toEqual([]);
		a();
		(await b)();
		await c;
		expect(order).toEqual(["b", "c"]);
	});
});
