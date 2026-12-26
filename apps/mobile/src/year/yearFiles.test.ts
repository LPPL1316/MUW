/// <reference types="node" />
import { gzipSync } from "zlib";

import { readYearFiles } from "./yearFiles";
import { piecesOf, zipOf } from "./zip.testing";

/** A GPX of `points` fixes, one every 10 s and about 11 m apart. */
function gpx(start: string, points = 400, type = "running"): Uint8Array {
  const from = Date.parse(start);
  const fixes = Array.from(
    { length: points },
    (_, i) =>
      `<trkpt lat="${46 + i * 1e-4}" lon="11.1"><time>${new Date(from + i * 10_000).toISOString()}</time></trkpt>`,
  );
  return new Uint8Array(
    Buffer.from(
      `<?xml version="1.0"?><gpx><trk><type>${type}</type><trkseg>${fixes.join("")}</trkseg></trk></gpx>`,
    ),
  );
}
const packed = (bytes: Uint8Array) => new Uint8Array(gzipSync(bytes));

test("Strava's archive: the activities of the year, whatever else is in it", async () => {
  const zip = zipOf({
    "activities.csv": new Uint8Array(Buffer.from("Activity ID,Activity Date\n1,x")),
    "media/1.jpg": new Uint8Array(500),
    "activities/1.gpx.gz": packed(gpx("2026-03-01T08:00:00Z")),
    "activities/2.gpx.gz": packed(gpx("2025-03-01T08:00:00Z")),
    "activities/3.gpx": gpx("2026-04-01T08:00:00Z", 50, "cycling"),
    "activities/4.fit.gz": packed(new Uint8Array(100)),
    "__MACOSX/activities/._1.gpx.gz": new Uint8Array(20),
  });
  const progress = jest.fn();
  const { activities, left } = await readYearFiles([piecesOf(zip)], 2026, progress);
  expect(activities.map((a) => [a.sport, a.source, a.durationS])).toEqual([
    ["running", "file", 3990],
    ["cycling", "file", 490],
  ]);
  expect(activities[0].distanceM).toBeCloseTo(399 * 11.12, -1);
  expect(activities[0].line).toHaveLength(64);
  // The FIT file that is not one.
  expect(left).toBe(1);
  expect(progress).toHaveBeenLastCalledWith(4, 4);
});

test("files on their own; one that is nothing, and one of no time, are left out", async () => {
  const route = new Uint8Array(
    Buffer.from(
      '<gpx><rte><rtept lat="46" lon="11"/><rtept lat="47" lon="11"/></rte></gpx>',
    ),
  );
  const { activities, left } = await readYearFiles(
    [
      piecesOf(gpx("2026-05-01T08:00:00Z")),
      piecesOf(new Uint8Array(Buffer.from("hello"))),
      piecesOf(route),
      piecesOf(gpx("2024-05-01T08:00:00Z")),
    ],
    2026,
  );
  expect(activities).toHaveLength(1);
  expect(left).toBe(2);
});

test("a stop in the file is not time of the activity", async () => {
  const text = Buffer.from(gpx("2026-05-01T08:00:00Z", 3)).toString();
  const stopped = text.replace("08:00:20.000Z", "08:30:20.000Z");
  const { activities } = await readYearFiles(
    [piecesOf(new Uint8Array(Buffer.from(stopped)))],
    2026,
  );
  expect(activities[0].durationS).toBe(10);
});

test("it stops when the page is left", async () => {
  const files = [1, 2, 3].map((day) => piecesOf(gpx(`2026-05-0${day}T08:00:00Z`)));
  let read = 0;
  const { activities } = await readYearFiles(
    files,
    2026,
    (done) => (read = done),
    () => read < 1,
  );
  expect(activities).toHaveLength(1);
});
