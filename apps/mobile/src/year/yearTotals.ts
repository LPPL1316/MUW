import { type YearActivity, type YearSport } from "./yearActivity";

/**
 * What the video of the year says (TASK-402, ADR-0336), counted on the phone
 * from the year's activities, days and months on the phone's clock.
 */

export type SportTotals = {
  sport: YearSport;
  count: number;
  distanceM: number;
  durationS: number;
  /** The longest one. */
  longest: YearActivity;
};

export type MonthTotals = { count: number; distanceM: number; durationS: number };

export type YearTotals = {
  year: number;
  count: number;
  distanceM: number;
  durationS: number;
  /** January to December. */
  months: MonthTotals[];
  /** The metres of each day of the year, 365 or 366. */
  days: number[];
  /** Days with an activity, a workout without distance too. */
  activeDays: number;
  /** The most active days in a row. */
  streak: number;
  /** The seven days in a row with the most metres. */
  bestWeekM: number;
  /** The month with the most metres, 0 to 11; null without any. */
  bestMonth: number | null;
  /** The sports with a distance, the longest total first. */
  sports: SportTotals[];
  /** Workouts without a distance: the gym. */
  workouts: { count: number; durationS: number };
  /** The activity with a line that went the farthest; null without one. */
  longest: YearActivity | null;
};

const WEEK = 7;

/** The day of its year, from 0; read from the calendar, so the hour that
 * changes in spring moves nothing. */
export function dayOfYear(ms: number): number {
  const when = new Date(ms);
  const day = Date.UTC(when.getFullYear(), when.getMonth(), when.getDate());
  return Math.round((day - Date.UTC(when.getFullYear(), 0, 1)) / 86_400_000);
}

export function daysIn(year: number): number {
  return Math.round((Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / 86_400_000);
}

/** The totals of `activities`, all of `year` (`activitiesOfYear`). */
export function yearTotals(
  activities: readonly YearActivity[],
  year: number,
): YearTotals {
  const months: MonthTotals[] = Array.from({ length: 12 }, () => ({
    count: 0,
    distanceM: 0,
    durationS: 0,
  }));
  const days = Array.from({ length: daysIn(year) }, () => 0);
  const active = days.map(() => false);
  const sports = new Map<YearSport, SportTotals>();
  const workouts = { count: 0, durationS: 0 };
  let distanceM = 0;
  let durationS = 0;
  let longest: YearActivity | null = null;
  for (const activity of activities) {
    const month = months[new Date(activity.startMs).getMonth()];
    month.count += 1;
    month.distanceM += activity.distanceM;
    month.durationS += activity.durationS;
    const day = dayOfYear(activity.startMs);
    days[day] += activity.distanceM;
    active[day] = true;
    distanceM += activity.distanceM;
    durationS += activity.durationS;
    if (activity.distanceM <= 0) {
      workouts.count += 1;
      workouts.durationS += activity.durationS;
      continue;
    }
    const sport = sports.get(activity.sport);
    if (sport === undefined) {
      sports.set(activity.sport, {
        sport: activity.sport,
        count: 1,
        distanceM: activity.distanceM,
        durationS: activity.durationS,
        longest: activity,
      });
    } else {
      sport.count += 1;
      sport.distanceM += activity.distanceM;
      sport.durationS += activity.durationS;
      if (activity.distanceM > sport.longest.distanceM) {
        sport.longest = activity;
      }
    }
    if (
      activity.line !== null &&
      (longest === null || activity.distanceM > longest.distanceM)
    ) {
      longest = activity;
    }
  }

  let streak = 0;
  let row = 0;
  let week = 0;
  let bestWeekM = 0;
  days.forEach((metres, day) => {
    row = active[day] ? row + 1 : 0;
    streak = Math.max(streak, row);
    week += metres - (day >= WEEK ? days[day - WEEK] : 0);
    bestWeekM = Math.max(bestWeekM, week);
  });
  const most = Math.max(...months.map((month) => month.distanceM));
  return {
    year,
    count: activities.length,
    distanceM,
    durationS,
    months,
    days,
    activeDays: active.filter(Boolean).length,
    streak,
    bestWeekM,
    bestMonth: most > 0 ? months.findIndex((m) => m.distanceM === most) : null,
    sports: [...sports.values()].sort((a, b) => b.distanceM - a.distanceM),
    workouts,
    longest,
  };
}
