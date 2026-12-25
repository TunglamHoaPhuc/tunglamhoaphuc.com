// Ngày giờ của một khóa tu, như chữ trên lịch.
import type { TimeSlot } from "@/lib/calendar/event-time";

const day = (iso: string) => iso.split("-").reverse().join("/");
export const courseDays = ({ startDate, endDate }: { startDate: string; endDate: string }) => (startDate === endDate ? day(startDate) : `${day(startDate)} – ${day(endDate)}`);
export const courseTimes = ({ times }: { times: TimeSlot[] }) => times.flatMap(({ label, time }) => (time?.trim() ? [[label?.trim(), time.trim()].filter(Boolean).join(" ")] : [])).join(", ");
