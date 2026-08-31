import { describe, expect, it } from 'vitest';
import { parseMessage } from '../frame.js';
import { fromHex, hex, parseDeviceInfo, parseListing, parseStat } from '../decode.js';
import {
  NODE,
  padFromLabel,
  padLabel,
  padNode,
  padNum,
  padNumToTarPos,
  projectNode,
  slotId,
  tarPos,
  tarPosToPadNum,
} from '../ids.js';
import * as fx from '../testing/fixtures.js';

const payloadOf = (msg: Uint8Array) => {
  const p = parseMessage(msg);
  if (p.kind !== 'te') throw new Error('not a TE message');
  return p.payload;
};

describe('device info', () => {
  it('decodes the captured GREET response to the full info string', () => {
    const info = parseDeviceInfo(payloadOf(fx.GREET_RESPONSE));
    expect(info.raw).toBe(fx.GREET_INFO_STRING);
    expect(info.product).toBe('EP-133');
    expect(info.osVersion).toBe('2.5.1');
    expect(info.sku).toBe('TE032AS001');
    expect(info.serial).toBe('XXXXXXXX'); // masked in the committed capture
  });
});

describe('directory listing', () => {
  it('decodes a full captured /sounds first page (21 entries)', () => {
    const { header, entries } = parseListing(payloadOf(fx.LIST_RESPONSE_HEAD));
    expect(hex(header)).toBe('00 00');
    expect(entries).toHaveLength(21);
    expect(entries[0]).toMatchObject({ node: 1, name: '001.pcm', size: 44824, isDir: false });
    expect(entries[1]).toMatchObject({ node: 2, name: '002.pcm', size: 43270, isDir: false });
    expect(entries[20]).toMatchObject({ node: 21, name: '021.pcm', isDir: false });
  });

  it('stops cleanly on a truncated entry rather than inventing one', () => {
    const full = payloadOf(fx.LIST_RESPONSE_HEAD);
    const clipped = full.slice(0, full.length - 4);
    const { entries, trailing } = parseListing(clipped);
    expect(entries).toHaveLength(20);
    expect(trailing.length).toBeGreaterThan(0);
  });
});

describe('stat', () => {
  it('decodes the captured STAT of project 1', () => {
    const s = parseStat(payloadOf(fx.STAT_PROJECT1_RESPONSE));
    expect(s).toMatchObject({ node: 3000, parent: 2000, name: '01', isDir: true, size: 0 });
  });
});

describe('ids', () => {
  it('knows the well-known nodes', () => {
    expect(NODE.SOUNDS).toBe(1000);
    expect(projectNode(1)).toBe(3000);
    expect(projectNode(6)).toBe(8000);
  });

  it('computes pad nodes', () => {
    expect(padNode(1, 'A', padNum(1))).toBe(3201);
    expect(padNode(1, 'D', padNum(12))).toBe(3512);
    expect(padNode(3, 'C', padNum(2))).toBe(5402);
  });

  it('maps pads to their printed labels', () => {
    expect(padLabel(padNum(1))).toBe('7');
    expect(padLabel(padNum(10))).toBe('.');
    expect(padFromLabel('.')).toBe(10);
    expect(padFromLabel('enter')).toBe(12);
  });

  it('inverts rows between pad and TAR conventions, and is self-inverse', () => {
    expect(padNumToTarPos(padNum(10))).toBe(1); // bottom-left "." is TAR p01
    expect(padNumToTarPos(padNum(1))).toBe(10); // top-left "7" is TAR p10
    for (let n = 1; n <= 12; n++) {
      expect(tarPosToPadNum(padNumToTarPos(padNum(n)))).toBe(n);
      expect(padNumToTarPos(tarPosToPadNum(tarPos(n)))).toBe(n);
    }
  });

  it('refuses out-of-range ids', () => {
    expect(() => slotId(0)).toThrow(RangeError);
    expect(() => slotId(1000)).toThrow(RangeError);
    expect(() => projectNode(10)).toThrow(RangeError);
  });
});

describe('hex helpers', () => {
  it('round-trips', () => {
    expect(hex(fromHex('f0 00 20 76'))).toBe('F0 00 20 76');
    expect(Array.from(fromHex('F0,00;20'))).toEqual([0xf0, 0x00, 0x20]);
    expect(hex(fromHex(''))).toBe('');
  });

  it('truncates long dumps with a count', () => {
    expect(hex(new Uint8Array(10), 3)).toBe('00 00 00 … (+7 bytes)');
  });
});
