/// <reference types="node" />
import { deflateRawSync } from "zlib";

import type { Pieces } from "./zip";

/** A zip archive made for the tests: `stored` files are not packed. */
export function zipOf(
  files: Record<string, Uint8Array>,
  { stored = false, comment = "" }: { stored?: boolean; comment?: string } = {},
): Uint8Array {
  const parts: Buffer[] = [];
  const list: Buffer[] = [];
  let at = 0;
  for (const [name, bytes] of Object.entries(files)) {
    const data = stored ? Buffer.from(bytes) : deflateRawSync(bytes);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(stored ? 0 : 8, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(bytes.length, 22);
    local.writeUInt16LE(name.length, 26);
    // An extra field, as most zips have, only in the local header.
    local.writeUInt16LE(4, 28);
    const listed = Buffer.alloc(46);
    listed.writeUInt32LE(0x02014b50, 0);
    listed.writeUInt16LE(stored ? 0 : 8, 10);
    listed.writeUInt32LE(data.length, 20);
    listed.writeUInt32LE(bytes.length, 24);
    listed.writeUInt16LE(name.length, 28);
    listed.writeUInt32LE(at, 42);
    const whole = [local, Buffer.from(name, "latin1"), Buffer.alloc(4), data];
    parts.push(...whole);
    list.push(listed, Buffer.from(name, "latin1"));
    at += whole.reduce((sum, part) => sum + part.length, 0);
  }
  const listing = Buffer.concat(list);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(listing.length, 12);
  end.writeUInt32LE(at, 16);
  end.writeUInt16LE(comment.length, 20);
  return new Uint8Array(
    Buffer.concat([...parts, listing, end, Buffer.from(comment, "latin1")]),
  );
}

/** Bytes read as a file open on the phone. */
export function piecesOf(bytes: Uint8Array): Pieces {
  return {
    size: bytes.length,
    read: (from, length) => bytes.slice(from, from + length),
  };
}
