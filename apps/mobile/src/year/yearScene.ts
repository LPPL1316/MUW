import type { PersonalBest } from "@shaperoute/shared-types";

import { MONTHS } from "../activities/activityText";
import { decimal, t, tPlural } from "../i18n";
import { appLanguage } from "../i18n/language";
import { HEART_BOX, HEART_POINTS, heartHeight } from "../intro/heartLine";
import { clockLabel } from "../navigation/freeRun";
import { bestTime, distanceName } from "../profile/PersonalBests";
import {
  type ColorRole,
  HEART_PATH,
  lengthOf,
  VIDEO_FPS,
  VIDEO_HEIGHT,
  VIDEO_WIDTH,
  type VideoOp,
  type VideoScene,
  type YearDrawings,
} from "../share/videoScene";
import { NIGHT } from "../share/videoStyle";
import { findProfile } from "../sports";
import { inUnits } from "../units/format";
import { appUnits } from "../units/units";
import { type YearActivity, type YearSport, yearOf } from "./yearActivity";
import { type YearTotals, yearTotals } from "./yearTotals";

/**
 * The video of a year (TASK-402, ADR-0336), as what to draw in each of its
 * pictures, for the hidden WebView of the video of a run (share/videoPage).
 * Month after month every activity draws its line, all of a month in one
 * circle, while the kilometres count up; the lines fly onto a globe that
 * turns, and the longest activity draws itself over it in the yellow of a
 * route; then the sports, the months, the days, the bests and the totals.
 *
 * Lines only, with no map under them and no name of a place: nobody sees
 * where the person lives or runs.
 */

/** Three times one of the music tracks, which are 12 s long: each part of
 * the video starts with the music or on one of its accents. */
export const YEAR_SECONDS = 36;

/** When each part starts, in seconds. */
const MONTHS_FROM = 0.5;
const MONTHS_TO = 9;
const GATHER_FROM = 10.2;
const GATHER_TO = 12.6;
const HERO_FROM = 13;
const HERO_TO = 16.4;
const SPORTS_AT = 17.6;
const BARS_AT = 21;
const DAYS_AT = 24;
const BESTS_AT = 28;
const TOTALS_AT = 31.6;
/** How long a part takes to come and to go. */
const FADE = 0.25;

// Instagram lays its own words over the top and the bottom of a Reel, and
// its buttons over the lower right: what matters stays between these.
const LEFT = 76;
const RIGHT = VIDEO_WIDTH - LEFT;
const INNER = RIGHT - LEFT;
const HEADER_TOP = 212;
const BADGE = 88;
const BODY_TOP = 356;
const NUMBER_TOP = 1244;
const FACTS_TOP = 1486;

// The twelve months, three a row.
const COLUMN = INNER / 3;
const ROW = 222;
const MONTH_R = 88;
const GLOBE = { x: VIDEO_WIDTH / 2, y: 790, r: 408 };
/** How far the globe turns, in radians: a second of the video, 0.22. */
const SPIN = 0.22;

/** The globe draws every line in every picture: the whole year has at most
 * this many points, a line at least MIN_POINTS. */
const MAX_POINTS = 24_000;
const MIN_POINTS = 10;
/** The most lines drawn, the farthest kept: past them a circle is full. */
const MAX_LINES = 1200;

const BIG = { size: 196, weight: 800, tracking: -6 };
const ROW_NUMBER = { size: 96, weight: 800, tracking: -3 };
const LABEL = { size: 26, weight: 600, tracking: 2.5 };
const VALUE = { size: 60, weight: 800, tracking: -1.5 };
type Style = { size: number; weight: number; tracking: number };

const COMMA: ReadonlySet<string> = new Set(["en"]);

/** «4,900», «4.900»: whole, in the app's language. */
export function grouped(value: number, language: string = appLanguage()): string {
  const mark = COMMA.has(language) ? "," : language === "fr" ? "\u202f" : ".";
  return String(Math.round(value)).replace(/\B(?=(\d{3})+$)/g, mark);
}

/** Kilometres or miles: whole, with a decimal when the `whole` they count up
 * to is under ten. */
export function far(metres: number, whole: number = metres): string {
  const value = inUnits(metres, appUnits());
  return inUnits(whole, appUnits()) < 10 ? decimal(value) : grouped(value);
}

