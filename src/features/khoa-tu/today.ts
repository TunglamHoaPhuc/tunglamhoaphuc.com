/** Hôm nay theo giờ Việt Nam (+07:00, không có giờ mùa hè), dạng YYYY-MM-DD. */
export const todayInVietnam = (now: number = Date.now()): string => new Date(now + 7 * 3_600_000).toISOString().slice(0, 10);
