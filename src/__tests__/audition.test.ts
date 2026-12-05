// Lifted from yggi/KO-Multitool src/lib/device/__tests__/audition.test.ts @ 8b4b49e
/**
 * `regionFor` is the only thing standing between a trim value and an
 * unbounded NOR read: PLAYBACK accepts offsets the file layer rejects, so
 * every region has to be inside the file before it is sent. These tests are
 * about that, not about arithmetic.
 */

import { describe, expect, it } from 'vitest';
import { regionFor } from '../audition.js';

// Slot 1 from the hardware runs: 44824 bytes, 22412 frames.
const SIZE = 44824;

describe('regionFor', () => {
  it('plays the whole file when there are no trim points', () => {
    expect(regionFor(SIZE)).toEqual({ offset: 0, length: SIZE });
  });

  it('converts frame trim points to a byte region', () => {
    expect(regionFor(SIZE, 1000, 5000)).toEqual({ offset: 2000, length: 8000 });
  });

  it('treats a full-length end as the whole file, since that is the default', () => {
    expect(regionFor(SIZE, 0, 22412)).toEqual({ offset: 0, length: SIZE });
  });

  it('clamps an end past the file instead of trusting it', () => {
    // PLAYBACK would accept this and read NOR past the sample.
    expect(regionFor(SIZE, 0, 999999)).toEqual({ offset: 0, length: SIZE });
  });

  it('clamps an offset past the file to the end, yielding silence not garbage', () => {
    expect(regionFor(SIZE, 999999, 1000000)).toEqual({ offset: SIZE, length: 0 });
  });

  it('never produces a negative length from inverted trim points', () => {
    const r = regionFor(SIZE, 5000, 1000);
    expect(r.length).toBe(0);
    expect(r.offset).toBe(10000);
  });

  it('refuses to read anything out of a zero-length slot', () => {
    expect(regionFor(0, 0, 22412)).toEqual({ offset: 0, length: 0 });
  });

  it('ignores a negative start rather than sending it as a huge unsigned offset', () => {
    // filePlayback coerces with >>> 0, so -1 would go out as 0xFFFFFFFF — the
    // exact value the read-path audit found PLAYBACK accepts without checking.
    expect(regionFor(SIZE, -1, 1000)).toEqual({ offset: 0, length: 2000 });
  });
});
