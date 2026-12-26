/**
 * DEFLATE (RFC 1951) and gzip (RFC 1952), read only (TASK-402): the archive
 * an app lets its users download is a zip of files packed with them, and the
 * phone has nothing in JavaScript that opens it. Written from the RFCs, so
 * there is no new dependency. A stream that is not whole gives an error,
 * unless only its beginning is asked for (`most`).
 */

const LENGTH_BASE = [
  3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99,
  115, 131, 163, 195, 227, 258,
];
const LENGTH_EXTRA = [
  0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0,
];
const DISTANCE_BASE = [
  1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025,
  1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577,
];
const DISTANCE_EXTRA = [
  0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12,
  12, 13, 13,
];
/** The order the lengths of the code lengths come in. */
const CODE_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
const MAX_BITS = 15;

/** No file of an activity unpacks to more: past it, it is not one. */
export const MAX_UNPACKED = 128 * 1024 * 1024;

/** A canonical Huffman code: how many codes of each length, and the
 * symbols in the order of their codes. */
type Code = { counts: Uint16Array; symbols: Uint16Array };

function codeOf(lengths: ArrayLike<number>): Code {
  const counts = new Uint16Array(MAX_BITS + 1);
  for (let i = 0; i < lengths.length; i += 1) {
    counts[lengths[i]] += 1;
  }
  counts[0] = 0;
  const starts = new Uint16Array(MAX_BITS + 2);
  for (let bits = 1; bits <= MAX_BITS; bits += 1) {
    starts[bits + 1] = starts[bits] + counts[bits];
  }
  const symbols = new Uint16Array(lengths.length);
  for (let i = 0; i < lengths.length; i += 1) {
    if (lengths[i] !== 0) {
      symbols[starts[lengths[i]]] = i;
      starts[lengths[i]] += 1;
    }
  }
  return { counts, symbols };
}

const FIXED_LITERALS = codeOf(
  Array.from({ length: 288 }, (_, i) => (i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8)),
);
const FIXED_DISTANCES = codeOf(Array.from({ length: 30 }, () => 5));

/**
 * The bytes a DEFLATE stream holds; with `most`, only as many of the first
 * ones, or fewer when the stream was cut before. Throws on anything else.
 */
