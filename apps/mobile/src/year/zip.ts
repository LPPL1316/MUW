import { inflate } from "./inflate";

/**
 * A zip archive read a piece at a time (TASK-402): the one Strava prepares
 * holds the photos too, hundreds of megabytes that never go into memory.
 * Only the list at its end is read, then the files asked for. No zip64
 * (over 4 GB, or 65,535 files) and no passwords.
 */

/** A file open on the phone, or one of a test's. */
export type Pieces = {
  size: number;
  /** `length` bytes from `from`. */
  read(from: number, length: number): Uint8Array;
};

export type ZipEntry = {
  name: string;
  /** 0 stored, 8 DEFLATE. */
  method: number;
  packed: number;
  unpacked: number;
  /** Where its own header starts. */
  at: number;
};

const END = 0x06054b50;
const LISTED = 0x02014b50;
const LOCAL = 0x04034b50;
const END_SIZE = 22;
const LISTED_SIZE = 46;
const LOCAL_SIZE = 30;
/** The comment after the end is at most this long. */
const MAX_COMMENT = 0xffff;
const ENCRYPTED = 1;

function viewOf(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

/** Whether the file begins as a zip. */
export function isZip(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && viewOf(bytes).getUint32(0, true) === LOCAL;
}

/** The files in the archive, folders left out; throws when it is not one. */
export function zipEntries(pieces: Pieces): ZipEntry[] {
  const tailSize = Math.min(pieces.size, END_SIZE + MAX_COMMENT);
  const tail = viewOf(pieces.read(pieces.size - tailSize, tailSize));
  let end = tail.byteLength - END_SIZE;
  while (end >= 0 && tail.getUint32(end, true) !== END) {
    end -= 1;
  }
  if (end < 0) {
    throw new Error("not a zip");
  }
  const count = tail.getUint16(end + 10, true);
  const size = tail.getUint32(end + 12, true);
  const from = tail.getUint32(end + 16, true);
  if (from + size > pieces.size) {
    throw new Error("the zip is cut");
  }
  const bytes = pieces.read(from, size);
  const list = viewOf(bytes);
  const entries: ZipEntry[] = [];
  let at = 0;
  for (let i = 0; i < count && at + LISTED_SIZE <= size; i += 1) {
    if (list.getUint32(at, true) !== LISTED) {
      throw new Error("not a zip's list");
    }
    const nameSize = list.getUint16(at + 28, true);
    const name = String.fromCharCode(
      ...bytes.subarray(at + LISTED_SIZE, at + LISTED_SIZE + nameSize),
    );
    const encrypted = (list.getUint16(at + 8, true) & ENCRYPTED) !== 0;
    if (!name.endsWith("/") && !encrypted) {
      entries.push({
        name,
        method: list.getUint16(at + 10, true),
        packed: list.getUint32(at + 20, true),
        unpacked: list.getUint32(at + 24, true),
        at: list.getUint32(at + 42, true),
      });
    }
    at +=
      LISTED_SIZE +
      nameSize +
      list.getUint16(at + 30, true) +
      list.getUint16(at + 32, true);
  }
  return entries;
}

/** One file of the archive, unpacked. */
export function readEntry(pieces: Pieces, entry: ZipEntry): Uint8Array {
  const header = viewOf(pieces.read(entry.at, LOCAL_SIZE));
  if (header.getUint32(0, true) !== LOCAL) {
    throw new Error("not a zip's file");
  }
  const from =
    entry.at + LOCAL_SIZE + header.getUint16(26, true) + header.getUint16(28, true);
  const bytes = pieces.read(from, entry.packed);
  switch (entry.method) {
    case 0:
      return bytes;
    case 8:
      return inflate(bytes, null, entry.unpacked);
    default:
      throw new Error("a method not read");
  }
}
