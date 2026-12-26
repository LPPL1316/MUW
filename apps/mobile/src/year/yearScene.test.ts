import type { LatLon, PersonalBest } from "@shaperoute/shared-types";

import { VIDEO_FPS, type VideoOp } from "../share/videoScene";
import type { YearActivity } from "./yearActivity";
import { bestsOf, grouped, unitLine, YEAR_SECONDS, yearScene } from "./yearScene";
import { yearTotals } from "./yearTotals";

const at = (month: number, day: number) => new Date(2026, month - 1, day, 8).getTime();
const LINE: LatLon[] = [
  [46, 11],
  [46.02, 11.01],
  [46.01, 11.03],
];

function activity(
  startMs: number,
  km: number,
  more: Partial<YearActivity> = {},
): YearActivity {
  return {
    startMs,
    durationS: km * 360,
    distanceM: km * 1000,
    sport: "running",
    source: "muw",
    line: LINE,
    ...more,
  };
}

const YEAR = [
  activity(at(1, 5), 10),
  activity(at(2, 5), 1200, { sport: "cycling" }),
  activity(at(2, 6), 0, { sport: "gym", line: null, durationS: 3600 }),
];
const RECORD: PersonalBest = {
  sport: "running",
  distance: "5k",
  distance_m: 5000,
  seconds: 1200,
  started_at: new Date(at(1, 5)).toISOString(),
  drawing: null,
  key: null,
};

const scene = yearScene(YEAR, 2026, "luca", [RECORD]);
const frame = (seconds: number) => scene.frames[Math.round(seconds * VIDEO_FPS)];
const words = (ops: readonly VideoOp[]) =>
  ops.flatMap((op) => (op.k === "text" ? [op.text] : []));
const kinds = (ops: readonly VideoOp[]) => new Set(ops.map((op) => op.k));

test("36 seconds, three times a track of music", () => {
  expect(YEAR_SECONDS).toBe(36);
  expect(scene.frames).toHaveLength(36 * 30);
});

test("the first picture, Instagram's cover, has the brand, who and the months", () => {
  expect(words(frame(0))).toEqual(
    expect.arrayContaining(["MuW", "@luca", "JAN", "DEC", "0"]),
  );
});

test("the brand is in every picture", () => {
  for (const ops of scene.frames) {
    expect(words(ops)).toContain("MuW");
  }
});

test("the kilometres count up month by month to the whole year", () => {
  expect(words(frame(1.21))).toContain("10");
  expect(words(frame(9))).toEqual(expect.arrayContaining(["1,210", "3 ACTIVITIES"]));
});

test("a month is yellow while it is drawn, then as the others", () => {
  const colours = (seconds: number) =>
    frame(seconds).flatMap((op) => (op.k === "tracks" ? [[op.set, op.color]] : []));
  expect(colours(0.9)).toEqual([[0, "accent"]]);
  expect(colours(9)).toEqual([
    [0, "ink"],
    [1, "ink"],
  ]);
});

test("the lines fly onto the globe, and the longest is drawn on it", () => {
  const globe = (seconds: number) => frame(seconds).find((op) => op.k === "globe");
  expect(globe(10)).toBeUndefined();
  expect(globe(12.7)).toMatchObject({ gather: 1, share: 0 });
  expect(globe(17)).toMatchObject({ gather: 1, share: 1 });
  expect(words(frame(15))).toContain("5 FEB · 1,200 KM");
  // The hero is a line of its own, after those of the months.
  expect(scene.year?.hero?.line).toBe(2);
  expect(scene.year?.lines).toHaveLength(3);
});

test("then the sports, the months, the days, the bests and the totals", () => {
  expect(words(frame(20))).toEqual(
    expect.arrayContaining(["BIKE", "1,200", "RUN", "10", "+1"]),
  );
  expect(words(frame(23))).toEqual(
    expect.arrayContaining(["1,200", "BEST MONTH · FEB", "MONTH BY MONTH"]),
  );
  expect(kinds(frame(26))).toContain("rays");
  expect(words(frame(27))).toEqual(expect.arrayContaining(["3", "2 DAYS IN A ROW"]));
  expect(words(frame(30))).toEqual(
    expect.arrayContaining(["5K", "20:00", "Longest · Bike", "BEST OF 2026"]),
  );
  expect(words(frame(35.9))).toEqual(
    expect.arrayContaining(["2026", "1,210", "ACTIVE DAYS", "1,200 km"]),
  );
});

test("no name of a place, no position: the lines are circles about nothing", () => {
  for (const line of scene.year?.lines ?? []) {
    for (const value of line) {
      expect(Math.abs(value)).toBeLessThanOrEqual(1000);
      expect(Number.isInteger(value)).toBe(true);
    }
  }
  expect(scene.map).toBeNull();
});

test("a line keeps its proportions and touches the circle", () => {
  // A square kilometre by the metres: a degree of longitude is shorter.
  const k = Math.cos((46.005 * Math.PI) / 180);
  const square = unitLine(
    [
      [46, 11],
      [46.01, 11],
      [46.01, 11 + 0.01 / k],
      [46, 11 + 0.01 / k],
    ],
    64,
  )!;
  expect(square).toEqual([-707, 707, -707, -707, 707, -707, 707, 707]);
  expect(unitLine([LINE[0], LINE[0]], 64)).toBeNull();
});

test("thousands of activities stay a scene the page can draw", () => {
  const many = Array.from({ length: 2000 }, (_, i) =>
    activity(at(1, 1) + i * 4 * 3_600_000, 5, {
      line: Array.from({ length: 64 }, (_, j): LatLon => [46 + j / 1000, 11 + (j % 7)]),
    }),
  );
  const { year } = yearScene(many, 2026, null);
  const points = (year?.lines ?? []).reduce((sum, line) => sum + line.length / 2, 0);
  expect(points).toBeLessThanOrEqual(24_100);
  expect(year?.lines.length).toBeLessThanOrEqual(1201);
});

test("a year of the gym alone, and an empty one, make a video too", () => {
  const gym = activity(at(2, 6), 0, { sport: "gym", line: null, durationS: 3600 });
  expect(yearScene([gym], 2026, null).year?.hero).toBeNull();
  expect(yearScene([], 2026, null).frames).toHaveLength(1080);
});

test("only the records set in the year are among its bests", () => {
  const totals = yearTotals(YEAR, 2026);
  const old = {
    ...RECORD,
    distance: "10k" as const,
    started_at: "2024-06-01T08:00:00Z",
  };
  const names = bestsOf(YEAR, totals, [RECORD, old]).map((best) => best.name);
  expect(names).toEqual([
    "5K",
    "Longest · Bike",
    "Longest · Run",
    "Most time out",
    "Best 7 days",
    "Days in a row",
  ]);
});

test("thousands as each language writes them", () => {
  expect(grouped(4900, "en")).toBe("4,900");
  expect(grouped(1234567, "it")).toBe("1.234.567");
  expect(grouped(4900, "fr")).toBe("4\u202f900");
  expect(grouped(900, "de")).toBe("900");
});
