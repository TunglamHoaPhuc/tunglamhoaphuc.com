// One upload from the choice of the files to the end, the same on the three screens that send pictures: the folder first, then the queue.
import { useEffect, useRef, type ReactNode } from "react";
import { useQueueBusy, useUploadQueue } from "./UploadProgress";
import type { UploadTarget } from "./uploadPicture";
import type { QueueView, UploadOutcome, UploadPlan, UploadQueue, UploadSteps } from "./uploadQueue";
import { useUploadPlace } from "./uploadTarget";

export type Uploads = {
	queue: QueueView;
	/** From the choice of the files on, the folder being made included. */
	busy: boolean;
	/** Where the pictures go, said beforehand; null when the person picks the folder. */
	line: ReactNode;
	/** The pictures are filed by themselves (inside an article or a holding). */
	automatic: boolean;
	/** `notices`: what went less than well with this upload as a whole. */
	start: (files: File[], ...notices: string[]) => void;
	/** Again those that failed or were stopped, or only the one named. */
	retry: (only?: number) => void;
};

export function useUploads<R>({ enabled, queue: shared, folderId = null, steps, onEnd }: { enabled: boolean; /** A queue that outlives the screen; without one the screen has its own, which stops with it. */ queue?: UploadQueue<R>; /** A folder the person chose: it is used as it is. */ folderId?: string | null; steps: (target: UploadTarget) => UploadSteps<R>; onEnd?: (outcome: UploadOutcome<R>) => void }): Uploads {
	const own = useUploadQueue<R>();
	const queue = shared ?? own;
	const busy = useQueueBusy(queue);
	const place = useUploadPlace(enabled && !folderId);
	const alive = useRef(true);
	useEffect(() => {
		alive.current = true;
		return () => {
			alive.current = false;
		};
	}, []);

	async function go(notices: string[], send: (plan: UploadPlan<R>) => Promise<UploadOutcome<R> | null>) {
		if (queue.isBusy() || !enabled) return;
		queue.say(notices);
		const outcome = await send(async () => {
			if (folderId) return steps({ folderId, photoMonth: place.month });
			const { notice, ...target } = await place.ready();
			if (notice) queue.say([...notices, notice]);
			return steps(target);
		});
		if (outcome && alive.current) onEnd?.(outcome);
	}

	return {
		queue,
		busy,
		line: folderId ? null : place.line,
		automatic: place.automatic,
		start: (files, ...notices) => void go(notices.filter(Boolean), (plan) => queue.start(files, plan)),
		retry: (only) => void go([], (plan) => queue.retry(plan, only)),
	};
}
