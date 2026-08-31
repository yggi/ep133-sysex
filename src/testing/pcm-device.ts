/**
 * A fake device holding one audio file.
 *
 * `FakeDevice` replays captured responses and answers every GET_DATA with EOF,
 * which is enough to exercise the ladder and nothing like enough to exercise a
 * transfer. This one serves an actual file, the way the captures say the
 * hardware does: `GET_INIT` answers with the bytes REMAINING from the requested
 * offset — the field a client gets wrong by subtracting the offset a second
 * time — and `GET_DATA` returns a 2-byte page echo plus up to `pageSize` bytes,
 * with an empty data section for EOF.
 *
 * The fault modes are here because a download loop is mostly made of the ways a
 * transfer ends early, and a consumer cannot test its own handling of them
 * against hardware that behaves correctly.
 */

import { Cmd, parseMessage } from '../frame.js';
import { pack7 } from '../packing.js';
import type { Transport } from '../session.js';
import { GREET_RESPONSE } from './fixtures.js';

/** Rewrite a captured response so its request id matches what we just sent. */
function retarget(response: Uint8Array, requestId: number): Uint8Array {
  const out = response.slice();
  out[6] = 0x20 | ((requestId >> 7) & 0x1f);
  out[7] = requestId & 0x7f;
  return out;
}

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
  /** Do not answer GREET, as a device that is present but not talking yet. */
  noGreet?: boolean;
}

export interface PcmDeviceOptions {
  pageSize?: number;
  faults?: Faults;
  /**
   * Metadata documents by node id, served as single-page JSON. A node that is
   * not listed answers "invalid id", which is what the hardware does.
   */
  documents?: Record<number, string>;
}

export class PcmDevice implements Transport {
  private listeners = new Set<(b: Uint8Array) => void>();
  private offset = 0;

  private pageSize: number;
  private faults: Faults;
  private documents: Record<number, string>;

  constructor(
    private file: Uint8Array,
    pageSize: number | PcmDeviceOptions = 324,
    faults: Faults = {},
  ) {
    const opts = typeof pageSize === 'number' ? { pageSize, faults } : pageSize;
    this.pageSize = opts.pageSize ?? 324;
    this.faults = opts.faults ?? {};
    this.documents = opts.documents ?? {};
  }

  send(bytes: Uint8Array) {
    const parsed = parseMessage(bytes);
    if (parsed.kind !== 'te') return;

    if (parsed.cmd === Cmd.GREET) {
      if (this.faults.noGreet) return;
      const hello = retarget(GREET_RESPONSE, parsed.requestId);
      queueMicrotask(() => {
        for (const cb of this.listeners) cb(hello);
      });
      return;
    }
    if (parsed.cmd !== Cmd.FILE) return;
    const p = parsed.payload;
    let out: Uint8Array | null = null;

    if (p[0] === 0x01) {
      out = reply(parsed.requestId, 0x00, new Uint8Array(0));
    } else if (p[0] === 0x07 && p[1] === 0x02) {
      const node = (p[2] << 8) | p[3];
      const page = (p[4] << 8) | p[5];
      const doc = this.documents[node];
      out =
        doc === undefined
          ? reply(parsed.requestId, 0x01, ascii('invalid id'))
          : reply(
              parsed.requestId,
              0x00,
              Uint8Array.from([
                (page >> 8) & 0xff, page & 0xff,
                ...ascii(page === 0 ? doc + '\0' : ''),
              ]),
            );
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
