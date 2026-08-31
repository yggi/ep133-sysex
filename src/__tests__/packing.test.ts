import { describe, expect, it } from 'vitest';
import { pack7, unpack7, packedLength, unpackedLength } from '../packing.js';

const bytes = (...n: number[]) => Uint8Array.from(n);

describe('packed7', () => {
  it('emits one flag byte per group of seven', () => {
    expect(packedLength(0)).toBe(0);
    expect(packedLength(1)).toBe(2);
    expect(packedLength(7)).toBe(8);
    expect(packedLength(8)).toBe(10);
    expect(packedLength(14)).toBe(16);
  });

  it('unpackedLength inverts packedLength', () => {
    for (let n = 0; n < 200; n++) expect(unpackedLength(packedLength(n))).toBe(n);
  });

  it('leaves 7-bit data untouched apart from zero flag bytes', () => {
    const raw = bytes(0x70, 0x72, 0x6f, 0x64, 0x75, 0x63, 0x74); // "product"
    expect(Array.from(pack7(raw))).toEqual([0x00, ...Array.from(raw)]);
  });

  it('lifts high bits into the flag byte at the matching bit position', () => {
    // 0x04 flag => bit 2 set => third data byte had its high bit.
    expect(Array.from(pack7(bytes(0x0b, 0x0b, 0xb8)))).toEqual([0x04, 0x0b, 0x0b, 0x38]);
    expect(Array.from(unpack7(bytes(0x04, 0x0b, 0x0b, 0x38)))).toEqual([0x0b, 0x0b, 0xb8]);
  });

  it('handles a trailing partial group', () => {
    const raw = bytes(0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0xff, 0x80);
    const packed = pack7(raw);
    expect(packed.length).toBe(11); // 8 + 3
    expect(packed[8]).toBe(0b11); // both tail bytes had high bits
    expect(Array.from(unpack7(packed))).toEqual(Array.from(raw));
  });

  it('round-trips arbitrary byte strings', () => {
    for (let len = 0; len < 64; len++) {
      const raw = new Uint8Array(len);
      for (let i = 0; i < len; i++) raw[i] = (i * 37 + len * 11) & 0xff;
      expect(Array.from(unpack7(pack7(raw)))).toEqual(Array.from(raw));
    }
  });

  it('never emits a byte above 0x7F', () => {
    const raw = new Uint8Array(256);
    for (let i = 0; i < 256; i++) raw[i] = i;
    expect(Array.from(pack7(raw)).every((b) => b <= 0x7f)).toBe(true);
  });
});
