// The text of a post and its picture gallery are saved apart but share one version on the server (post.version), and the edit screen
// shows both. This keeps the version each of the two was read at, and moves the other one along when this page itself saved. A version
// that somebody else made is never skipped: the side that has not read it keeps its old number, so the server refuses its next save (409).

export type Side = "post" | "gallery";

export type VersionLink = {
	/** The version to send with the next save of this side. */
	version: (side: Side) => number | undefined;
	/** This side was loaded from the server. */
	read: (side: Side, version: number) => void;
	/** This page saved this side and nothing of the other: `from` was sent, `to` came back. Not for restoring an old version, which can change the gallery too. */
	wrote: (side: Side, from: number, to: number) => void;
	/** Runs the saves of the page one after the other, so that each one knows the version the one before it made. */
	inTurn: <T>(job: () => Promise<T>) => Promise<T>;
};

export function createVersionLink(): VersionLink {
	const versions: Partial<Record<Side, number>> = {};
	/** The versions from which a save of this page made the next one, by the side that was saved. */
	const steps: Record<Side, Set<number>> = { post: new Set(), gallery: new Set() };
	let last: Promise<unknown> = Promise.resolve();

	const otherOf = (side: Side): Side => (side === "post" ? "gallery" : "post");
	/** Past the saves of the other side made here: they left this side as it was. */
	const follow = (side: Side, version: number) => {
		let now = version;
		while (steps[otherOf(side)].has(now)) now += 1;
		return now;
	};

	return {
		version: (side) => versions[side],
		read: (side, version) => {
			versions[side] = follow(side, version);
		},
		wrote: (side, from, to) => {
			versions[side] = to;
			// One save moves the version by one. A higher number holds a save of somebody else too: the other side must not skip that.
			if (to !== from + 1) return;
			steps[side].add(from);
			const other = versions[otherOf(side)];
			if (other !== undefined) versions[otherOf(side)] = follow(otherOf(side), other);
		},
		inTurn: (job) => {
			const run = last.then(job);
			last = run.catch(() => undefined);
			return run;
		},
	};
}
