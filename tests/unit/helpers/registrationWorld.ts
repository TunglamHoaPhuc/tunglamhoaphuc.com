// Courses and registrations for the CK-01 tests. Every person here is made up.
import type { DatabaseSync } from "node:sqlite";
import { world } from "./adminWorld";
import { SEEDS } from "./specialWorld";

export async function registrationWorld() {
	const w = await world(SEEDS);
	return w;
}

export function addEvent(raw: DatabaseSync, id: string, patch: Partial<Record<"start_date" | "end_date" | "status" | "registration_status" | "deleted_at" | "times" | "notes" | "title", string | null>> = {}) {
	const row = { start_date: "2027-01-10", end_date: "2027-01-12", status: "published", registration_status: "open", deleted_at: null, times: '[{"label":"Khai khóa","time":"08h00"},{"label":"Hoàn mãn","time":"16h00"}]', notes: "", title: `Khóa ${id}`, ...patch };
	raw
		.prepare("INSERT INTO calendar_event (id, slug, title, start_date, end_date, times, location, notes, status, registration_status, deleted_at) VALUES (?, ?, ?, ?, ?, ?, 'Tùng Lâm Hòa Phúc', ?, ?, ?, ?)")
		.run(id, `dia-chi-${id}`, row.title, row.start_date, row.end_date, row.times, row.notes, row.status, row.registration_status, row.deleted_at);
}

let made = 0;
export function addRegistration(raw: DatabaseSync, eventId: string, patch: Partial<Record<"full_name" | "dharma_name" | "phone" | "email" | "note" | "status" | "code" | "created_at", string> & { participants: number; retention_days: number | null }> = {}): number {
	made++;
	const phone = patch.phone ?? `09${String(10_000_000 + made)}`;
	const row = { full_name: `Người Thử ${made}`, dharma_name: "", email: `nguoi-thu-${made}@example.test`, note: "", status: "new", code: `TL-${String(made).padStart(4, "0")}-ABCD`, created_at: "2026-12-20T03:00:00.000Z", participants: 1, retention_days: 90, ...patch };
	const result = raw
		.prepare("INSERT INTO registration (code, event_id, full_name, dharma_name, phone, phone_key, email, participants, note, status, created_at, consent_at, retention_days) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
		.run(row.code, eventId, row.full_name, row.dharma_name, phone, phone, row.email, row.participants, row.note, row.status, row.created_at, row.created_at, row.retention_days);
	return Number(result.lastInsertRowid);
}
