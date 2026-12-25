import { LEAP_MONTHS, monthLabel, MONTHS } from "@/admin/media/photoMonth";

/** The twelve months and, apart, the twelve leap ones, for a <select>. */
export function MonthOptions() {
	return (
		<>
			<optgroup label="Tháng thường">
				{MONTHS.map((month) => (
					<option key={month} value={month}>
						{monthLabel(month)}
					</option>
				))}
			</optgroup>
			<optgroup label="Tháng nhuận (âm lịch)">
				{LEAP_MONTHS.map((month) => (
					<option key={month} value={month}>
						{monthLabel(month)}
					</option>
				))}
			</optgroup>
		</>
	);
}
