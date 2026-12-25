// The two temples a post can be about (post.temple, RV-28). "" = nobody has said which one yet: nothing is shown on the site.
export const TEMPLES = [
	{ value: "hoa-phuc", name: "Tùng Lâm Hòa Phúc" },
	{ value: "quynh-nhai", name: "Chùa Quỳnh Nhai" },
] as const;

export const TEMPLE_VALUES = ["", ...TEMPLES.map((temple) => temple.value)] as const;

export const templeName = (value: unknown): string => TEMPLES.find((temple) => temple.value === value)?.name ?? "";