function upper(words: string): string {
  return words.toLocaleUpperCase(appLanguage());
}

function monthName(month: number): string {
  return upper(t(MONTHS[month]));
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** Where `at` is from `from` to `to`, from 0 to 1. */
function ramp(at: number, from: number, to: number): number {
  return Math.min(1, Math.max(0, (at - from) / (to - from)));
}

function easeInOut(u: number): number {
  return (1 - Math.cos(Math.PI * u)) / 2;
}

/** Fast, then slow: a number that counts up, a bar that rises. */
function easeOut(u: number): number {
  return 1 - (1 - u) ** 3;
}

/** How much of a part that lasts from `from` to `to` shows at `at`. */
function partAt(at: number, from: number, to: number): number {
  return Math.min(ramp(at, from, from + FADE), 1 - ramp(at, to - FADE, to));
}

/**
 * A line fitted in a circle of radius 1000, north up and its proportions
 * kept, with at most `most` points; null for one that goes nowhere.
 */
export function unitLine(
  line: NonNullable<YearActivity["line"]>,
  most: number,
): number[] | null {
  const lat = line.map((point) => point[0]);
  const lon = line.map((point) => point[1]);
  const [south, north] = [Math.min(...lat), Math.max(...lat)];
  const [west, east] = [Math.min(...lon), Math.max(...lon)];
  const k = Math.cos((((south + north) / 2) * Math.PI) / 180);
  const plane = line.map(([y, x]) => [
    (x - (west + east) / 2) * k,
    (south + north) / 2 - y,
  ]);
  const radius = Math.max(...plane.map(([x, y]) => Math.hypot(x, y)));
  if (!(radius > 1e-6)) {
    return null;
  }
  const step = Math.max(1, (plane.length - 1) / (most - 1));
  const count = Math.min(most, plane.length);
  return Array.from({ length: count }, (_, i) => plane[Math.round(i * step)]).flatMap(
    ([x, y]) => [Math.round((x / radius) * 1000), Math.round((y / radius) * 1000)],
  );
}

/** The circle of a month. */
function cellOf(month: number): { x: number; y: number; r: number } {
  return {
    x: LEFT + ((month % 3) + 0.5) * COLUMN,
    y: BODY_TOP + 34 + Math.floor(month / 3) * ROW + MONTH_R,
    r: MONTH_R,
  };
}

/** The sports the video names, the others counted together. */
const SPORTS_SHOWN = 3;

type Drawn = { year: YearDrawings; sportSets: number[]; count: number };

/** The lines of the year: a set for each month, then one for each sport
 * shown, then the longest activity on its own. */
function drawingsOf(activities: readonly YearActivity[], totals: YearTotals): Drawn {
  const chosen = activities
    .filter((activity) => activity.line !== null)
    .sort((a, b) => b.distanceM - a.distanceM)
    .slice(0, MAX_LINES)
    .sort((a, b) => a.startMs - b.startMs);
  const most = Math.max(
    MIN_POINTS,
    Math.min(64, Math.floor(MAX_POINTS / Math.max(1, chosen.length))),
  );
  const lines: number[][] = [];
  const drawn: { activity: YearActivity; at: number }[] = [];
  for (const activity of chosen) {
    const line = activity.line === null ? null : unitLine(activity.line, most);
    if (line !== null) {
      drawn.push({ activity, at: lines.length });
      lines.push(line);
    }
  }
  const setOf = (which: (activity: YearActivity) => boolean) =>
    drawn.filter(({ activity }) => which(activity)).map(({ at }) => at);
  const sets: YearDrawings["sets"] = totals.months.map((_, month) => ({
    lines: setOf((activity) => new Date(activity.startMs).getMonth() === month),
    cell: cellOf(month),
  }));
  const sportSets = totals.sports.slice(0, SPORTS_SHOWN).map(({ sport }) => {
    sets.push({ lines: setOf((activity) => activity.sport === sport), cell: null });
    return sets.length - 1;
  });
  // The longest in all its points: it is drawn large.
  const longest = totals.longest?.line ? unitLine(totals.longest.line, 64) : null;
  if (longest !== null) {
    lines.push(longest);
  }
  const top = Math.max(1, ...totals.days);
  return {
    year: {
      lines,
      sets,
      hero:
        longest === null
          ? null
          : {
              line: lines.length - 1,
              spin: round3(SPIN * ((HERO_FROM + HERO_TO) / 2 - GATHER_FROM)),
              width: 11,
            },
      days: totals.days.map((metres) => round3(metres / top)),
    },
    sportSets,
    count: drawn.length,
  };
}

/**
 * How thin and how clear each of `count` lines is in a circle of radius `r`:
 * a few are drawn bold, hundreds as a pencil would, so the circle stays a
 * drawing and never fills up. `room` is for lines spread over more than the
 * circle: the globe has two sides.
 */
function pencil(count: number, r: number, room = 1) {
  const ink = Math.min(4, Math.max(0.3, (0.27 * r * room) / Math.max(1, count)));
  const opacity = Math.min(0.95, 0.3 + ink * 0.25);
  return { width: round(ink / opacity), opacity: round3(opacity) };
}

function say(
  words: string,
  x: number,
  y: number,
  style: Style,
  color: ColorRole,
  alpha: number,
  more: {
    align?: "left" | "center" | "right";
    unit?: string;
    unitSize?: number;
    maxWidth?: number;
  } = {},
): VideoOp {
  return {
    k: "text",
    text: words,
    x: round(x),
    y: round(y),
    size: style.size,
    weight: style.weight,
    tracking: style.tracking,
    color,
    align: more.align ?? "left",
    maxWidth: more.maxWidth ?? VIDEO_WIDTH,
    lines: 1,
    alpha: round3(alpha),
    ...(more.unit === undefined
      ? {}
      : {
          unit: {
            text: more.unit,
            size: more.unitSize ?? Math.round(style.size * 0.36),
          },
        }),
  };
}

/** The facts under the big number: at most three, spread over the row. */
function facts(words: readonly string[], y: number, alpha: number): VideoOp[] {
  return words.map((fact, i) =>
    say(
      upper(fact),
      i === 0 ? LEFT : i === words.length - 1 ? RIGHT : (LEFT + RIGHT) / 2,
      y,
      LABEL,
      "muted",
      alpha,
      { align: i === 0 ? "left" : i === words.length - 1 ? "right" : "center" },
    ),
  );
}

/** «128 activities», in the app's language. */
export function activitiesText(count: number): string {
  const shown = Math.round(count);
  return tPlural(shown, "{n} activity", "{n} activities", { n: grouped(shown) });
}

export function hoursText(seconds: number): string {
  const hours = Math.round(seconds / 3600);
  return tPlural(hours, "{n} hour", "{n} hours", { n: grouped(hours) });
}

function sportName(sport: YearSport): string {
  const profile = findProfile(sport);
  return profile === undefined ? t("Other sports") : t(profile.name);
}

type Best = { name: string; when: string; value: string };

function dayText(ms: number): string {
  const when = new Date(ms);
  return `${when.getDate()} ${monthName(when.getMonth())}`;
}

/** The most rows of «Best of the year» that fit. */
const MAX_BESTS = 9;

/** The bests of the year: the personal bests of the profile set in it, then
 * the longest of each sport, the longest time, the best week, the streak. */
export function bestsOf(
  activities: readonly YearActivity[],
  totals: YearTotals,
  personal: readonly PersonalBest[],
): Best[] {
  const units = appUnits();
  const own: Best[] = [];
  for (const { sport, longest } of totals.sports.slice(0, SPORTS_SHOWN)) {
    own.push({
      name: t("Longest · {sport}", { sport: sportName(sport) }),
      when: dayText(longest.startMs),
      value: `${far(longest.distanceM)} ${units}`,
    });
  }
  const slowest = [...activities].sort((a, b) => b.durationS - a.durationS)[0];
  if (slowest !== undefined && slowest.durationS > 0) {
    own.push({
      name: t("Most time out"),
      when: dayText(slowest.startMs),
      value: clockLabel(slowest.durationS * 1000),
    });
  }
  if (totals.bestWeekM > 0) {
    own.push({
      name: t("Best 7 days"),
      when: "",
      value: `${far(totals.bestWeekM)} ${units}`,
    });
  }
  if (totals.streak > 1) {
    own.push({
      name: t("Days in a row"),
      when: "",
      value: grouped(totals.streak),
    });
  }
  const records = personal
    .filter((best) => yearOf(Date.parse(best.started_at)) === totals.year)
    .slice(0, MAX_BESTS - own.length)
    .map((best) => ({
      name: distanceName(best),
      when: dayText(Date.parse(best.started_at)),
      value: bestTime(best.seconds),
    }));
  return [...records, ...own];
}

/** What every picture shares. */
type Told = {
  totals: YearTotals;
  drawn: Drawn;
  bests: Best[];
  who: string | null;
  heart: number[];
};

/** The brand, whose year it is, and what the part shows. */
function header(at: number, { heart, who, totals }: Told): VideoOp[] {
  // There from the first picture, which Instagram takes as the cover.
  const alpha = 1;
  const x = LEFT + BADGE + 20;
  const month = Math.min(11, Math.floor(ramp(at, MONTHS_FROM, MONTHS_TO) * 12));
  const { longest } = totals;
  const hero = at >= HERO_FROM - 0.2 && at < SPORTS_AT && longest !== null;
  const right =
    at < MONTHS_TO
      ? monthName(month)
      : hero
        ? `${dayText(longest.startMs)} · ${far(longest.distanceM)} ${appUnits()}`
        : at < SPORTS_AT
          ? String(totals.year)
          : at < BARS_AT
            ? t("By sport")
            : at < DAYS_AT
              ? t("Month by month")
              : at < BESTS_AT
                ? t("Day by day")
                : at < TOTALS_AT
                  ? t("Best of {year}", { year: String(totals.year) })
                  : String(totals.year);
  const middle = HEADER_TOP + BADGE / 2;
  return [
    {
      k: "rect",
      x: LEFT,
      y: HEADER_TOP,
      w: BADGE,
      h: BADGE,
      r: round(BADGE * 0.22),
      color: "accent",
      alpha,
    },
    {
      k: "line",
      path: HEART_PATH,
      upTo: round(lengthOf(heart)),
      width: round(BADGE / 16),
      color: "onAccent",
      alpha,
    },
    {
      k: "dot",
      x: heart[0],
      y: heart[1],
      r: round(BADGE / 12),
      ring: round(BADGE / 24),
      fill: "dot",
      ringColor: "onAccent",
      alpha,
    },
    say(
      "MuW",
      x,
      who === null ? middle - 32 : HEADER_TOP - 2,
      { size: 52, weight: 800, tracking: -1 },
      "ink",
      alpha,
    ),
    ...(who === null
      ? []
      : [
          say(
            `@${who}`,
            x,
            HEADER_TOP + 56,
            { size: 28, weight: 500, tracking: 0 },
            "muted",
            alpha,
            { maxWidth: 420 },
          ),
        ]),
    say(
      upper(right),
      RIGHT,
      middle - 19,
      { size: 32, weight: 700, tracking: 1.5 },
      at < MONTHS_TO || hero ? "accent" : "ink",
      alpha,
      { align: "right" },
    ),
  ];
}

/** The months, then the globe, over the kilometres counting up. */
function mapsPart(at: number, { totals, drawn }: Told): VideoOp[] {
  const alpha = 1 - ramp(at, SPORTS_AT - FADE, SPORTS_AT);
  if (alpha <= 0) {
    return [];
  }
  const ops: VideoOp[] = [];
  const gather = ramp(at, GATHER_FROM, GATHER_TO);
  const each = (MONTHS_TO - MONTHS_FROM) / 12;
  const names = 1 - ramp(at, GATHER_FROM - 0.4, GATHER_FROM);
  let distanceM = 0;
  let durationS = 0;
  let count = 0;
  totals.months.forEach((month, i) => {
    const from = MONTHS_FROM + i * each;
    // A month goes on a little into the next one, as a pen does.
    const share = ramp(at, from, from + each * 1.25);
    const counted = ramp(at, from, from + each);
    distanceM += month.distanceM * counted;
    durationS += month.durationS * counted;
    count += month.count * counted;
    const cell = cellOf(i);
    const now = at >= from && at < from + each;
    if (names > 0) {
      ops.push(
        say(
          monthName(i),
          LEFT + (i % 3) * COLUMN,
          cell.y - MONTH_R - 30,
          LABEL,
          now ? "accent" : at >= from ? "ink" : "faint",
          names * (at >= from ? 1 : 0.5),
        ),
      );
    }
    const lines = drawn.year.sets[i].lines.length;
    if (share > 0 && lines > 0 && gather <= 0) {
      // Yellow while its month is drawn, then it cools into the ink.
      const cooled = round3(ramp(at, from + each * 1.6, from + each * 2.6));
      const look = { ...cell, set: i, share: round3(share), ...pencil(lines, MONTH_R) };
      if (cooled < 1) {
        ops.push({ k: "tracks", ...look, color: "accent", alpha: round3(1 - cooled) });
      }
      if (cooled > 0) {
        ops.push({ k: "tracks", ...look, color: "ink", alpha: cooled });
      }
    }
  });
  if (gather > 0) {
    ops.push({
      k: "globe",
      ...GLOBE,
      spin: round3(SPIN * (at - GATHER_FROM)),
      gather: round3(gather),
      share: round3(easeInOut(ramp(at, HERO_FROM, HERO_TO))),
      ...pencil(drawn.count, GLOBE.r, 2),
      alpha: round3(alpha),
    });
  }
  ops.push(
    say(far(distanceM, totals.distanceM), LEFT - 6, NUMBER_TOP, BIG, "ink", alpha, {
      unit: appUnits(),
    }),
    ...facts([activitiesText(count), hoursText(durationS)], FACTS_TOP, alpha),
  );
  return ops;
}

/** Each sport with its lines and its kilometres; under them, the workouts
 * without a distance. */
function sportsPart(at: number, { totals, drawn }: Told): VideoOp[] {
  const alpha = partAt(at, SPORTS_AT, BARS_AT);
  if (alpha <= 0) {
    return [];
  }
  const shown = totals.sports.slice(0, SPORTS_SHOWN);
  const r = 128;
  const x = LEFT + 2 * r + 48;
  const ops = shown.flatMap((sport, i): VideoOp[] => {
    const from = SPORTS_AT + 0.1 + i * 0.25;
    const come = alpha * ramp(at, from, from + 0.4);
    const top = BODY_TOP + 20 + i * 308;
    const up = easeOut(ramp(at, from, from + 1.2));
    const set = drawn.sportSets[i];
    const lines = drawn.year.sets[set].lines.length;
    return [
      ...(lines === 0
        ? []
        : [
            {
              k: "tracks" as const,
              set,
              x: LEFT + r,
              y: top + r,
              r,
              share: 1,
              ...pencil(lines, r),
              color: i === 0 ? ("accent" as const) : ("ink" as const),
              alpha: round3(come),
            },
          ]),
      say(
        upper(sportName(sport.sport)),
        x,
        top + 14,
        LABEL,
        i === 0 ? "accent" : "ink",
        come,
      ),
      say(
        far(sport.distanceM * up, sport.distanceM),
        x - 3,
        top + 52,
        ROW_NUMBER,
        "ink",
        come,
        {
          unit: appUnits(),
        },
      ),
      say(
        upper(`${activitiesText(sport.count)} · ${hoursText(sport.durationS)}`),
        x,
        top + 184,
        LABEL,
        "muted",
        come,
        { maxWidth: RIGHT - x },
      ),
    ];
  });
  if (totals.workouts.count > 0) {
    const come = alpha * ramp(at, SPORTS_AT + 0.9, SPORTS_AT + 1.3);
    const top = BODY_TOP + 20 + shown.length * 308;
    ops.push(
      say(`+${grouped(totals.workouts.count)}`, LEFT, top, ROW_NUMBER, "ink", come, {
        unit: t("workouts"),
      }),
      say(
        upper(hoursText(totals.workouts.durationS)),
        LEFT,
        top + 132,
        LABEL,
        "muted",
        come,
      ),
    );
  }
  return ops;
}

/** The months as bars, the best one yellow. */
function barsPart(at: number, { totals }: Told): VideoOp[] {
  const alpha = partAt(at, BARS_AT, DAYS_AT);
  const best = totals.bestMonth;
  if (alpha <= 0 || best === null) {
    return [];
  }
  const floor = 1130;
  const height = 700;
  const step = INNER / 12;
  const width = step - 12;
  const top = totals.months[best].distanceM;
  const ops = totals.months.flatMap((month, i): VideoOp[] => {
    const from = BARS_AT + 0.15 + i * 0.05;
    const up = easeOut(ramp(at, from, from + 0.7));
    const tall = Math.max(3, (month.distanceM / top) * height * up);
    const x = LEFT + i * step + 6;
    const role = i === best ? "accent" : "ink";
    return [
      {
        k: "rect",
        x: round(x),
        y: round(floor - tall),
        w: round(width),
        h: round(tall),
        r: 6,
        color: role,
        alpha: round3(alpha * (i === best ? 1 : 0.85)),
      },
      say(
        grouped(inUnits(month.distanceM, appUnits())),
        x + width / 2,
        floor - tall - 36,
        { size: 24, weight: 700, tracking: 0 },
        i === best ? "accent" : "muted",
        month.distanceM > 0 ? alpha * up : 0,
        { align: "center" },
      ),
      say(
        monthName(i),
        x + width / 2,
        floor + 16,
        { size: 22, weight: 600, tracking: 0 },
        i === best ? "accent" : "muted",
        alpha,
        { align: "center" },
      ),
    ];
  });
  const up = easeOut(ramp(at, BARS_AT + 0.3, BARS_AT + 1.4));
  ops.push(
    say(far(top * up, top), LEFT - 6, NUMBER_TOP, BIG, "ink", alpha, {
      unit: appUnits(),
    }),
    ...facts(
      [
        `${t("Best month")} · ${monthName(best)}`,
        activitiesText(totals.months[best].count),
      ],
      FACTS_TOP,
      alpha,
    ),
  );
  return ops;
}

/** Every day of the year as a ray around the circle of the months. */
function daysPart(at: number, { totals }: Told): VideoOp[] {
  const alpha = partAt(at, DAYS_AT, BESTS_AT);
  if (alpha <= 0) {
    return [];
  }
  const share = easeInOut(ramp(at, DAYS_AT + 0.1, DAYS_AT + 2));
  const { x, y } = GLOBE;
  const names = Array.from({ length: 12 }, (_, i) => {
    const angle = ((i + 0.5) / 12) * 2 * Math.PI - Math.PI / 2;
    return say(
      monthName(i),
      x + Math.cos(angle) * 146,
      y + Math.sin(angle) * 146 - 14,
      { size: 23, weight: 600, tracking: 0 },
      share * 12 >= i ? "ink" : "faint",
      alpha,
      { align: "center" },
    );
  });
  return [
    {
      k: "rays",
      x,
      y,
      inner: 190,
      outer: 456,
      share: round3(share),
      width: 3.2,
      alpha: round3(alpha),
    },
    ...names,
    say(grouped(totals.activeDays * share), LEFT - 6, NUMBER_TOP, BIG, "ink", alpha, {
      unit: t("active days"),
    }),
    ...facts(
      [
        tPlural(totals.streak, "{n} day in a row", "{n} days in a row", {
          n: grouped(totals.streak),
        }),
        `${t("Best 7 days")} · ${far(totals.bestWeekM)} ${appUnits()}`,
      ],
      FACTS_TOP,
      alpha,
    ),
  ];
}

/** The bests, a row after the other. */
function bestsPart(at: number, { bests }: Told): VideoOp[] {
  const alpha = partAt(at, BESTS_AT, TOTALS_AT);
  if (alpha <= 0) {
    return [];
  }
  const row = 122;
  return bests.flatMap(({ name, when, value }, i): VideoOp[] => {
    const from = BESTS_AT + 0.1 + i * 0.1;
    const come = alpha * ramp(at, from, from + 0.35);
    const top =
      BODY_TOP + 24 + i * row + (1 - easeOut(ramp(at, from, from + 0.5))) * 40;
    return [
      say(
        name,
        LEFT,
        top + 14,
        { size: 40, weight: 700, tracking: -0.5 },
        "ink",
        come,
        {
          maxWidth: 560,
        },
      ),
      say(when, LEFT, top + 64, { size: 24, weight: 600, tracking: 1 }, "muted", come),
      say(value, RIGHT, top + 16, VALUE, "accent", come, { align: "right" }),
      {
        k: "rect",
        x: LEFT,
        y: round(top + row - 14),
        w: INNER,
        h: 2,
        r: 1,
        color: "muted",
        alpha: round3(come * 0.3),
      },
    ];
  });
}

/** The year in numbers, held to the end. */
function totalsPart(at: number, { totals }: Told): VideoOp[] {
  const alpha = ramp(at, TOTALS_AT, TOTALS_AT + FADE);
  if (alpha <= 0) {
    return [];
  }
  const up = easeOut(ramp(at, TOTALS_AT, TOTALS_AT + 1.4));
  const units = appUnits();
  const longestM = Math.max(
    0,
    ...totals.sports.map((sport) => sport.longest.distanceM),
  );
  const cells: [string, string][] = [
    [grouped(totals.count * up), t("Activities")],
    [grouped((totals.durationS / 3600) * up), t("Hours")],
    [grouped(totals.activeDays * up), t("Active days")],
    [grouped(totals.streak * up), t("Days in a row")],
    [`${far(totals.bestWeekM * up, totals.bestWeekM)} ${units}`, t("Best 7 days")],
    [`${far(longestM * up, longestM)} ${units}`, t("Longest activity")],
  ];
  return [
    say(String(totals.year), LEFT - 2, BODY_TOP + 24, VALUE, "accent", alpha),
    say(
      far(totals.distanceM * up, totals.distanceM),
      LEFT - 6,
      BODY_TOP + 96,
      { ...BIG, size: 212 },
      "ink",
      alpha,
      {
        unit: units,
      },
    ),
    ...cells.flatMap(([value, name], i): VideoOp[] => {
      const from = TOTALS_AT + 0.2 + i * 0.08;
      const come = alpha * ramp(at, from, from + 0.4);
      const x = LEFT + (i % 2) * (INNER / 2);
      const top = BODY_TOP + 460 + Math.floor(i / 2) * 206;
      return [
        {
          k: "rect",
          x,
          y: top - 30,
          w: INNER / 2 - 28,
          h: 2,
          r: 1,
          color: "muted",
          alpha: round3(come * 0.35),
        },
        say(value, x - 2, top, { size: 78, weight: 800, tracking: -2 }, "ink", come),
        say(upper(name), x, top + 102, LABEL, "muted", come),
      ];
    }),
  ];
}

/**
 * The video of `year` from its `activities` (`activitiesOfYear`): `who` is
 * the username over it, `personal` the bests of the profile.
 */
export function yearScene(
  activities: readonly YearActivity[],
  year: number,
  who: string | null,
  personal: readonly PersonalBest[] = [],
): VideoScene {
  const totals = yearTotals(activities, year);
  const drawn = drawingsOf(activities, totals);
  const width = BADGE * 0.68;
  const scale = width / HEART_BOX.width;
  const heart = HEART_POINTS.flatMap(([x, y]) => [
    round(LEFT + (BADGE - width) / 2 + x * scale),
    round(HEADER_TOP + (BADGE - heartHeight(width)) / 2 + y * scale),
  ]);
  const told: Told = {
    totals,
    drawn,
    bests: bestsOf(activities, totals, personal),
    who,
    heart,
  };
  return {
    width: VIDEO_WIDTH,
    height: VIDEO_HEIGHT,
    fps: VIDEO_FPS,
    look: "night",
    colors: {
      paper: NIGHT.map.background,
      ink: NIGHT.text,
      muted: NIGHT.textMuted,
      faint: NIGHT.textFaint,
      accent: NIGHT.accent,
      onAccent: NIGHT.onAccent,
      dot: NIGHT.text,
      scrim: NIGHT.scrim,
    },
    map: null,
    paths: [heart],
    frames: Array.from({ length: YEAR_SECONDS * VIDEO_FPS }, (_, i) => {
      const at = i / VIDEO_FPS;
      return [
        ...mapsPart(at, told),
        ...sportsPart(at, told),
        ...barsPart(at, told),
        ...daysPart(at, told),
        ...bestsPart(at, told),
        ...totalsPart(at, told),
        ...header(at, told),
      ].filter((op) => op.alpha > 0);
    }),
    year: drawn.year,
  };
}
