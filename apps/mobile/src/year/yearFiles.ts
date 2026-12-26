import { type ImportedRun, importedRun, readActivityFile } from "../imports/importFile";
import { gunzip, isGzip } from "./inflate";
import { lightLine, metresOf, type YearActivity, yearOf } from "./yearActivity";
import { isZip, type Pieces, readEntry, zipEntries } from "./zip";

/**
 * The activities of a year from files (TASK-402, ADR-0336): the archive
 * Strava prepares for its users («Download your account»: a zip with an
 * `activities/` folder of GPX, TCX and FIT files, most of them gzipped), or
 * any of those files on their own. Read on the phone, with the readers of
 * «Add past activity» (TASK-312); kept only as a light line and three
 * numbers, for the video. Nothing is sent.
 */

/** The names of the files an activity is in. */
const ACTIVITY_NAME = /\.(gpx|tcx|fit)(\.gz)?$/i;

/** A mac writes its own notes beside the files it zips. */
const MAC_NOTES = /(^|\/)(__MACOSX\/|\._)/;

/** The first bytes unpacked to read when an activity was: an archive holds
 * every year, and only one is unpacked whole. */
const PEEK = 16 * 1024;

/** What a reading found. */
export type YearFiles = {
  activities: YearActivity[];
  /** Files of the year, or of no year known, that gave no activity: an
   * indoor one without positions, or one the app cannot read. */
  left: number;
};

/** Read so far, of how many. */
export type FileProgress = (done: number, of: number) => void;

/** A run read from a file, as the year counts it. */
export function ofImported({ request, sport }: ImportedRun): YearActivity | null {
  const { track, pauses } = request;
  if (track.length < 2) {
    return null;
  }
  const points = track.map((fix) => fix.point);
  const startMs = track[0].time_ms;
  const paused = pauses.reduce((sum, pause) => sum + pause.to_ms - pause.from_ms, 0);
  return {
    startMs,
    durationS: Math.max(0, (track[track.length - 1].time_ms - startMs - paused) / 1000),
    distanceM: metresOf(points),
    sport: sport ?? "other",
    source: "file",
    line: lightLine(points),
  };
}

type OneFile = YearActivity | "other_year" | "left";

/** One file, gzipped or not. */
function readOne(bytes: Uint8Array, year: number): OneFile {
  try {
    let whole = bytes;
    if (isGzip(bytes)) {
      const first = readActivityFile(gunzip(bytes, PEEK))?.points.find(
        (point) => point.timeMs !== null,
      );
      if (first?.timeMs != null && yearOf(first.timeMs) !== year) {
        return "other_year";
      }
      whole = gunzip(bytes);
    }
    const outcome = importedRun(whole);
    if (outcome.kind === "problem") {
      return outcome.problem === "too_old" ? "other_year" : "left";
    }
    const activity = ofImported(outcome.imported);
    if (activity === null) {
      return "left";
    }
    return yearOf(activity.startMs) === year ? activity : "other_year";
  } catch {
    return "left";
  }
}

/** Lets the screen draw between one file and the next. */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** The activities of `year` in `files`, zips and single files; stops when
 * `goOn` says so. A file that does not open counts as one left out. */
export async function readYearFiles(
  files: readonly Pieces[],
  year: number,
  onProgress: FileProgress = () => {},
  goOn: () => boolean = () => true,
): Promise<YearFiles> {
  const jobs: (() => Uint8Array)[] = [];
  let left = 0;
  for (const file of files) {
    try {
      if (!isZip(file.read(0, Math.min(4, file.size)))) {
        jobs.push(() => file.read(0, file.size));
        continue;
      }
      for (const entry of zipEntries(file)) {
        if (ACTIVITY_NAME.test(entry.name) && !MAC_NOTES.test(entry.name)) {
          jobs.push(() => readEntry(file, entry));
        }
      }
    } catch {
      left += 1;
    }
  }
  const activities: YearActivity[] = [];
  for (let i = 0; i < jobs.length && goOn(); i += 1) {
    let one: OneFile;
    try {
      one = readOne(jobs[i](), year);
    } catch {
      one = "left";
    }
    if (one === "left") {
      left += 1;
    } else if (one !== "other_year") {
      activities.push(one);
    }
    onProgress(i + 1, jobs.length);
    await breathe();
  }
  return { activities, left };
}
