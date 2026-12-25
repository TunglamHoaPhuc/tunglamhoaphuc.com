// The queue every upload of pictures goes through: the library, the gallery of a post, the album of a holding. Plain code, no React:
// UploadProgress.tsx draws it. How many go at once was measured, not guessed:
//   - preparing a picture (decoding, resizing, up to eight WebP files) runs on the page's own thread and holds hundreds of MB, so few at a time;
//   - sending is waiting for the network, so more at a time, but never more bytes than the server's memory takes at once.

/** Pictures chosen at once. */
export const UPLOAD_MAX = 200;
/** Pictures on their way at once, from the first step to the answer. */
export const SEND_PARALLEL = 6;
/** Of those, how many are being prepared. */
export const PREPARE_PARALLEL = 2;
/**
 * Bytes on their way at once. A Worker has 128 MB, holds a request three to four times while it reads it, and may get all of them in one
 * isolate. Pictures the browser shrank (about 2 MB) never reach this; originals sent as they are (a GIF of 15 MB) go one at a time.
 */
export const SEND_BYTES = 24 * 1024 * 1024;

export type UploadStatus = "waiting" | "preparing" | "uploading" | "done" | "duplicate" | "error" | "stopped";
export type UploadRow = {
	key: number;
	name: string;
	status: UploadStatus;
	message: string;
	/** Bytes as chosen, and as sent (null until it is prepared). */
	before: number;
	after: number | null;
	/** Something to know about the picture itself (it is small). */
	note: string;
	/** The library's own copy, when the picture was there already. */
	existingId: string;
};

export type Prepared = { form: FormData; /** What goes over the line. */ bytes: number; /** The picture without its smaller copies. */ size: number; note?: string };
/** `value` null: nothing to put on the screen that asked (the library already has the picture, and shows it). */
export type Sent<R> = { value: R | null; status: "done" | "duplicate"; message?: string; existingId?: string };

export type UploadSteps<R> = {
	prepare: (file: File) => Promise<Prepared>;
	send: (form: FormData) => Promise<Sent<R>>;
	/** What an error says to the person. */
	explain: (error: unknown) => string;
	/**
	 * Called as pictures arrive: one that is late holds back those after it. `order` is everything that has arrived of the list so far, as it
	 * was chosen: a picture sent again later has its place in the middle (placeArrived).
	 */
	onReady?: (values: R[], order: R[]) => void;
};
/** The steps, or what makes them (the folder is made first): the queue is busy, and can be stopped, from then on. */
export type UploadPlan<R> = UploadSteps<R> | (() => Promise<UploadSteps<R>>);

export type UploadState = { rows: readonly UploadRow[]; busy: boolean; stopping: boolean; /** What went less than well with the upload as a whole. */ notices: readonly string[] };
/** `values` in the order the pictures were chosen. */
export type UploadOutcome<R> = { values: R[]; failed: number; stopped: number };

export type UploadCounts = { total: number; done: number; failed: number; stopped: number; left: number };
export function countRows(rows: readonly UploadRow[]): UploadCounts {
	const counts: UploadCounts = { total: rows.length, done: 0, failed: 0, stopped: 0, left: 0 };
	for (const { status } of rows) {
		if (status === "done" || status === "duplicate") counts.done++;
		else if (status === "error") counts.failed++;
		else if (status === "stopped") counts.stopped++;
		else counts.left++;
	}
	return counts;
}

/** What was chosen, cut to what goes in one time and to the room there is. */
export function takeBatch<T>(chosen: readonly T[], room = Infinity): { taken: T[]; left: number } {
	const taken = chosen.slice(0, Math.max(0, Math.min(UPLOAD_MAX, room)));
	return { taken, left: chosen.length - taken.length };
}

/**
 * Puts pictures that arrived into a gallery, each where it was chosen: next to those of the same upload that are there, or else at the end.
 * `before`: what the gallery held when the upload began; a chosen picture that is one of these stays where it is and draws no others to it.
 */
export function placeArrived<T extends { mediaId: string }>(items: readonly T[], arrived: readonly T[], { order, before, max }: { order: readonly string[]; before: ReadonlySet<string>; max: number }): { items: T[]; /** Those there was no room for. */ dropped: number } {
	const out = [...items];
	const mine = order.filter((id) => !before.has(id));
	let dropped = 0;
	for (const item of arrived) {
		if (out.some((one) => one.mediaId === item.mediaId)) continue;
		if (out.length >= max) {
			dropped++;
			continue;
		}
		const place = mine.indexOf(item.mediaId);
		const find = (id: string) => out.findIndex((one) => one.mediaId === id);
		const previous = mine.slice(0, Math.max(0, place)).reverse().map(find).find((at) => at >= 0);
		const next = mine.slice(place + 1).map(find).find((at) => at >= 0);
		out.splice(previous !== undefined ? previous + 1 : (next ?? out.length), 0, item);
	}
	return { items: out, dropped };
}

/** Lets `size` units through at once, first come first served. The answer of `take` gives the units back. */
export function gate(size: number): { take: (units?: number) => Promise<() => void> } {
	let free = size;
	const waiting: { units: number; go: () => void }[] = [];
	const serve = () => {
		while (waiting.length && waiting[0].units <= free) {
			const next = waiting.shift()!;
			free -= next.units;
			next.go();
		}
	};
	return {
		take: (units = 1) =>
			new Promise((resolve) => {
				const asked = Math.min(Math.max(0, units), size); // more than there is: alone
				waiting.push({
					units: asked,
					go: () =>
						resolve(() => {
							free += asked;
							serve();
						}),
				});
				serve();
			}),
	};
}

