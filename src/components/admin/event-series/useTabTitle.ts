"use client";

import { useEffect } from "react";

/** The browser tab carries the name of the thing on screen: several holdings are often open side by side. Before it is known, the page's own title stands. */
export function useTabTitle(name: string): void {
	useEffect(() => {
		if (name.trim()) document.title = `${name.trim()} – Quản trị Tùng Lâm Hòa Phúc`;
	}, [name]);
}
