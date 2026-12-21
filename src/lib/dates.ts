import { days, months, site, type Lang } from "../content/site.ts";

/**
 * Dates on this site are plain "YYYY-MM-DD" keys in Asia/Jakarta time. Jakarta has no
 * daylight saving time, so WIB is always UTC+7 and the maths can stay in UTC.
 */
const WIB_OFFSET_MS = 7 * 3_600_000;
const DAY_MS = 86_400_000;

export type DateKey = string;

export function isKey(value: unknown): value is DateKey {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

function toUtc(key: DateKey): number {
  const [y, m, d] = key.split("-").map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d);
}

function fromUtc(ms: number): DateKey {
  const date = new Date(ms);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

export function makeKey(year: number, month: number, day: number): DateKey {
  return fromUtc(Date.UTC(year, month - 1, day));
}

/** Today's date in Jakarta. */
export function todayKey(now: Date = new Date()): DateKey {
  return fromUtc(now.getTime() + WIB_OFFSET_MS);
}

/** Minutes since midnight in Jakarta. */
export function wibMinutes(now: Date = new Date()): number {
  const shifted = new Date(now.getTime() + WIB_OFFSET_MS);
  return shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
}

export function addDays(key: DateKey, amount: number): DateKey {
  return fromUtc(toUtc(key) + amount * DAY_MS);
}

/** Whole days from a to b; negative when b is earlier. */
export function diffDays(a: DateKey, b: DateKey): number {
  return Math.round((toUtc(b) - toUtc(a)) / DAY_MS);
}

/** 0 = Sunday. */
export function weekdayOf(key: DateKey): number {
  return new Date(toUtc(key)).getUTCDay();
}

export function partsOf(key: DateKey): { year: number; month: number; day: number } {
  const [year, month, day] = key.split("-").map(Number) as [number, number, number];
  return { year, month, day };
}

/** "Sabtu, 9 Januari 2027" or, short, "Sab, 9 Jan". */
export function formatDate(key: DateKey, lang: Lang, options: { weekday?: boolean; short?: boolean; year?: boolean } = {}): string {
  const { weekday = true, short = false, year = !short } = options;
  const { year: y, month, day } = partsOf(key);
  const dayName = days[lang][weekdayOf(key)]!;
  const monthName = months[lang][month - 1]!;
  const cut = (word: string) => (short ? word.slice(0, 3) : word);
  const date = lang === "id" ? `${day} ${cut(monthName)}` : `${cut(monthName)} ${day}`;
  const withYear = year ? (lang === "id" ? `${date} ${y}` : `${date}, ${y}`) : date;
  return weekday ? `${cut(dayName)}, ${withYear}` : withYear;
}

/**
 * The first date the kitchen can deliver for a given lead time. Orders that come in
 * after the daily cutoff are handled the next working morning, so they need one more day.
 */
export function earliestDate(leadDays: number, now: Date = new Date()): DateKey {
  const late = wibMinutes(now) >= site.cutoff ? 1 : 0;
  return addDays(todayKey(now), Math.max(0, leadDays) + late);
}

/** The last date the calendar accepts. */
export function latestDate(now: Date = new Date()): DateKey {
  return addDays(todayKey(now), site.bookingWindow);
}

export type Availability = "open" | "limited" | "full";

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  // Neighbouring dates differ by one character, so mix the bits before using them.
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * How booked the kitchen is on a date. This demo has no booking system behind it, so the
 * answer is simulated: it is stable for each date and weekends fill up more often.
 * A real site reads this from the caterer's calendar.
 */
export function availability(key: DateKey): Availability {
  const weekend = [0, 6].includes(weekdayOf(key));
  const roll = hash(`dulang:${key}`);
  if (roll < (weekend ? 0.28 : 0.06)) return "full";
  if (roll < (weekend ? 0.62 : 0.26)) return "limited";
  return "open";
}

export type DateProblem = "invalid" | "past" | "lead" | "far" | "full";
export type DateStatus = { ok: boolean; problem?: DateProblem; availability?: Availability; earliest: DateKey };

/** Can an order with this lead time be delivered on this date? */
export function dateStatus(key: unknown, leadDays: number, now: Date = new Date()): DateStatus {
  const earliest = earliestDate(leadDays, now);
  if (!isKey(key)) return { ok: false, problem: "invalid", earliest };
  if (diffDays(todayKey(now), key) < 0) return { ok: false, problem: "past", earliest };
  if (diffDays(earliest, key) < 0) return { ok: false, problem: "lead", earliest };
  if (diffDays(key, latestDate(now)) < 0) return { ok: false, problem: "far", earliest };
  const state = availability(key);
  if (state === "full") return { ok: false, problem: "full", availability: state, earliest };
  return { ok: true, availability: state, earliest };
}

/** The first date from `from` onwards that still has room. */
export function nextOpenDate(from: DateKey, limit = 60): DateKey {
  let key = from;
  for (let i = 0; i < limit && availability(key) === "full"; i++) key = addDays(key, 1);
  return key;
}

/** Weeks of a month for a calendar, Monday first. Cells outside the month are null. */
export function monthGrid(year: number, month: number): (DateKey | null)[][] {
  const first = makeKey(year, month, 1);
  const lead = (weekdayOf(first) + 6) % 7;
  const length = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells: (DateKey | null)[] = Array.from({ length: lead }, () => null);
  for (let day = 1; day <= length; day++) cells.push(makeKey(year, month, day));
  while (cells.length % 7) cells.push(null);
  const weeks: (DateKey | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

export type AdminStatus = { open: true; closesAt: number } | { open: false; opensAt: number; opensDay: number; today: boolean };

/** Is the admin team answering right now, and if not, when next? */
export function adminStatus(now: Date = new Date()): AdminStatus {
  const day = weekdayOf(todayKey(now));
  const minutes = wibMinutes(now);
  const today = site.hours[day];
  if (today && minutes >= today.open && minutes < today.close) return { open: true, closesAt: today.close };
  if (today && minutes < today.open) return { open: false, opensAt: today.open, opensDay: day, today: true };
  for (let step = 1; step <= 7; step++) {
    const next = (day + step) % 7;
    const hours = site.hours[next];
    if (hours) return { open: false, opensAt: hours.open, opensDay: next, today: false };
  }
  return { open: false, opensAt: 8 * 60, opensDay: 1, today: false };
}
