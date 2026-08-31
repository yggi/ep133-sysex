import { describe, expect, it } from 'vitest';
import { parseMessage } from '../frame.js';
import { parseListing } from '../decode.js';
import * as fx from '../testing/fixtures.js';

describe('sparse slot listing (real OS 2.5.1 capture)', () => {
  it('decodes the final page of a 340-sample device', () => {
    const p = parseMessage(fx.LIST_PAGE_16_SPARSE);
    expect(p.kind).toBe('te');
    if (p.kind !== 'te') return;
    const l = parseListing(p.payload);
    expect(Array.from(l.header)).toEqual([0x00, 0x10]);
    expect(l.entries.map((e) => e.node)).toEqual([721, 722, 723, 724]);
    expect(l.entries.map((e) => e.name)).toEqual(['721.pcm', '722.pcm', '723.pcm', '724.pcm']);
    expect(l.entries.every((e) => !e.isDir)).toBe(true);
  });

  it('shows ids far beyond the sample count — no dense assumption survives', () => {
    const p = parseMessage(fx.LIST_PAGE_16_SPARSE);
    if (p.kind !== 'te') throw new Error('bad fixture');
    const l = parseListing(p.payload);
    expect(Math.max(...l.entries.map((e) => e.node))).toBeGreaterThan(340);
  });
});
