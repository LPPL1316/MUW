import type { YearActivity } from "./yearActivity";
import { dayOfYear, daysIn, yearTotals } from "./yearTotals";

const at = (month: number, day: number) => new Date(2026, month - 1, day, 8).getTime();

function activity(
  startMs: number,
  km: number,
  more: Partial<YearActivity> = {},
): YearActivity {
  return {
    startMs,
    durationS: 3600,
    distanceM: km * 1000,
    sport: "running",
    source: "muw",
    line: [
      [46, 11],
      [46.1, 11],
    ],
    ...more,
  };
}

test("the days of a year, through the hour that changes", () => {
  expect(daysIn(2026)).toBe(365);
  expect(daysIn(2028)).toBe(366);
  expect(dayOfYear(new Date(2026, 0, 1, 0).getTime())).toBe(0);
  expect(dayOfYear(new Date(2026, 6, 1, 0).getTime())).toBe(181);
  expect(dayOfYear(new Date(2026, 11, 31, 23, 59).getTime())).toBe(364);
});

test("an empty year has nothing, and nothing breaks", () => {
  const totals = yearTotals([], 2026);
  expect(totals).toMatchObject({
    count: 0,
    distanceM: 0,
    activeDays: 0,
    streak: 0,
    bestWeekM: 0,
    bestMonth: null,
    sports: [],
    longest: null,
  });
});

test("months, sports, streak, best seven days, the longest", () => {
  const ride = activity(at(3, 4), 60, { sport: "cycling" });
  const indoor = activity(at(3, 20), 90, { sport: "cycling", line: null });
  const totals = yearTotals(
    [
      activity(at(1, 10), 5),
      activity(at(3, 1), 10),
      activity(at(3, 2), 12),
      activity(at(3, 3), 0, { sport: "gym", line: null }),
      ride,
      activity(at(3, 7), 8),
      activity(at(3, 8), 100, { sport: "other", line: null }),
      indoor,
    ],
    2026,
  );
  expect(totals.count).toBe(8);
  expect(totals.durationS).toBe(8 * 3600);
  expect(totals.bestMonth).toBe(2);
  expect(totals.months[0]).toEqual({ count: 1, distanceM: 5000, durationS: 3600 });
  expect(totals.activeDays).toBe(8);
  // 1 to 4 March: the day at the gym counts.
  expect(totals.streak).toBe(4);
  // 2 to 8 March: 12 + 60 + 8 + 100.
  expect(totals.bestWeekM).toBe(180_000);
  expect(totals.sports.map((s) => [s.sport, s.count, s.distanceM])).toEqual([
    ["cycling", 2, 150_000],
    ["other", 1, 100_000],
    ["running", 4, 35_000],
  ]);
  expect(totals.workouts).toEqual({ count: 1, durationS: 3600 });
  // The farthest with a line to draw.
  expect(totals.longest).toBe(ride);
});
