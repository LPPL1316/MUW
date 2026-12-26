/// <reference types="node" />
import { constants, deflateRawSync, gzipSync } from "zlib";

import { gunzip, inflate, isGzip } from "./inflate";
import { isZip, readEntry, zipEntries } from "./zip";
import { piecesOf, zipOf } from "./zip.testing";

/** Text that repeats and bytes that do not. */
function sample(size: number): Uint8Array {
  let seed = 1;
  return Uint8Array.from({ length: size }, (_, i) => {
    seed = (seed * 48_271) % 2_147_483_647;
    return i % 3000 < 1500 ? 60 + (i % 37) : seed & 0xff;
  });
}

test.each([
  ["packed as zlib does", {}],
  ["stored", { level: 0 }],
  ["with the fixed codes", { strategy: constants.Z_FIXED }],
  ["with codes only", { strategy: constants.Z_HUFFMAN_ONLY }],
])("a stream %s comes back whole", (_, options) => {
  for (const size of [0, 1, 200, 150_000]) {
    const bytes = sample(size);
    const packed = new Uint8Array(deflateRawSync(bytes, options));
    expect(Buffer.from(inflate(packed)).equals(Buffer.from(bytes))).toBe(true);
  }
});

test("only the beginning, when only that is asked for", () => {
  const bytes = sample(150_000);
  const packed = new Uint8Array(gzipSync(bytes));
  expect(isGzip(packed)).toBe(true);
  expect(Array.from(gunzip(packed, 1000))).toEqual(Array.from(bytes.subarray(0, 1000)));
  expect(gunzip(packed)).toHaveLength(150_000);
});

test("a stream cut short, or no stream, is an error", () => {
  const packed = new Uint8Array(deflateRawSync(sample(5000)));
  expect(() => inflate(packed.subarray(0, 900))).toThrow();
  expect(() => inflate(Uint8Array.of(0xff, 0xff, 0xff))).toThrow();
  expect(() => gunzip(Uint8Array.of(1, 2, 3))).toThrow("not gzip");
});

test("a gzip file with its name in the header", () => {
  const plain = gzipSync("hello");
  const named = Buffer.concat([
    plain.subarray(0, 3),
    Buffer.from([8]),
    plain.subarray(4, 10),
    Buffer.from("1.gpx\0"),
    plain.subarray(10),
  ]);
  expect(Buffer.from(gunzip(new Uint8Array(named))).toString()).toBe("hello");
});

test.each([true, false])(
  "the files of a zip (stored: %s), folders left out",
  (stored) => {
    const files = {
      "activities/": new Uint8Array(0),
      "activities/1.gpx": sample(4000),
      "activities.csv": sample(100),
    };
    const zip = zipOf(files, { stored, comment: "made by a test" });
    expect(isZip(zip)).toBe(true);
    const pieces = piecesOf(zip);
    const entries = zipEntries(pieces);
    expect(entries.map((entry) => entry.name)).toEqual([
      "activities/1.gpx",
      "activities.csv",
    ]);
    expect(Array.from(readEntry(pieces, entries[0]))).toEqual(
      Array.from(files["activities/1.gpx"]),
    );
  },
);

test("what is not a zip says so", () => {
  expect(() => zipEntries(piecesOf(sample(500)))).toThrow("not a zip");
});
