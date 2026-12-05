/**
 * packed7 — the EP-133 transport encoding.
 *
 * MIDI SysEx payload bytes must be <= 0x7F. The device packs raw 8-bit data
 * into groups of 8 bytes on the wire: one flag byte followed by up to seven
 * data bytes. Bit N of the flag byte is the high bit of data byte N in that
 * group. A trailing partial group carries its own flag byte.
 *
 * Provenance: reconstructed from observed wire behavior, then verified
 * byte-exactly against a captured 162-byte GREET response (see
 * testing/fixtures.ts). Stride is 8, not 9 — one
 * published community spec says "9-byte groups", which the byte arithmetic
 * of a real capture rules out.
 */
/** Wire length of `n` raw bytes once packed. */
export declare function packedLength(n: number): number;
/** Raw length of `n` packed bytes. Inverse of packedLength. */
export declare function unpackedLength(n: number): number;
export declare function pack7(raw: Uint8Array): Uint8Array;
export declare function unpack7(packed: Uint8Array): Uint8Array;
