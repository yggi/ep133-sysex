import { describe, expect, it } from 'vitest';
import {
  enumerate,
  estimateSeconds,
  firstFreeSlot,
  formatBytes,
  formatRanges,
  framesFromBytes,
  bytesFromFrames,
  summarizeRanges,
} from '../paging.js';
import { NODE } from '../ids.js';
import { Session } from '../session.js';
import { FakeDevice } from '../testing/fake-device.js';

describe('enumerate', () => {
  it('walks every page of a directory larger than one response', async () => {
    const session = new Session(new FakeDevice());
    const e = await enumerate(session, NODE.SOUNDS);

    expect(e.entries).toHaveLength(34);
    expect(e.paginationConfirmed).toBe(true);
    expect(e.pages.map((p) => p.count)).toEqual([21, 13]);
    expect(e.pages.map((p) => p.page)).toEqual([0, 1]);
    expect(e.stoppedBecause).toBe('short-page');
    expect(e.entries[0].name).toBe('001.pcm');
    expect(e.entries[33].name).toBe('034.pcm');
  });

  it('stops and says so when the page bytes turn out to do nothing', async () => {
    const session = new Session(new FakeDevice({ ignoreOffset: true }));
    const e = await enumerate(session, NODE.SOUNDS);

    expect(e.paginationConfirmed).toBe(false);
    expect(e.stoppedBecause).toBe('no-progress');
    expect(e.entries).toHaveLength(21);
    expect(e.note).toMatch(/not advancing/);
  });

  it('never loops forever', async () => {
    const session = new Session(new FakeDevice({ ignoreOffset: true }));
    const e = await enumerate(session, NODE.SOUNDS, { maxPages: 3 });
    expect(e.pages.length).toBeLessThanOrEqual(3);
  });
});

describe('formatting', () => {
  it('scales byte counts', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(44824)).toBe('43.8 kB');
    expect(formatBytes(6285312)).toBe('5.99 MB');
  });

  it('estimates duration at the native rate', () => {
    expect(estimateSeconds(46875 * 2)).toBeCloseTo(1, 5);
    expect(estimateSeconds(44824)).toBeCloseTo(0.478, 3);
  });
});

describe('sparse slot space', () => {
  // The real device: 340 samples, ids to 724, in banks.
  const banks: [number, number][] = [
    [1, 50], [100, 147], [200, 253], [300, 359], [400, 460], [500, 560], [700, 700], [720, 724],
  ];
  const entries = banks.flatMap(([a, b]) =>
    Array.from({ length: b - a + 1 }, (_, i) => ({ node: a + i })),
  );

  it('matches the observed device inventory', () => {
    expect(entries).toHaveLength(340);
    expect(formatRanges(summarizeRanges(entries))).toBe(
      '1-50, 100-147, 200-253, 300-359, 400-460, 500-560, 700, 720-724',
    );
  });

  it('finds a free slot in a gap, not past the end', () => {
    expect(firstFreeSlot(entries)).toBe(51);
    expect(firstFreeSlot(entries, 100)).toBe(148);
    expect(firstFreeSlot(entries, 700)).toBe(701);
  });

  it('returns null when the whole slot space is occupied', () => {
    const full = Array.from({ length: 999 }, (_, i) => ({ node: i + 1 }));
    expect(firstFreeSlot(full)).toBeNull();
  });

  it('collapses a dense run into one range', () => {
    expect(formatRanges(summarizeRanges([{ node: 3 }, { node: 1 }, { node: 2 }]))).toBe('1-3');
  });

  it('converts byte counts to frames as the device reports them', () => {
    // slot 1 on hardware: 44824 bytes, metadata sample.end 22412
    expect(framesFromBytes(44824)).toBe(22412);
  });
});

describe('bytesFromFrames', () => {
  it('is the inverse of framesFromBytes for whole frames', () => {
    expect(bytesFromFrames(22412)).toBe(44824);
    expect(framesFromBytes(bytesFromFrames(1234))).toBe(1234);
  });

  it('refuses to turn a negative frame count into a huge byte offset', () => {
    // filePlayback coerces its offset with >>> 0, so -1 would go out as
    // 0xFFFFFFFF — the one value the read-path audit found PLAYBACK accepts
    // without any bounds check at all.
    expect(bytesFromFrames(-1)).toBe(0);
  });

  it('truncates a fractional frame rather than emitting an odd byte offset', () => {
    expect(bytesFromFrames(10.9)).toBe(20);
  });
});
