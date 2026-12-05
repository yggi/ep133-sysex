/**
 * The modules moved from KO-Multitool (yggi/ep133-sysex#4), end to end against
 * the package's own fake devices: a full slot downloaded and its WAV's header
 * checked, the device state read, and an audition's bytes on the wire.
 */

import { describe, expect, it } from 'vitest';
import { audition, regionFor, stopAudition } from '../audition.js';
import { filePlayback } from '../commands.js';
import { downloadSlot } from '../download.js';
import { nodeId } from '../ids.js';
import { Session } from '../session.js';
import { readDeviceState } from '../state.js';
import { FakeDevice } from '../testing/fake-device.js';
import { PcmDevice } from '../testing/pcm-device.js';
import { NATIVE_RATE, toWav } from '../wav.js';

const text = (b: Uint8Array, at: number, len: number) => String.fromCharCode(...b.subarray(at, at + len));

describe('a slot to a .wav', () => {
  it('downloads a full slot from the fake device and wraps it in a canonical header', async () => {
    // 44,824 bytes, the size of slot 1 on the unit the hardware runs came from.
    const file = Uint8Array.from({ length: 44824 }, (_, i) => (i * 37) & 0xff);
    const slot = await downloadSlot(new Session(new PcmDevice(file)), 1, { timeoutMs: 200 });
    expect(slot.complete).toBe(true);

    const wav = toWav(slot.bytes);
    const view = new DataView(wav.buffer);
    expect(wav.length).toBe(44 + file.length);
    expect(text(wav, 0, 4)).toBe('RIFF');
    expect(view.getUint32(4, true)).toBe(36 + file.length);
    expect(text(wav, 8, 8)).toBe('WAVEfmt ');
    expect(view.getUint16(20, true)).toBe(1);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(NATIVE_RATE);
    expect(view.getUint16(34, true)).toBe(16);
    expect(text(wav, 36, 4)).toBe('data');
    expect(view.getUint32(40, true)).toBe(file.length);
    expect(Array.from(wav.subarray(44))).toEqual(Array.from(file));
  });
});

describe('readDeviceState', () => {
  it('reads the device, its storage and its active project from the fake device', async () => {
    // The fake serves one document for every node: here both directory documents' fields at once.
    const doc = JSON.stringify({
      max_capacity: 62853120,
      free_space_in_bytes: 20050800,
      formats: [{ type: 'pcm', formats: [{ 'samplerate.native': 46875, channels: [1, 2] }] }],
      active: 10000,
    });
    const state = await readDeviceState(new Session(new FakeDevice({ metadataDoc: doc })));
    expect(state.note).toBeUndefined();
    expect(state.info?.osVersion).toBeDefined();
    expect(state.storage.used).toBe(42802320);
    expect(state.storage.nativeRate).toBe(46875);
    expect(state.activeProject).toBe(8);
  });

  it('says which document it could not read', async () => {
    const state = await readDeviceState(new Session(new FakeDevice({ metadataDoc: 'not json' })));
    expect(state.storage).toEqual({});
    expect(state.note).toMatch(/\/sounds/);
  });
});

describe('audition', () => {
  it('sends PLAYBACK START for the clamped region and reports the device accepted it', async () => {
    const device = new FakeDevice();
    const session = new Session(device);
    const region = regionFor(44824, 0, 999999);
    expect(await audition(session, 1, region)).toBe(true);
    const sent = device.sent.at(-1)!;
    const expected = filePlayback(0, nodeId(1), 1, 0, 44824).bytes;
    // The request id (bytes 6 and 7) is the session's; everything else is the builder's.
    expect(Array.from(sent.subarray(8))).toEqual(Array.from(expected.subarray(8)));
  });

  it('stops with PLAYBACK STOP', async () => {
    const device = new FakeDevice();
    await stopAudition(new Session(device), 1);
    const sent = device.sent.at(-1)!;
    const expected = filePlayback(0, nodeId(1), 2, 0, 0).bytes;
    expect(Array.from(sent.subarray(8))).toEqual(Array.from(expected.subarray(8)));
  });
});
