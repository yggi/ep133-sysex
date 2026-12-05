// Lifted from yggi/KO-Multitool src/lib/audio/__tests__/wav.test.ts @ 8b4b49e
import { describe, expect, it } from 'vitest';
import { NATIVE_RATE, peaks, toWav } from '../wav.js';

const s16 = (...values: number[]) => {
  const out = new Uint8Array(values.length * 2);
  const view = new DataView(out.buffer);
  values.forEach((v, i) => view.setInt16(i * 2, v, true));
  return out;
};

const text = (b: Uint8Array, at: number, len: number) =>
  String.fromCharCode(...b.subarray(at, at + len));

describe('toWav', () => {
  const pcm = s16(0, 1000, -1000, 32767);
  const wav = toWav(pcm);
  const view = new DataView(wav.buffer);

  it('writes a canonical 44-byte header', () => {
    expect(wav.length).toBe(44 + pcm.length);
    expect(text(wav, 0, 4)).toBe('RIFF');
    expect(text(wav, 8, 8)).toBe('WAVEfmt ');
    expect(text(wav, 36, 4)).toBe('data');
  });

  it('declares mono 16-bit PCM at the device rate, not 44100', () => {
    // The device's native rate is 46875; writing 44100 makes every export flat.
    expect(view.getUint16(20, true)).toBe(1); // uncompressed
    expect(view.getUint16(22, true)).toBe(1); // channels
    expect(view.getUint32(24, true)).toBe(46875);
    expect(view.getUint32(24, true)).toBe(NATIVE_RATE);
    expect(view.getUint16(34, true)).toBe(16); // bits
  });

  it('gets the derived header fields right', () => {
    expect(view.getUint32(4, true)).toBe(36 + pcm.length); // everything after this field
    expect(view.getUint32(28, true)).toBe(46875 * 2); // byte rate
    expect(view.getUint16(32, true)).toBe(2); // block align
    expect(view.getUint32(40, true)).toBe(pcm.length); // data size
  });

  it('copies the samples through untouched — this is not a re-encode', () => {
    expect(Array.from(wav.subarray(44))).toEqual(Array.from(pcm));
  });

  it('drops an odd trailing byte rather than lying in the header', () => {
    const odd = toWav(new Uint8Array([1, 2, 3]));
    expect(new DataView(odd.buffer).getUint32(40, true)).toBe(2);
    expect(odd.length).toBe(46);
  });

  it('writes a valid, empty file for no audio at all', () => {
    const empty = toWav(new Uint8Array(0));
    expect(empty.length).toBe(44);
    expect(new DataView(empty.buffer).getUint32(40, true)).toBe(0);
  });

  it('honours a stereo request in every derived field', () => {
    const st = toWav(s16(1, 2, 3, 4), 48000, 2);
    const v = new DataView(st.buffer);
    expect(v.getUint16(22, true)).toBe(2);
    expect(v.getUint32(28, true)).toBe(48000 * 4);
    expect(v.getUint16(32, true)).toBe(4);
  });
});

describe('peaks', () => {
  it('takes the extremes of each column, not the average', () => {
    // A single loud transient in a quiet column must survive as a peak.
    const p = peaks(s16(0, 0, 32767, 0, 0, 0, 0, 0), 2);
    expect(p.max[0]).toBeCloseTo(1, 2);
    expect(p.max[1]).toBe(0);
  });

  it('normalises to -1..1', () => {
    const p = peaks(s16(-32768, 32767), 1);
    expect(p.min[0]).toBeCloseTo(-1, 4);
    expect(p.max[0]).toBeCloseTo(1, 4);
  });

  it('reads the PCM as little-endian s16', () => {
    // 0x00 0x80 little-endian is -32768; big-endian would read 128.
    const p = peaks(new Uint8Array([0x00, 0x80]), 1);
    expect(p.min[0]).toBeCloseTo(-1, 4);
  });

  it('returns one pair per column whatever the input length', () => {
    expect(peaks(s16(...Array(1000).fill(100)), 64).min).toHaveLength(64);
    expect(peaks(s16(1, 2, 3), 64).max).toHaveLength(64);
  });

  it('gives every column at least one frame, so a short sample is not a gap', () => {
    // Three frames across 64 columns: each column still reads a real sample.
    const p = peaks(s16(30000, 30000, 30000), 64);
    expect(Array.from(p.max).every((v) => v > 0.9)).toBe(true);
  });

  it('reports no frames rather than throwing on empty input', () => {
    const p = peaks(new Uint8Array(0), 32);
    expect(p.frames).toBe(0);
    expect(Array.from(p.max)).toEqual(new Array(32).fill(0));
  });

  it('counts frames as two bytes each, ignoring an odd trailing byte', () => {
    expect(peaks(new Uint8Array(9), 4).frames).toBe(4);
  });

  it('reads from a subarray without walking off into the parent buffer', () => {
    // A downloaded slot is very often a view into a larger buffer.
    const parent = s16(32767, 32767, 0, 0);
    const slice = parent.subarray(4); // the two zero frames
    expect(peaks(slice, 1).max[0]).toBe(0);
  });
});