/** One for the whole page: two uploads at once (the gallery of a post and the library) take no more together than one alone. */
const line = { pictures: gate(SEND_PARALLEL), prepare: gate(PREPARE_PARALLEL), send: gate(SEND_BYTES) };

type Entry = { key: number; file: File };
/** What a screen needs of the queue to draw it, whatever the pictures become. */
export type QueueView = Pick<UploadQueue<unknown>, "subscribe" | "getState" | "isBusy" | "stop" | "clear">;

export class UploadQueue<R> {
	private state: UploadState = { rows: [], busy: false, stopping: false, notices: [] };
	private readonly listeners = new Set<() => void>();
	/** The files not sent yet, for another try; a picture that arrived is let go of at once. */
	private files = new Map<number, File>();
	/** What the pictures of the list became, by row. */
	private values = new Map<number, R>();
	private lastKey = 0;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => void this.listeners.delete(listener);
	};
	readonly getState = (): UploadState => this.state;
	readonly isBusy = (): boolean => this.state.busy;

	private set(change: Partial<UploadState>) {
		this.state = { ...this.state, ...change };
		for (const listener of [...this.listeners]) listener();
	}
	private patch(key: number, change: Partial<UploadRow>) {
		this.set({ rows: this.state.rows.map((row) => (row.key === key ? { ...row, ...change } : row)) });
	}

	/** Sends `files`; the list of the time before goes. Null when an upload is running or there is nothing to send. */
	async start(files: readonly File[], plan: UploadPlan<R>): Promise<UploadOutcome<R> | null> {
		if (this.state.busy || !files.length) return null;
		const entries = files.map((file): Entry => ({ key: ++this.lastKey, file }));
		this.files = new Map(entries.map(({ key, file }) => [key, file]));
		this.values.clear();
		this.set({ rows: entries.map(({ key, file }) => ({ key, name: file.name, status: "waiting", message: "", before: file.size, after: null, note: "", existingId: "" })) });
		return this.run(entries, plan);
	}

	/** Sends again those that failed or were stopped, or only the one named. */
	async retry(plan: UploadPlan<R>, only?: number): Promise<UploadOutcome<R> | null> {
		if (this.state.busy) return null;
		const again = (row: UploadRow) => (row.status === "error" || row.status === "stopped") && (only === undefined || row.key === only) && this.files.has(row.key);
		const entries = this.state.rows.filter(again).map(({ key }): Entry => ({ key, file: this.files.get(key)! }));
		if (!entries.length) return null;
		this.set({ rows: this.state.rows.map((row) => (again(row) ? { ...row, status: "waiting", message: "", after: null } : row)) });
		return this.run(entries, plan);
	}

	/** Starts no more pictures. Those on the line go through: cut off halfway, the library might hold a picture no screen knows of. */
	readonly stop = (): void => {
		if (this.state.busy && !this.state.stopping) this.set({ stopping: true });
	};

	readonly say = (notices: readonly string[]): void => this.set({ notices });

	readonly clear = (): void => {
		if (this.state.busy) return;
		this.files.clear();
		this.values.clear();
		this.set({ rows: [] });
	};

	private async run(entries: Entry[], plan: UploadPlan<R>): Promise<UploadOutcome<R>> {
		this.set({ busy: true, stopping: false });
		const valuesOf = (list: readonly { key: number }[]): R[] => list.flatMap(({ key }) => (this.values.has(key) ? [this.values.get(key)!] : []));
		const settled = new Array<boolean>(entries.length).fill(false);
		let next = 0;
		let delivered = 0;
		const deliver = (steps: UploadSteps<R>) => {
			const from = delivered;
			while (settled[delivered]) delivered++;
			const ready = valuesOf(entries.slice(from, delivered));
			if (ready.length) steps.onReady?.(ready, valuesOf(this.state.rows));
		};
		try {
			const steps = typeof plan === "function" ? await plan() : plan;
			const worker = async () => {
				while (next < entries.length && !this.state.stopping) {
					const at = next++;
					const value = await this.one(entries[at], steps);
					if (value !== null) this.values.set(entries[at].key, value);
					settled[at] = true;
					deliver(steps);
				}
			};
			await Promise.all(Array.from({ length: Math.min(SEND_PARALLEL, entries.length) }, worker));
		} finally {
			this.set({ busy: false, stopping: false, rows: this.state.rows.map((row) => (row.status === "waiting" ? { ...row, status: "stopped" } : row)) });
		}
		const keys = new Set(entries.map((entry) => entry.key));
		const { failed, stopped } = countRows(this.state.rows.filter((row) => keys.has(row.key)));
		return { values: valuesOf(entries), failed, stopped };
	}

	/** One picture from the file to the answer; what goes wrong is told in its row and stops no other. */
	private async one({ key, file }: Entry, steps: UploadSteps<R>): Promise<R | null> {
		const stopped = (): null => {
			this.patch(key, { status: "stopped", after: null });
			return null;
		};
		const leave = await line.pictures.take();
		let giveBack = await line.prepare.take();
		try {
			if (this.state.stopping) return stopped();
			this.patch(key, { status: "preparing" });
			const prepared = await steps.prepare(file);
			giveBack();
			giveBack = await line.send.take(prepared.bytes);
			if (this.state.stopping) return stopped();
			this.patch(key, { status: "uploading", after: prepared.size, note: prepared.note ?? "" });
			const sent = await steps.send(prepared.form);
			this.files.delete(key);
			this.patch(key, { status: sent.status, message: sent.message ?? "", existingId: sent.existingId ?? "" });
			return sent.value;
		} catch (error) {
			this.patch(key, { status: "error", message: steps.explain(error) });
			return null;
		} finally {
			giveBack();
			leave();
		}
	}
}
