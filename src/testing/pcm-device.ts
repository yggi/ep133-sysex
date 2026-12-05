// Lifted from yggi/KO-Multitool src/lib/device/__tests__/pcm-device.ts @ 8b4b49e
/**
 * A fake device holding one audio file, for `downloadSlot`'s tests and a
 * consumer's (KO-Multitool's probe rung).
 *
 * `FakeDevice` answers every `GET_DATA` with EOF; this one serves real pages.
 *
 * It pages the way the captures say the hardware does: `GET_INIT` answers with
 * the bytes REMAINING from the requested offset — the field a client gets wrong
 * by subtracting the offset a second time — and `GET_DATA` returns a 2-byte
 * page echo plus up to `pageSize` bytes, with an empty data section for EOF.
 */

import { Cmd, parseMessage } from '../frame.js';
import { pack7 } from '../packing.js';
import type { Transport } from '../session.js';

export function reply(requestId: number, status: number, raw: Uint8Array): Uint8Array {
  const packed = pack7(raw);
  const out = new Uint8Array(10 + packed.length + 1);
  out.set([0xf0, 0x00, 0x20, 0x76, 0x33, 0x40], 0);
  out[6] = 0x20 | ((requestId >> 7) & 0x1f);
  out[7] = requestId & 0x7f;
  out[8] = Cmd.FILE;
  out[9] = status;
  out.set(packed, 10);
  out[out.length - 1] = 0xf7;
  return out;
}

export const ascii = (t: string) => Uint8Array.from(t, (c) => c.charCodeAt(0));

export interface Faults {
  /** Stop serving data after this many pages, answering EOF. */
  eofAfter?: number;
  /** Echo the wrong page number from this page on. */
  desyncAt?: number;
  /** Never answer a GET_DATA for this page. */
  silentAt?: number;
  /** Refuse the open with this error string. */
  refuseOpen?: string;
  /**
   * Serve a different file whenever the open offset is non-zero. Models the
   * firmware bug the resume check exists to catch: a device that accepts the
   * offset, reports a plausible length, and returns the wrong bytes.
   */
  corruptResume?: boolean;
  /** Report this many remaining bytes on a non-zero offset, whatever is true. */
  lieAboutRemaining?: number;
}

export class PcmDevice implements Transport {
  private listeners = new Set<(b: Uint8Array) => void>();
  private offset = 0;

  constructor(
    private file: Uint8Array,
    private pageSize = 324,
    private faults: Faults = {},
  ) {}

  send(bytes: Uint8Array) {
    const parsed = parseMessage(bytes);
    if (parsed.kind !== 'te' || parsed.cmd !== Cmd.FILE) return;
    const p = parsed.payload;
    let out: Uint8Array | null = null;

    if (p[0] === 0x01) {
      out = reply(parsed.requestId, 0x00, new Uint8Array(0));
    } else if (p[0] === 0x0b) {
      // STAT: node, parent, flags, size, name.
      const node = (p[1] << 8) | p[2];
      const size = this.file.length;
      out = reply(
        parsed.requestId,
        0x00,
        Uint8Array.from([
          (node >> 8) & 0xff, node & 0xff,
          0x03, 0xe8,
          0x1d,
          (size >>> 24) & 0xff, (size >>> 16) & 0xff, (size >>> 8) & 0xff, size & 0xff,
          ...ascii('001.pcm'), 0x00,
        ]),
      );
    } else if (p[0] === 0x03 && p[1] === 0x00) {
      if (this.faults.refuseOpen) {
        out = reply(parsed.requestId, 0x01, ascii(this.faults.refuseOpen));
      } else {
        this.offset = (p[4] << 24) | (p[5] << 16) | (p[6] << 8) | p[7];
        const truth = Math.max(0, this.file.length - this.offset);
        const remaining =
          this.offset && this.faults.lieAboutRemaining !== undefined
            ? this.faults.lieAboutRemaining
            : truth;
        out = reply(
          parsed.requestId,
          0x00,
          Uint8Array.from([
            0x00, 0x01, 0x1d,
            (remaining >>> 24) & 0xff, (remaining >>> 16) & 0xff,
            (remaining >>> 8) & 0xff, remaining & 0xff,
            ...ascii('001.pcm'), 0x00,
          ]),
        );
      }
    } else if (p[0] === 0x03 && p[1] === 0x01) {
      const page = (p[2] << 8) | p[3];
      if (this.faults.silentAt === page) return;
      const eof = this.faults.eofAfter !== undefined && page >= this.faults.eofAfter;
      const start = this.offset + page * this.pageSize;
      let chunk = eof ? new Uint8Array(0) : this.file.subarray(start, start + this.pageSize);
      if (!eof && this.faults.corruptResume && this.offset) {
        chunk = chunk.map((b) => b ^ 0xff);
      }
      const echo = this.faults.desyncAt !== undefined && page >= this.faults.desyncAt ? page + 1 : page;
      out = reply(parsed.requestId, 0x00, Uint8Array.from([(echo >> 8) & 0xff, echo & 0xff, ...chunk]));
    }

    if (!out) return;
    const msg = out;
    queueMicrotask(() => {
      for (const cb of this.listeners) cb(msg);
    });
  }

  onMessage(cb: (b: Uint8Array) => void) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }
}
