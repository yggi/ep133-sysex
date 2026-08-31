import { describe, expect, it } from 'vitest';
import { Cmd, SysexAssembler, buildRequest, parseMessage, universalInquiry } from '../frame.js';
import { greet, list, stat, fileInit } from '../commands.js';
import { NODE, projectNode } from '../ids.js';
import { hex } from '../decode.js';
import * as fx from '../testing/fixtures.js';

const eq = (a: Uint8Array, b: Uint8Array) => expect(hex(a)).toBe(hex(b));

describe('request framing', () => {
  it('reproduces the captured GREET request byte for byte', () => {
    // b6 0x77 = IS_REQUEST | HAS_ID | (id >> 7); b7 0x14 => id = (0x37 & 0x1F) << 7 | 0x14
    const id = ((0x77 & 0x1f) << 7) | 0x14;
    eq(greet(id).bytes, fx.GREET_REQUEST);
  });

  it('reproduces the captured LIST request, exercising the encoder', () => {
    const id = ((0x77 & 0x1f) << 7) | 0x1d;
    eq(list(id, NODE.SOUNDS).bytes, fx.LIST_REQUEST);
  });

  it('reproduces the captured STAT request', () => {
    const id = ((0x77 & 0x1f) << 7) | 0x1c;
    eq(stat(id, projectNode(1)).bytes, fx.STAT_REQUEST);
  });

  it('reproduces the captured session init pair', () => {
    eq(greet(((0x61 & 0x1f) << 7) | 0x17).bytes, fx.INIT_PAIR[0]);
    eq(fileInit(((0x61 & 0x1f) << 7) | 0x18).bytes, fx.INIT_PAIR[1]);
  });

  it('emits the universal inquiry unchanged', () => {
    eq(universalInquiry(), fx.UNIVERSAL_INQUIRY);
  });

  it('rejects request ids beyond 12 bits', () => {
    expect(() => buildRequest({ requestId: 0x1000, cmd: Cmd.GREET })).toThrow(RangeError);
  });
});

describe('response parsing', () => {
  it('reads the request id back out of a response with the request bit cleared', () => {
    const parsed = parseMessage(fx.GREET_RESPONSE);
    expect(parsed.kind).toBe('te');
    if (parsed.kind !== 'te') return;
    expect(parsed.isRequest).toBe(false);
    expect(parsed.requestId).toBe(((0x37 & 0x1f) << 7) | 0x14);
    expect(parsed.cmd).toBe(Cmd.GREET);
    expect(parsed.status).toBe(0x00);
  });

  it('correlates a response to its request by id', () => {
    const id = ((0x77 & 0x1f) << 7) | 0x14;
    const req = parseMessage(greet(id).bytes);
    const res = parseMessage(fx.GREET_RESPONSE);
    expect(req.kind === 'te' && res.kind === 'te' && req.requestId === res.requestId).toBe(true);
  });

  it('recognises a universal inquiry response', () => {
    expect(parseMessage(fx.UNIVERSAL_INQUIRY_RESPONSE).kind).toBe('universal');
  });

  it('does not mistake foreign sysex for TE traffic', () => {
    const other = Uint8Array.from([0xf0, 0x43, 0x10, 0x00, 0xf7]);
    expect(parseMessage(other).kind).toBe('unknown');
  });
});

describe('SysexAssembler', () => {
  it('passes through whole messages', () => {
    const a = new SysexAssembler();
    expect(a.push(fx.GREET_REQUEST)).toHaveLength(1);
    expect(a.pending).toBe(0);
  });

  it('rejoins a message split across delivery events', () => {
    const a = new SysexAssembler();
    const cut = 5;
    expect(a.push(fx.GREET_RESPONSE.slice(0, cut))).toHaveLength(0);
    expect(a.pending).toBe(cut);
    const done = a.push(fx.GREET_RESPONSE.slice(cut));
    expect(done).toHaveLength(1);
    eq(done[0], fx.GREET_RESPONSE);
  });

  it('separates two messages arriving in one event', () => {
    const a = new SysexAssembler();
    const joined = new Uint8Array(fx.GREET_REQUEST.length + fx.STAT_REQUEST.length);
    joined.set(fx.GREET_REQUEST, 0);
    joined.set(fx.STAT_REQUEST, fx.GREET_REQUEST.length);
    expect(a.push(joined)).toHaveLength(2);
  });
});