export function inflate(
  source: Uint8Array,
  most: number | null = null,
  expected = 0,
): Uint8Array {
  let out = new Uint8Array(
    Math.max(1024, Math.min(most ?? (expected || source.length * 4), MAX_UNPACKED)),
  );
  let size = 0;
  let at = 0;
  let held = 0;
  let bits = 0;

  function take(count: number): number {
    while (bits < count) {
      if (at >= source.length) {
        throw new Error("the stream is cut");
      }
      held |= source[at] << bits;
      at += 1;
      bits += 8;
    }
    const value = held & ((1 << count) - 1);
    held >>>= count;
    bits -= count;
    return value;
  }

  function symbolOf({ counts, symbols }: Code): number {
    let code = 0;
    let first = 0;
    let index = 0;
    for (let length = 1; length <= MAX_BITS; length += 1) {
      if (bits === 0) {
        if (at >= source.length) {
          throw new Error("the stream is cut");
        }
        held = source[at];
        at += 1;
        bits = 8;
      }
      code |= held & 1;
      held >>>= 1;
      bits -= 1;
      const count = counts[length];
      if (code - count < first) {
        return symbols[index + (code - first)];
      }
      index += count;
      first = (first + count) << 1;
      code <<= 1;
    }
    throw new Error("not a code");
  }

  function room(more: number) {
    if (size + more > MAX_UNPACKED) {
      throw new Error("too big");
    }
    if (size + more > out.length) {
      const larger = new Uint8Array(
        Math.min(MAX_UNPACKED, Math.max(out.length * 2, size + more)),
      );
      larger.set(out.subarray(0, size));
      out = larger;
    }
  }

  const enough = () => most !== null && size >= most;

  function stored() {
    // From the next whole byte.
    held = 0;
    bits = 0;
    if (at + 4 > source.length) {
      throw new Error("the stream is cut");
    }
    const length = source[at] | (source[at + 1] << 8);
    if ((length ^ 0xffff) !== (source[at + 2] | (source[at + 3] << 8))) {
      throw new Error("not a stored block");
    }
    at += 4;
    const have = Math.min(length, source.length - at);
    room(have);
    out.set(source.subarray(at, at + have), size);
    size += have;
    at += have;
    if (have < length) {
      throw new Error("the stream is cut");
    }
  }

  function packed(literals: Code, distances: Code) {
    while (!enough()) {
      const symbol = symbolOf(literals);
      if (symbol === 256) {
        return;
      }
      if (symbol < 256) {
        room(1);
        out[size] = symbol;
        size += 1;
        continue;
      }
      const l = symbol - 257;
      if (l >= LENGTH_BASE.length) {
        throw new Error("not a length");
      }
      const length = LENGTH_BASE[l] + take(LENGTH_EXTRA[l]);
      const d = symbolOf(distances);
      if (d >= DISTANCE_BASE.length) {
        throw new Error("not a distance");
      }
      const distance = DISTANCE_BASE[d] + take(DISTANCE_EXTRA[d]);
      if (distance > size) {
        throw new Error("before the start");
      }
      room(length);
      for (let i = 0; i < length; i += 1) {
        out[size] = out[size - distance];
        size += 1;
      }
    }
  }

  function codes(): [Code, Code] {
    const literals = take(5) + 257;
    const distances = take(5) + 1;
    const count = take(4) + 4;
    const lengths = new Uint8Array(19);
    for (let i = 0; i < count; i += 1) {
      lengths[CODE_ORDER[i]] = take(3);
    }
    const code = codeOf(lengths);
    const all = new Uint8Array(literals + distances);
    let i = 0;
    while (i < all.length) {
      const symbol = symbolOf(code);
      if (symbol < 16) {
        all[i] = symbol;
        i += 1;
        continue;
      }
      if (symbol === 16 && i === 0) {
        throw new Error("nothing to repeat");
      }
      const value = symbol === 16 ? all[i - 1] : 0;
      const times =
        symbol === 16 ? 3 + take(2) : symbol === 17 ? 3 + take(3) : 11 + take(7);
      if (i + times > all.length) {
        throw new Error("too many lengths");
      }
      all.fill(value, i, i + times);
      i += times;
    }
    return [codeOf(all.subarray(0, literals)), codeOf(all.subarray(literals))];
  }

  try {
    let last = false;
    while (!last && !enough()) {
      last = take(1) === 1;
      switch (take(2)) {
        case 0:
          stored();
          break;
        case 1:
          packed(FIXED_LITERALS, FIXED_DISTANCES);
          break;
        case 2:
          packed(...codes());
          break;
        default:
          throw new Error("not a block");
      }
    }
  } catch (error) {
    // The beginning asked for, from the beginning of a file: what came.
    if (most === null || size === 0) {
      throw error;
    }
  }
  return out.subarray(0, most === null ? size : Math.min(size, most));
}

/** Whether `bytes` begin as a gzip file. */
export function isGzip(bytes: Uint8Array): boolean {
  return bytes.length > 18 && bytes[0] === 0x1f && bytes[1] === 0x8b && bytes[2] === 8;
}

/** The file inside a gzip file; `most` as for `inflate`. */
export function gunzip(bytes: Uint8Array, most: number | null = null): Uint8Array {
  if (!isGzip(bytes)) {
    throw new Error("not gzip");
  }
  const flags = bytes[3];
  let at = 10;
  if ((flags & 4) !== 0) {
    at += 2 + (bytes[at] | (bytes[at + 1] << 8));
  }
  // The file's name, then a comment, each up to a zero.
  for (const flag of [8, 16]) {
    if ((flags & flag) !== 0) {
      while (at < bytes.length && bytes[at] !== 0) {
        at += 1;
      }
      at += 1;
    }
  }
  if ((flags & 2) !== 0) {
    at += 2;
  }
  // The last four bytes: the size unpacked, for the room only.
  const n = bytes.length;
  const size = (bytes[n - 4] | (bytes[n - 3] << 8) | (bytes[n - 2] << 16)) >>> 0;
  return inflate(bytes.subarray(at), most, size);
}
