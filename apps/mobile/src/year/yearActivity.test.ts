import type { LatLon } from "@shaperoute/shared-types";

import type { Activity } from "../api/activities";
import {
  activitiesOfYear,
  lightLine,
  LINE_POINTS,
  metresOf,
  ofMuw,
  type YearActivity,
} from "./yearActivity";

const at = (month: number, day: number, hour = 8, year = 2026) =>
  new Date(year, month - 1, day, hour).getTime();

function activity(startMs: number, more: Partial<YearActivity> = {}): YearActivity {
  return {
    startMs,
    durationS: 3600,
    distanceM: 10_000,
    sport: "running",
    source: "muw",
    line: null,
    ...more,
  };
}

test("a light line keeps its ends and at most LINE_POINTS points", () => {
  const long = Array.from({ length: 5000 }, (_, i): LatLon => [46 + i * 1e-5, 11]);
  const light = lightLine(long)!;
  expect(light).toHaveLength(LINE_POINTS);
  expect(light[0]).toEqual(long[0]);
  expect(light[LINE_POINTS - 1]).toEqual(long[4999]);
  expect(lightLine([[46, 11]])).toBeNull();
  expect(
    metresOf([
      [46, 11],
      [47, 11],
    ]),
  ).toBeCloseTo(111_195, -2);
});

test("a run of «My activities», and one of a sport this app does not know", () => {
  const run = {
    started_at: "2026-05-01T07:00:00Z",
    distance_m: 5000,
    duration_s: 1500,
    track_preview: [
      [46, 11],
      [46.01, 11],
    ],
  } as Activity;
  expect(ofMuw(run)).toMatchObject({
    sport: "running",
    source: "muw",
    distanceM: 5000,
  });
  expect(ofMuw({ ...run, activity: "curling" as never })?.sport).toBe("other");
  expect(ofMuw({ ...run, started_at: "?" })).toBeNull();
});

test("only the year asked for, on the phone's clock, the first first", () => {
  const all = [
    activity(at(12, 31, 23)),
    activity(at(1, 1, 0)),
    activity(at(12, 31, 23, 2025)),
    activity(at(1, 1, 0, 2027)),
  ];
  expect(activitiesOfYear(all, 2026).map((a) => a.startMs)).toEqual([
    at(1, 1, 0),
    at(12, 31, 23),
  ]);
});

test("one activity from three places counts once, from the surest", () => {
  const start = at(6, 2);
  const all = [
    activity(start + 40_000, { source: "health", distanceM: 10_120 }),
    activity(start - 5_000, { source: "file", distanceM: 9_990 }),
    activity(start, { source: "muw" }),
    // The same morning, after it: another one.
    activity(start + 3_600_000, { source: "health", distanceM: 3_000 }),
  ];
  const kept = activitiesOfYear(all, 2026);
  expect(kept.map((a) => [a.source, a.distanceM])).toEqual([
    ["muw", 10_000],
    ["health", 3_000],
  ]);
});
