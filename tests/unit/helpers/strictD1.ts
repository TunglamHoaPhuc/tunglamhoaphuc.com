// Cloudflare D1 refuses what node:sqlite accepts: more than 100 bound values in one statement ("too many SQL variables"), and a LIKE pattern
// of more than 50 bytes ("LIKE or GLOB pattern too complex"). `strictD1(raw)` makes a test database refuse them the same way.
// https://developers.cloudflare.com/d1/platform/limits/
import type { DatabaseSync } from "node:sqlite";

const MAX_VALUES = 100;
const MAX_PATTERN_BYTES = 50;

function matches(pattern: unknown, value: unknown, escape?: unknown): number | null {
	if (pattern === null || value === null) return null;
	if (Buffer.byteLength(String(pattern)) > MAX_PATTERN_BYTES) throw new Error("LIKE or GLOB pattern too complex");
	let source = "";
	const chars = [...String(pattern)];
	for (let i = 0; i < chars.length; i++) {
		if (escape !== undefined && chars[i] === escape) source += (chars[++i] ?? "").replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");
		else source += chars[i] === "%" ? "[^]*" : chars[i] === "_" ? "[^]" : chars[i].replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");
	}
	// SQLite folds the case of ASCII letters only.
	const fold = (text: string) => text.replace(/[A-Z]/g, (letter) => letter.toLowerCase());
	return new RegExp(`^${fold(source)}$`, "u").test(fold(String(value))) ? 1 : 0;
}

export function strictD1(raw: DatabaseSync): void {
	raw.function("like", { deterministic: true }, (pattern, value) => matches(pattern, value));
	raw.function("like", { deterministic: true }, (pattern, value, escape) => matches(pattern, value, escape));
	const prepare = raw.prepare.bind(raw);
	raw.prepare = ((sql: string) => {
		const statement = prepare(sql);
		for (const name of ["get", "all", "run"] as const) {
			const call = statement[name].bind(statement) as (...values: unknown[]) => unknown;
			statement[name] = ((...values: unknown[]) => {
				if (values.length > MAX_VALUES) throw new Error("too many SQL variables");
				return call(...values);
			}) as never;
		}
		return statement;
	}) as typeof raw.prepare;
}
