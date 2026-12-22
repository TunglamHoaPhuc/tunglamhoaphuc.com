// The pure part of picking several pictures: the list keeps the order in which they were ticked, whatever page, folder
// or search they were ticked in.

/** Ticking adds the picture at the end; ticking it again takes it out and leaves the others in their order. */
export function toggleSelected<T extends { id: string }>(selected: readonly T[], item: T): T[] {
	return selected.some((old) => old.id === item.id) ? selected.filter((old) => old.id !== item.id) : [...selected, item];
}

/** Adds the picture at the end unless it is ticked already. */
export function addSelected<T extends { id: string }>(selected: readonly T[], item: T): T[] {
	return selected.some((old) => old.id === item.id) ? [...selected] : [...selected, item];
}
