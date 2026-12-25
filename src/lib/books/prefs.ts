// Nền trang và cỡ chữ của trình đọc, nhớ trong trình duyệt. Màu và cỡ chữ do CSS đọc từ thẻ <html> (book-reader.css): đoạn mã PREFS_SCRIPT đặt
// chúng trước khi trang hiện lên nên người đã chọn nền tối không thấy nháy nền sáng. Không đọc được kho nhớ thì dùng nền ngà, cỡ 17.
export const PAPERS = [
	{ key: "sang", name: "Nền sáng" },
	{ key: "nga", name: "Nền ngà" },
	{ key: "toi", name: "Nền tối" },
] as const;
export type Paper = (typeof PAPERS)[number]["key"];
export type Prefs = { paper: Paper; size: number };

export const MIN_SIZE = 15;
export const MAX_SIZE = 22;
export const DEFAULT_PREFS: Prefs = { paper: "nga", size: 17 };
const KEY = "tlhp-doc-sach";

/** Giá trị đã nhớ; thứ gì lạ thì về mặc định. */
export function readPrefs(raw: string | null): Prefs {
	let value: Partial<Prefs> | null = null;
	try {
		value = JSON.parse(raw ?? "null") as Partial<Prefs> | null;
	} catch {
		// chuỗi hỏng
	}
	const paper = PAPERS.find((item) => item.key === value?.paper)?.key ?? DEFAULT_PREFS.paper;
	const size = typeof value?.size === "number" && value.size >= MIN_SIZE && value.size <= MAX_SIZE ? Math.round(value.size) : DEFAULT_PREFS.size;
	return { paper, size };
}

function show({ paper, size }: Prefs) {
	document.documentElement.dataset.sachNen = paper;
	document.documentElement.style.setProperty("--sach-co", `${size}px`);
}

/** Chạy trong trang trước khi chữ hiện (cùng việc với `readPrefs` + `show`, viết gọn). */
export const PREFS_SCRIPT = `try{var p=JSON.parse(localStorage.getItem(${JSON.stringify(KEY)})||"null")||{},h=document.documentElement;if(${JSON.stringify(PAPERS.map((item) => item.key))}.indexOf(p.paper)>=0)h.dataset.sachNen=p.paper;if(p.size>=${MIN_SIZE}&&p.size<=${MAX_SIZE})h.style.setProperty("--sach-co",Math.round(p.size)+"px")}catch(e){}`;

let current: Prefs | null = null;
const listeners = new Set<() => void>();

export function getPrefs(): Prefs {
	if (!current) {
		try {
			current = readPrefs(localStorage.getItem(KEY));
		} catch {
			current = DEFAULT_PREFS;
		}
	}
	return current;
}

export function setPrefs(change: Partial<Prefs>) {
	current = { ...getPrefs(), ...change };
	show(current);
	try {
		localStorage.setItem(KEY, JSON.stringify(current));
	} catch {
		// kho nhớ bị chặn: lựa chọn vẫn dùng được tới khi đóng trang
	}
	for (const tell of listeners) tell();
}

export function onPrefs(tell: () => void): () => void {
	// Tới trang sách bằng liên kết trong trang thì PREFS_SCRIPT không chạy: đặt lại ở đây.
	show(getPrefs());
	const elsewhere = (event: StorageEvent) => {
		if (event.key !== KEY) return;
		current = readPrefs(event.newValue);
		show(current);
		tell();
	};
	listeners.add(tell);
	window.addEventListener("storage", elsewhere);
	return () => {
		listeners.delete(tell);
		window.removeEventListener("storage", elsewhere);
	};
}
