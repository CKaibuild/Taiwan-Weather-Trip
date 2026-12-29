/**
 * Taiwan official national holidays & makeup holidays (2026–2027)
 * Source: 行政院人事行政總處（DGPA）中華民國 115 年（2026）、116 年（2027）政府行政機關辦公日曆表
 * (Per the 2025 amendment to the Commemoration Days and Holidays Implementation Act,
 *  there are no makeup workdays in 2026 or 2027; holidays falling on weekends receive makeup days off.)
 */
export const TAIWAN_NATIONAL_HOLIDAYS: Record<string, string> = {
  // 2026（民國 115 年）
  '2026-01-01': '元旦',
  '2026-02-15': '小年夜',
  '2026-02-16': '農曆除夕',
  '2026-02-17': '春節初一',
  '2026-02-18': '春節初二',
  '2026-02-19': '春節初三',
  '2026-02-20': '春節補假',
  '2026-02-27': '和平紀念日補假',
  '2026-02-28': '和平紀念日',
  '2026-04-03': '兒童節補假',
  '2026-04-04': '兒童節',
  '2026-04-05': '清明節',
  '2026-04-06': '清明節補假',
  '2026-05-01': '勞動節',
  '2026-06-19': '端午節',
  '2026-09-25': '中秋節',
  '2026-09-28': '教師節',
  '2026-10-09': '國慶日補假',
  '2026-10-10': '國慶日',
  '2026-10-25': '光復節',
  '2026-10-26': '光復節補假',
  '2026-12-25': '行憲紀念日',

  // 2027（民國 116 年）
  '2027-01-01': '元旦',
  '2027-02-04': '小年夜',
  '2027-02-05': '農曆除夕',
  '2027-02-06': '春節初一',
  '2027-02-07': '春節初二',
  '2027-02-08': '春節初三',
  '2027-02-09': '春節補假',
  '2027-02-10': '春節補假',
  '2027-02-28': '和平紀念日',
  '2027-03-01': '和平紀念日補假',
  '2027-04-04': '兒童節',
  '2027-04-05': '清明節',
  '2027-04-06': '兒童節補假',
  '2027-04-30': '勞動節補假',
  '2027-05-01': '勞動節',
  '2027-06-09': '端午節',
  '2027-09-15': '中秋節',
  '2027-09-28': '教師節',
  '2027-10-10': '國慶日',
  '2027-10-11': '國慶日補假',
  '2027-10-25': '光復節',
  '2027-12-24': '行憲紀念日補假',
  '2027-12-25': '行憲紀念日',
  '2027-12-31': '元旦補假',
};

const FIXED_SOLAR_HOLIDAYS: Record<string, string> = {
  '01-01': '元旦',
  '02-28': '和平紀念日',
  '04-04': '兒童節',
  '05-01': '勞動節',
  '09-28': '教師節',
  '10-10': '國慶日',
  '10-25': '光復節',
  '12-25': '行憲紀念日',
};

const COVERED_YEARS = new Set([2026, 2027]);

export interface TaiwanHolidayInfo {
  isWeekend: boolean;
  isNationalHoliday: boolean;
  isHoliday: boolean;
  holidayName: string | null;
  shortBadgeLabel: string | null;
}

/**
 * Look up the official Taiwan national holiday name for a YYYY-MM-DD date.
 * Uses the exact DGPA calendar for 2026–2027, and falls back to fixed solar
 * national holidays for future years.
 */
export function getTaiwanHolidayName(isoDate: string): string | null {
  if (!isoDate) return null;
  const direct = TAIWAN_NATIONAL_HOLIDAYS[isoDate];
  if (direct) return direct;

  const match = isoDate.match(/^(\d{4})-(\d{2}-\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  if (COVERED_YEARS.has(year)) {
    return null;
  }
  return FIXED_SOLAR_HOLIDAYS[match[2]] ?? null;
}

/**
 * Produce a concise 2–3 character badge label suitable for compact 7-day date cards.
 */
export function getShortHolidayBadge(holidayName: string | null): string | null {
  if (!holidayName) return null;
  if (holidayName.includes('補假')) return '補假';
  if (holidayName === '和平紀念日') return '228';
  if (holidayName === '行憲紀念日') return '行憲日';
  if (holidayName === '農曆除夕') return '除夕';
  if (holidayName.startsWith('春節')) return holidayName.replace('春節', '');
  return holidayName.length <= 3 ? holidayName : holidayName.slice(0, 3);
}

/**
 * Determine whether a YYYY-MM-DD date is a weekend, national holiday, or general day off (休假日).
 */
export function getTaiwanHolidayInfo(
  isoDate: string,
  knownIsWeekend?: boolean
): TaiwanHolidayInfo {
  let isWeekend = Boolean(knownIsWeekend);
  if (knownIsWeekend === undefined) {
    const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (match) {
      const dt = new Date(
        Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
      );
      const dayOfWeek = dt.getUTCDay();
      isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    }
  }

  const holidayName = getTaiwanHolidayName(isoDate);
  const isNationalHoliday = holidayName !== null;
  const isHoliday = isWeekend || isNationalHoliday;

  return {
    isWeekend,
    isNationalHoliday,
    isHoliday,
    holidayName,
    shortBadgeLabel: getShortHolidayBadge(holidayName),
  };
}
