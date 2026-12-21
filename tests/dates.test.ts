import assert from "node:assert/strict";
import { test } from "node:test";
import { addDays, adminStatus, availability, dateStatus, diffDays, earliestDate, formatDate, isKey, monthGrid, nextOpenDate, todayKey, weekdayOf, wibMinutes } from "../src/lib/dates.ts";

// Monday 21 December 2026, 10:00 WIB.
const morning = new Date("2026-12-21T03:00:00Z");
// The same day, 16:00 WIB: after the 15:00 cutoff.
const late = new Date("2026-12-21T09:00:00Z");

test("dates are read in Jakarta time", () => {
  assert.equal(todayKey(morning), "2026-12-21");
  assert.equal(wibMinutes(morning), 600);
  // 23:30 UTC is already the next morning in Jakarta.
  assert.equal(todayKey(new Date("2026-12-21T23:30:00Z")), "2026-12-22");
});

test("date keys are validated and do the maths across months and years", () => {
  assert.equal(isKey("2026-12-31"), true);
  assert.equal(isKey("2026-02-30"), false);
  assert.equal(isKey("28-12-2026"), false);
  assert.equal(addDays("2026-12-30", 3), "2027-01-02");
  assert.equal(diffDays("2026-12-21", "2027-01-01"), 11);
  assert.equal(weekdayOf("2026-12-21"), 1);
});

test("dates are written out in both languages", () => {
  assert.equal(formatDate("2027-01-09", "id"), "Sabtu, 9 Januari 2027");
  assert.equal(formatDate("2027-01-09", "en"), "Saturday, January 9, 2027");
  assert.equal(formatDate("2027-01-09", "id", { short: true }), "Sab, 9 Jan");
  assert.equal(formatDate("2027-01-09", "id", { weekday: false }), "9 Januari 2027");
});

test("the earliest date respects the lead time and the daily cutoff", () => {
  assert.equal(earliestDate(2, morning), "2026-12-23");
  assert.equal(earliestDate(2, late), "2026-12-24");
  assert.equal(earliestDate(21, morning), "2027-01-11");
});

test("availability is stable per date and weekends fill up more", () => {
  assert.equal(availability("2027-01-09"), availability("2027-01-09"));
  let weekendFull = 0;
  let weekdayFull = 0;
  let weekends = 0;
  let weekdays = 0;
  for (let i = 0; i < 730; i++) {
    const key = addDays("2026-01-01", i);
    const weekend = [0, 6].includes(weekdayOf(key));
    if (weekend) weekends++;
    else weekdays++;
    if (availability(key) === "full") weekend ? weekendFull++ : weekdayFull++;
  }
  assert.ok(weekendFull / weekends > weekdayFull / weekdays);
  assert.ok(weekdayFull / weekdays < 0.15);
});

test("a date is refused when it is past, too soon, too far or full", () => {
  assert.equal(dateStatus("2026-12-20", 2, morning).problem, "past");
  assert.equal(dateStatus("2026-12-22", 2, morning).problem, "lead");
  assert.equal(dateStatus("2028-01-01", 2, morning).problem, "far");
  assert.equal(dateStatus("nope", 2, morning).problem, "invalid");
  let full = "2027-01-01";
  while (availability(full) !== "full") full = addDays(full, 1);
  assert.equal(dateStatus(full, 2, morning).problem, "full");
  const free = nextOpenDate(full);
  assert.notEqual(availability(free), "full");
  assert.equal(dateStatus(free, 2, morning).ok, true);
});

test("the calendar grid starts on Monday and covers the whole month", () => {
  const grid = monthGrid(2026, 12);
  assert.equal(grid[0]![0], null);
  assert.equal(grid[0]![1], "2026-12-01");
  assert.equal(grid.flat().filter(Boolean).length, 31);
  assert.ok(grid.every((week) => week.length === 7));
  assert.equal(monthGrid(2027, 2).flat().filter(Boolean).length, 28);
});

test("admin hours: online on weekdays, closed on Sunday", () => {
  assert.deepEqual(adminStatus(morning), { open: true, closesAt: 17 * 60 });
  // Sunday 27 December 2026, noon WIB.
  assert.deepEqual(adminStatus(new Date("2026-12-27T05:00:00Z")), { open: false, opensAt: 8 * 60, opensDay: 1, today: false });
  // Saturday 16:00 WIB: closed since 15:00, back on Monday.
  assert.deepEqual(adminStatus(new Date("2026-12-26T09:00:00Z")), { open: false, opensAt: 8 * 60, opensDay: 1, today: false });
  // Monday 06:00 WIB: opens later today.
  assert.deepEqual(adminStatus(new Date("2026-12-20T23:00:00Z")), { open: false, opensAt: 8 * 60, opensDay: 1, today: true });
});
