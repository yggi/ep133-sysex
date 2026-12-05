// Lifted from yggi/KO-Multitool src/lib/device/__tests__/state.test.ts @ 8b4b49e
/**
 * The two directory documents, parsed. Both shapes are transcribed from the
 * fifth hardware run (EP-133, OS 2.5.1, 2026-08-31).
 */

import { describe, expect, it } from 'vitest';
import { parseActiveProject, parseStorage } from '../state.js';

const SOUNDS_DOC = {
  max_capacity: 62853120,
  free_space_in_bytes: 20050800,
  formats: [
    {
      type: 'pcm',
      formats: [
        {
          'samplerate.range': [1, 65535],
          'samplerate.native': 46875,
          channels: [1, 2],
          format: ['s16'],
        },
      ],
    },
  ],
};

describe('parseStorage', () => {
  it('derives used and fraction from capacity and free', () => {
    const s = parseStorage(SOUNDS_DOC);
    expect(s.capacity).toBe(62853120);
    expect(s.free).toBe(20050800);
    expect(s.used).toBe(42802320);
    expect(s.fraction).toBeCloseTo(0.681, 3);
  });

  it('reads the accepted-input contract out of the nested formats array', () => {
    const s = parseStorage(SOUNDS_DOC);
    // What the device ACCEPTS. Every slot observed is mono s16 at 46875; the
    // document says stereo is allowed on the way in.
    expect(s.channels).toEqual([1, 2]);
    expect(s.sampleRateRange).toEqual([1, 65535]);
    expect(s.nativeRate).toBe(46875);
  });

  it('yields nothing rather than a guess for a shape it does not recognise', () => {
    expect(parseStorage(null)).toEqual({});
    expect(parseStorage({ formats: 'pcm' }).channels).toBeUndefined();
    expect(parseStorage({ formats: [{ type: 'wav', formats: [{ channels: [9] }] }] }).channels)
      .toBeUndefined();
  });

  it('leaves used and fraction undefined when only one number arrived', () => {
    const s = parseStorage({ max_capacity: 62853120 });
    expect(s.capacity).toBe(62853120);
    expect(s.used).toBeUndefined();
    expect(s.fraction).toBeUndefined();
  });
});

describe('parseActiveProject', () => {
  it('resolves the node id the device reports to a project number', () => {
    // The unit under test was on project 08 during the fifth run.
    expect(parseActiveProject({ active: 10000 })).toEqual({ activeNode: 10000, activeProject: 8 });
    expect(parseActiveProject({ active: 3000 })).toEqual({ activeNode: 3000, activeProject: 1 });
    expect(parseActiveProject({ active: 11000 })).toEqual({ activeNode: 11000, activeProject: 9 });
  });

  it('keeps the raw node but names no project when the id matches none', () => {
    // Better a selector that does not move than one that jumps somewhere
    // arbitrary because we rounded an unfamiliar number.
    expect(parseActiveProject({ active: 3500 })).toEqual({ activeNode: 3500 });
    expect(parseActiveProject({ active: 12000 })).toEqual({ activeNode: 12000 });
  });

  it('returns nothing for a document without the field', () => {
    expect(parseActiveProject({})).toEqual({});
    expect(parseActiveProject(null)).toEqual({});
    expect(parseActiveProject({ active: 'project 8' })).toEqual({});
  });
});
