/**
 * packed7 — the EP-133 transport encoding.
 *
 * MIDI SysEx payload bytes must be <= 0x7F. The device packs raw 8-bit data
 * into groups of 8 bytes on the wire: one flag byte followed by up to seven
 * data bytes. Bit N of the flag byte is the high bit of data byte N in that
 * group. A trailing partial group carries its own flag byte.
 *
 * Provenance: derived from Teenage Engineering's own EP Sample Tool JS
 * (function `_p`), then verified byte-exactly against a captured 139-byte
 * GREET response (see __tests__/fixtures.ts). Stride is 8, not 9 — one
 * published community spec says "9-byte groups", which the byte arithmetic
 * of a real capture rules out.
 */

const GROUP = 7;

/** Wire length of `n` raw bytes once packed. */
export function packedLength(n: number): number {
  if (n === 0) return 0;
  return n + Math.ceil(n / GROUP);
}

/** Raw length of `n` packed bytes. Inverse of packedLength. */
export function unpackedLength(n: number): number {
  if (n === 0) return 0;
  const full = Math.floor(n / (GROUP + 1));
  const rest = n % (GROUP + 1);
  return full * GROUP + (rest > 0 ? rest - 1 : 0);
}

export function pack7(raw: Uint8Array): Uint8Array {
  const out = new Uint8Array(packedLength(raw.length));
  let flagIdx = 0;
  let w = 1;
  for (let i = 0; i < raw.length; i++) {
    const slot = i % GROUP;
    out[flagIdx] |= (raw[i] >> 7) << slot;
    out[w++] = raw[i] & 0x7f;
    if (slot === GROUP - 1 && i < raw.length - 1) {
      flagIdx = w;
      w++;
    }
  }
  return out;
}

export function unpack7(packed: Uint8Array): Uint8Array {
  const out = new Uint8Array(unpackedLength(packed.length));
  let w = 0;
  for (let i = 0; i < packed.length; i += GROUP + 1) {
    const flags = packed[i];
    const n = Math.min(GROUP, packed.length - i - 1);
    for (let j = 0; j < n; j++) {
      out[w++] = (packed[i + 1 + j] & 0x7f) | (((flags >> j) & 1) << 7);
    }
  }
  return out;
}
