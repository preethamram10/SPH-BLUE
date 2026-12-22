export interface DayDietRow {
  day: number;
  breakfast: string;
  lunch: string;
  snacks: string;
  dinner: string;
}

export const DIET_MEAL_TIMES = [
  { key: "breakfast" as const, label: "Breakfast", timeLabel: "10:00 AM", hour: 10, minute: 0 },
  { key: "lunch" as const, label: "Lunch", timeLabel: "12:00 PM", hour: 12, minute: 0 },
  { key: "snacks" as const, label: "Snacks", timeLabel: "05:00 PM", hour: 17, minute: 0 },
  { key: "dinner" as const, label: "Dinner", timeLabel: "07:00 PM", hour: 19, minute: 0 },
];

export function parseDietDays(planText?: string): DayDietRow[] {
  if (!planText || !planText.trim()) return [];
  const days: DayDietRow[] = [];
  const regex =
    /\[?DAY\s*(\d+)\]?:?\s*[\r\n]+\s*(?:[•*-]\s*)?Breakfast:[ \t]*([^\r\n]*)[\r\n]+\s*(?:[•*-]\s*)?Lunch:[ \t]*([^\r\n]*)[\r\n]+\s*(?:[•*-]\s*)?Snacks:[ \t]*([^\r\n]*)[\r\n]+\s*(?:[•*-]\s*)?Dinner:[ \t]*([^\r\n]*)/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(planText)) !== null) {
    const dayNum = parseInt(match[1], 10);
    if (!Number.isNaN(dayNum)) {
      days.push({
        day: dayNum,
        breakfast: match[2].trim(),
        lunch: match[3].trim(),
        snacks: match[4].trim(),
        dinner: match[5].trim(),
      });
    }
  }
  return days.sort((a, b) => a.day - b.day);
}

function parseLocalCalendarDate(raw?: string): Date | null {
  if (!raw) return null;
  const s = String(raw).trim();
  const dmy = s.match(/^(\d{2})-(\d{2})-(\d{4})/);
  if (dmy) {
    return new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]), 0, 0, 0, 0);
  }
  const ymd = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (ymd) {
    return new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]), 0, 0, 0, 0);
  }
  const dt = new Date(s);
  if (Number.isNaN(dt.getTime())) return null;
  return new Date(dt.getFullYear(), dt.getMonth(), dt.getDate(), 0, 0, 0, 0);
}

/**
 * Day 1 starts the calendar day AFTER the appointment/payment is completed.
 */
export function getDietStartDate(appt: any): Date {
  const base =
    parseLocalCalendarDate(appt?.paidAt) ||
    parseLocalCalendarDate(appt?.appointmentDate) ||
    parseLocalCalendarDate(appt?.updatedAt) ||
    parseLocalCalendarDate(appt?.createdAt) ||
    new Date();
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + 1, 0, 0, 0, 0);
}

export function getDietDayStatus(appt: any, now: Date = new Date()): {
  days: DayDietRow[];
  startDate: Date;
  todayDayNum: number;
  todayMeal: DayDietRow | null;
  tomorrowDayNum: number | null;
  tomorrowMeal: DayDietRow | null;
  isPreStart: boolean;
  isFinished: boolean;
} {
  const days = parseDietDays(appt?.dietPlan);
  const startDate = getDietStartDate(appt);
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const diffDays = Math.round((todayMidnight.getTime() - startDate.getTime()) / 86400000);
  const todayDayNum = diffDays + 1;

  const isPreStart = todayDayNum < 1;
  const isFinished = days.length > 0 && todayDayNum > days.length;

  const todayMeal =
    !isPreStart && !isFinished
      ? days.find((d) => d.day === todayDayNum) || null
      : null;

  const nextNum = isPreStart ? 1 : todayDayNum + 1;
  const tomorrowMeal =
    days.length > 0 && nextNum >= 1 && nextNum <= days.length
      ? days.find((d) => d.day === nextNum) || null
      : null;

  return {
    days,
    startDate,
    todayDayNum,
    todayMeal,
    tomorrowDayNum: tomorrowMeal ? nextNum : null,
    tomorrowMeal,
    isPreStart,
    isFinished,
  };
}
