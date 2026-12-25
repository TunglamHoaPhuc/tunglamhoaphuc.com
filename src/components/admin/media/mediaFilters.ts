// The state of the shared filter bar (MediaFilterBar) and how it is asked of the API. No React here, so it is tested on its own.
export type MediaFilters = { year: string; month: string; categoryId: string; seriesId: string; title: string; starred: boolean };

export const NO_FILTERS: MediaFilters = { year: "", month: "", categoryId: "", seriesId: "", title: "", starred: false };

/** Adds the filters that are set to a request; an empty bar adds nothing, so the answer is the one the library gave before. */
export function addFilters(params: URLSearchParams, filters: MediaFilters): void {
	for (const name of ["year", "month", "categoryId", "seriesId"] as const) if (filters[name]) params.set(name, filters[name]);
	if (filters.title.trim()) params.set("title", filters.title.trim());
	if (filters.starred) params.set("starred", "1");
}

export const activeFilters = (filters: MediaFilters): number => Object.values({ ...filters, title: filters.title.trim() }).filter(Boolean).length;
