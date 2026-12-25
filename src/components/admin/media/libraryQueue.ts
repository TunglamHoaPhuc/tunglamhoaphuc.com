// The one queue every library box (UploadZone) sends through. It outlives the box: a picker that is closed some other way than with its own
// button, or a page that moves on, neither loses the pictures nor lets a second upload begin beside the first; the next box to open shows the
// upload that is running, "Dừng tải" included.
import { UploadQueue } from "./uploadQueue";

export const libraryQueue = new UploadQueue<string>();

/** Closing the tab would lose the pictures whether a box is open or not. */
const onUnload = (event: BeforeUnloadEvent) => {
	event.preventDefault();
	event.returnValue = "";
};
if (typeof window !== "undefined") {
	libraryQueue.subscribe(() => (libraryQueue.isBusy() ? window.addEventListener("beforeunload", onUnload) : window.removeEventListener("beforeunload", onUnload)));
}
