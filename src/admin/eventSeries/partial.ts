// Pure, so that the route file (which only runs in the Worker) has nothing of its own to test.

/**
 * True when this answer to a publish or unpublish is an error that may come after some records already changed on the site: it stopped
 * midway, or met somebody else's change. What the site keeps in memory and at the edge must be dropped as after a success. A 400, 401, 403
 * or 404 is not among them, because it only goes out while nothing is written: after the first write publish.ts makes it a 409 (stopped).
 */
export function partialPublishMayShow(method: string, path: string, status: number): boolean {
	return method === "POST" && /^event-instances\/[^/]+\/(?:publish|unpublish)$/.test(path) && (status === 409 || status >= 500);
}
