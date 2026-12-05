// Lifted from yggi/KO-Multitool src/lib/device/__tests__/download.test.ts @ 8b4b49e
/**
 * A byte-exact round trip is the acceptance test for a download. Everything
 * else here is a way the transfer can end early — and the rule is the same for
 * all of them: a file that did not finish is never reported as one that did.
 */

import { describe, expect, it } from 'vitest';
import { Session, type Transport } from '../session.js';
import { downloadSlot } from '../download.js';
import { PcmDevice } from '../testing/pcm-device.js';

/** 44,824 bytes, the size of slot 1 on the unit these runs came from. */
const FILE = Uint8Array.from({ length: 44824 }, (_, i) => (i * 37) & 0xff);

const run = (device: Transport, opts = {}) => downloadSlot(new Session(device), 1, { timeoutMs: 200, ...opts });

describe('downloadSlot', () => {
  it('round-trips a file byte for byte', async () => {
    const out = await run(new PcmDevice(FILE));
    expect(out.complete).toBe(true);
    expect(out.note).toBeUndefined();
    expect(out.bytes.length).toBe(FILE.length);
    expect(Array.from(out.bytes)).toEqual(Array.from(FILE));
  });

  it('reports the page count and the filename the device gave', async () => {
    const out = await run(new PcmDevice(FILE));
    expect(out.pages).toBe(Math.ceil(FILE.length / 324));
    expect(out.name).toBe('001.pcm');
    expect(out.expected).toBe(FILE.length);
  });

  it('resumes from an offset, taking `remaining` at face value', async () => {
    // GET_INIT has already subtracted; subtracting again reads half a file.
    const from = 10_000;
    const out = await run(new PcmDevice(FILE), { from });
    expect(out.complete).toBe(true);
    expect(out.expected).toBe(FILE.length - from);
    expect(Array.from(out.bytes)).toEqual(Array.from(FILE.subarray(from)));
  });

  it('treats an offset at the end as a clean empty read, not a failure', async () => {
    const out = await run(new PcmDevice(FILE), { from: FILE.length });
    expect(out.complete).toBe(true);
    expect(out.bytes.length).toBe(0);
    expect(out.note).toBeUndefined();
  });

  it('reports an early EOF instead of a finished file', async () => {
    const out = await run(new PcmDevice(FILE, 324, { eofAfter: 3 }));
    expect(out.complete).toBe(false);
    expect(out.bytes.length).toBe(3 * 324);
    expect(out.note).toMatch(/EOF at 972 of 44824/);
  });

  it('catches a page-echo desync rather than concatenating the wrong bytes', async () => {
    const out = await run(new PcmDevice(FILE, 324, { desyncAt: 5 }));
    expect(out.complete).toBe(false);
    expect(out.note).toMatch(/asked for page 5 and the device answered 6/);
    // Only the pages that echoed correctly were kept.
    expect(out.bytes.length).toBe(5 * 324);
  });

  it('stops and says so when a page never answers', async () => {
    const out = await run(new PcmDevice(FILE, 324, { silentAt: 2 }));
    expect(out.complete).toBe(false);
    expect(out.note).toMatch(/page 2 timed out/);
  }, 10000);

  it('passes the open failure through in its own words', async () => {
    const out = await run(new PcmDevice(FILE, 324, { refuseOpen: 'invalid offset' }));
    expect(out.complete).toBe(false);
    expect(out.note).toMatch(/GET_INIT refused: invalid offset/);
    expect(out.bytes.length).toBe(0);
  });

  it('keeps what an aborted transfer collected, and says how much', async () => {
    const signal = { aborted: false };
    const out = await run(new PcmDevice(FILE), {
      signal,
      onProgress: (p: { pages: number }) => {
        if (p.pages >= 4) signal.aborted = true;
      },
    });
    expect(out.complete).toBe(false);
    expect(out.bytes.length).toBe(4 * 324);
    expect(out.note).toMatch(/stopped after 1296 of 44824/);
    expect(Array.from(out.bytes)).toEqual(Array.from(FILE.subarray(0, 4 * 324)));
  });

  it('trims a final page that overruns the expected length', async () => {
    // 1000 bytes in 324-byte pages: the fourth page would end at 1296.
    const short = FILE.subarray(0, 1000);
    const out = await run(new PcmDevice(short));
    expect(out.complete).toBe(true);
    expect(out.bytes.length).toBe(1000);
    expect(Array.from(out.bytes)).toEqual(Array.from(short));
  });

  it('reports progress up to the total and never past it', async () => {
    const seen: { bytes: number; total: number }[] = [];
    await run(new PcmDevice(FILE.subarray(0, 1000)), {
      onProgress: (p: { bytes: number; total: number }) => seen.push({ ...p }),
    });
    expect(seen.at(-1)).toEqual({ bytes: 1000, total: 1000, pages: 4 });
    expect(seen.every((p) => p.bytes <= p.total)).toBe(true);
  });

  it('handles a device that pages differently from the one we measured', async () => {
    // 324 bytes is what this firmware returns; nothing depends on it.
    const out = await run(new PcmDevice(FILE, 64));
    expect(out.complete).toBe(true);
    expect(Array.from(out.bytes)).toEqual(Array.from(FILE));
  });
});
