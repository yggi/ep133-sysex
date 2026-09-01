/**
 * The two directory documents, parsed. Both shapes are transcribed from the
 * fifth hardware run (EP-133, OS 2.5.1, 2026-08-31).
 */

import { describe, expect, it } from 'vitest';
import { parseActiveGroup, parseActiveProject, parseStorage, readDeviceState } from '../device.js';
import { Session } from '../session.js';
import { PcmDevice } from '../testing/pcm-device.js';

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

describe('readDeviceState', () => {
  /** The two documents as the fifth hardware run returned them. */
  const documents = {
    1000: JSON.stringify(SOUNDS_DOC),
    2000: '{"active":10000}',
  };

  it('reads GREET and both documents in one pass', async () => {
    const state = await readDeviceState(
      new Session(new PcmDevice(new Uint8Array(64), { documents })),
    );

    expect(state.info?.osVersion).toBe('2.5.1');
    expect(state.storage.used).toBe(42802320);
    expect(state.storage.channels).toEqual([1, 2]);
    expect(state.activeProject).toBe(8);
    expect(state.note).toBeUndefined();
  });

  it('still returns a usable state when a document is missing, and says which', async () => {
    const state = await readDeviceState(
      new Session(new PcmDevice(new Uint8Array(64), { documents: { 2000: '{"active":3000}' } })),
    );

    expect(state.activeProject).toBe(1);
    expect(state.storage).toEqual({});
    expect(state.note).toMatch(/\/sounds:/);
    expect(state.note).not.toMatch(/\/projects:/);
  });

  it('says the device could not be identified when GREET does not answer', async () => {
    const state = await readDeviceState(
      new Session(new PcmDevice(new Uint8Array(64), { documents, faults: { noGreet: true } })),
    );

    expect(state.info).toBeUndefined();
    expect(state.note).toMatch(/GREET did not answer/);
    // The rest still arrived, so the caller is not left with nothing.
    expect(state.activeProject).toBe(8);
  }, 10000);
});

describe('parseActiveGroup', () => {
  it('resolves a group node id to its letter, relative to its project', () => {
    // The device was switched to group C during the sixth hardware run and
    // project 08's groups document reported 10400.
    expect(parseActiveGroup({ active: 10400 }, 8)).toEqual({ activeGroupNode: 10400, activeGroup: 'C' });
    expect(parseActiveGroup({ active: 3200 }, 1)).toEqual({ activeGroupNode: 3200, activeGroup: 'A' });
    expect(parseActiveGroup({ active: 3500 }, 1)).toEqual({ activeGroupNode: 3500, activeGroup: 'D' });
  });

  it('reads 0 as no active group, which is what an unused project reports', () => {
    expect(parseActiveGroup({ active: 0 }, 1)).toEqual({});
  });

  it('keeps the raw node but names no group when it belongs to another project', () => {
    // 10400 is group C of project 08, not of project 01. Resolving it anyway
    // would report a group the device is not on.
    expect(parseActiveGroup({ active: 10400 }, 1)).toEqual({ activeGroupNode: 10400 });
  });

  it('returns nothing for a document without the field', () => {
    expect(parseActiveGroup({}, 1)).toEqual({});
    expect(parseActiveGroup(null, 1)).toEqual({});
  });
});
