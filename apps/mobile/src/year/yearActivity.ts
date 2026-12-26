import type { LatLon, RunActivity } from "@shaperoute/shared-types";

import type { Activity } from "../api/activities";
import { metresBetween } from "../map/coordinates";
import { findProfile } from "../sports";

/**
 * An activity as the video of the year counts it (TASK-402, ADR-0336): when,
 * how far, how long and a light line, wherever it comes from. Those of
 * MuW come from the account; the others are read on the phone for the video
 * and never leave it.
 */

/** A sport of MuW, or one it does not have (a hike, a row). */
export type YearSport = RunActivity | "other";

/** Where it comes from, the surest first: of two that are the same
 * activity, the first of these stays. */
export const YEAR_SOURCES = ["muw", "file", "health"] as const;
export type YearSource = (typeof YEAR_SOURCES)[number];

export type YearActivity = {
  startMs: number;
  /** Pauses left out. */
  durationS: number;
  /** 0 for a workout at the gym. */
  distanceM: number;
  sport: YearSport;
  source: YearSource;
  /** At most LINE_POINTS points; null without a track. */
  line: LatLon[] | null;
};

/** The points of a line: the drawings of the video are small. As many as
 * the list of the API gives. */
export const LINE_POINTS = 64;

/** At most `most` of `points`, evenly, the first and the last always; null
 * for less than a line. */
export function lightLine(
  points: readonly LatLon[],
  most: number = LINE_POINTS,
): LatLon[] | null {
  if (points.length < 2) {
    return null;
  }
  if (points.length <= most) {
    return [...points];
  }
  const step = (points.length - 1) / (most - 1);
  return Array.from({ length: most }, (_, i) => points[Math.round(i * step)]);
}

/** How long a track is, in metres. */
export function metresOf(points: readonly LatLon[]): number {
  let metres = 0;
  for (let i = 1; i < points.length; i += 1) {
    metres += metresBetween(points[i - 1], points[i]);
  }
  return metres;
}

/** A run of «My activities»; null when its time is not one. */
export function ofMuw(activity: Activity): YearActivity | null {
  const startMs = Date.parse(activity.started_at);
  if (Number.isNaN(startMs)) {
    return null;
  }
  // An API before TASK-251 only knew runs.
  const sport = activity.activity ?? "running";
  return {
    startMs,
    durationS: Math.max(0, activity.duration_s),
    distanceM: Math.max(0, activity.distance_m),
    sport: findProfile(sport) === undefined ? "other" : sport,
    source: "muw",
    line: lightLine(activity.track_preview),
  };
}

/** The year of a moment, on the phone's clock. */
export function yearOf(ms: number): number {
  return new Date(ms).getFullYear();
}

/** Two activities share this much of the shorter one: they are the same,
 * recorded twice (the watch and the phone, MuW and its copy in Health). */
const SAME_SHARE = 0.5;

function same(a: YearActivity, b: YearActivity): boolean {
  const shared =
    Math.min(a.startMs + a.durationS * 1000, b.startMs + b.durationS * 1000) -
    Math.max(a.startMs, b.startMs);
  const shorter = Math.min(a.durationS, b.durationS) * 1000;
  return shorter > 0 ? shared >= shorter * SAME_SHARE : a.startMs === b.startMs;
}

/**
 * The activities of `year`, the first one first, each once: one that came
 * from two places is kept from the surest (YEAR_SOURCES).
 */
export function activitiesOfYear(
  all: readonly YearActivity[],
  year: number,
): YearActivity[] {
  const kept: YearActivity[] = [];
  const ordered = all
    .filter((activity) => yearOf(activity.startMs) === year)
    .sort(
      (a, b) =>
        YEAR_SOURCES.indexOf(a.source) - YEAR_SOURCES.indexOf(b.source) ||
        a.startMs - b.startMs,
    );
  for (const activity of ordered) {
    if (!kept.some((other) => same(activity, other))) {
      kept.push(activity);
    }
  }
  return kept.sort((a, b) => a.startMs - b.startMs);
}
