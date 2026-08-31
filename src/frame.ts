/**
 * SysEx framing for the EP-133 K.O. II.
 *
 *   F0 00 20 76 33 40 <b6> <b7> <cmd> [status] <packed7 payload> F7
 *      └── TE mfg ──┘ └ EP-133 ┘
 *
 * b6/b7 are NOT an opcode. They are:
 *   b6 = BIT_IS_REQUEST(0x40) | BIT_HAS_REQUEST_ID(0x20) | (requestId >> 7 & 0x1F)
 *   b7 = requestId & 0x7F
 * i.e. a 12-bit request id. This is why responses appear to echo the
 * "opcode minus 0x40" (0x77 -> 0x37, 0x7D -> 0x3D, 0x61 -> 0x21) and why
 * the device accepts any value there: it is correlation, not dispatch.
 * Dispatch is byte 8 (`cmd`) plus the op/sub-op inside the payload.
 *
 * Provenance: reconstructed from observed wire behavior — byte 6 is built as
 * `0x40 | 0x20 | (id >> 7 & 0x1F)` and byte 7 as `id & 0x7F`. Confirmed
 * byte-exactly against captures (see docs/protocol/framing.md).
 *
 * Responses carry one UNPACKED status byte before the packed payload
 * (0x00 = OK, 0x01 = error followed by an ASCII reason). Requests do not.
 * Verified by byte arithmetic on the 162-byte OS 2.5.1 GREET response: 9 header
 * bytes + 1 status + 151 packed (a 132-byte info string at stride 8) + F7 = 162
 * exactly. Stride 9 would close at 160, not 162.
 */

import { pack7, unpack7 } from './packing.js';

export const SOX = 0xf0;
export const EOX = 0xf7;
export const TE_MFG = Object.freeze([0x00, 0x20, 0x76]);
export const EP133_ID = 0x33;
export const TE_CONST = 0x40;

export const BIT_IS_REQUEST = 0x40;
export const BIT_HAS_REQUEST_ID = 0x20;

/** Top-level command byte (frame byte 8). */
export const Cmd = {
  GREET: 0x01,
  ECHO: 0x02,
  DFU: 0x03,
  FILE: 0x05,
  PRODUCT_SPECIFIC: 0x7f,
} as const;
export type CmdValue = (typeof Cmd)[keyof typeof Cmd];

/** FILE (0x05) operations — first raw payload byte. */
export const FileOp = {
  INIT: 0x01,
  PUT: 0x02,
  GET: 0x03,
  LIST: 0x04,
  PLAY: 0x05,
  DELETE: 0x06,
  METADATA: 0x07,
  STAT: 0x0b,
} as const;

export const Status = {
  OK: 0x00,
  ERROR: 0x01,
  COMMAND_NOT_FOUND: 0x02,
  BAD_REQUEST: 0x03,
} as const;

export const MAX_REQUEST_ID = 0xfff;

/**
 * Paged responses carry a 2-byte page header and at most 320 bytes of data.
 * Derived from two independent response types on OS 2.5.1: a metadata page
 * filled to exactly 322 raw bytes (379 on the wire), and a LIST page that
 * stopped at 317 because a 22nd 15-byte entry would have needed 332.
 */
export const PAGE_HEADER_BYTES = 2;
export const MAX_PAGE_DATA_BYTES = 320;
export const MAX_RAW_RESPONSE_BYTES = PAGE_HEADER_BYTES + MAX_PAGE_DATA_BYTES;

export interface Request {
  requestId: number;
  cmd: number;
  /** Raw (unpacked) payload. Empty for GREET. */
  payload?: Uint8Array;
}

export function buildRequest({ requestId, cmd, payload }: Request): Uint8Array {
  if (requestId < 0 || requestId > MAX_REQUEST_ID) {
    throw new RangeError(`requestId ${requestId} out of 12-bit range`);
  }
  const body = payload && payload.length ? pack7(payload) : new Uint8Array(0);
  const out = new Uint8Array(9 + body.length + 1);
  out[0] = SOX;
  out[1] = TE_MFG[0];
  out[2] = TE_MFG[1];
  out[3] = TE_MFG[2];
  out[4] = EP133_ID;
  out[5] = TE_CONST;
  out[6] = BIT_IS_REQUEST | BIT_HAS_REQUEST_ID | ((requestId >> 7) & 0x1f);
  out[7] = requestId & 0x7f;
  out[8] = cmd;
  out.set(body, 9);
  out[out.length - 1] = EOX;
  return out;
}

/** Universal MIDI device inquiry. Not TE-specific, no packing involved. */
export function universalInquiry(): Uint8Array {
  return Uint8Array.from([0xf0, 0x7e, 0x7f, 0x06, 0x01, 0xf7]);
}

export type ParsedMessage =
  | { kind: 'te'; isRequest: boolean; requestId: number; cmd: number; status: number | null; payload: Uint8Array }
  | { kind: 'universal'; payload: Uint8Array }
  | { kind: 'unknown'; payload: Uint8Array };

export function parseMessage(bytes: Uint8Array): ParsedMessage {
  const isSysex = bytes.length >= 2 && bytes[0] === SOX && bytes[bytes.length - 1] === EOX;
  if (!isSysex) return { kind: 'unknown', payload: bytes };

  if (bytes[1] === 0x7e || bytes[1] === 0x7f) {
    return { kind: 'universal', payload: bytes.slice(1, -1) };
  }

  const isTE =
    bytes.length >= 10 &&
    bytes[1] === TE_MFG[0] &&
    bytes[2] === TE_MFG[1] &&
    bytes[3] === TE_MFG[2] &&
    bytes[4] === EP133_ID &&
    bytes[5] === TE_CONST;
  if (!isTE) return { kind: 'unknown', payload: bytes };

  const b6 = bytes[6];
  const isRequest = (b6 & BIT_IS_REQUEST) !== 0;
  const requestId = ((b6 & 0x1f) << 7) | (bytes[7] & 0x7f);
  const cmd = bytes[8];

  // Responses prefix the packed payload with one unpacked status byte.
  const bodyStart = isRequest ? 9 : 10;
  const status = isRequest ? null : (bytes[9] ?? Status.OK);
  const body = bytes.slice(bodyStart, -1);
  return { kind: 'te', isRequest, requestId, cmd, status, payload: unpack7(body) };
}

/** Split a byte stream into complete SysEx messages (F0 ... F7). */
export class SysexAssembler {
  private buf: number[] = [];

  push(chunk: Uint8Array): Uint8Array[] {
    const out: Uint8Array[] = [];
    for (const b of chunk) {
      if (b === SOX) this.buf = [b];
      else if (this.buf.length) {
        this.buf.push(b);
        if (b === EOX) {
          out.push(Uint8Array.from(this.buf));
          this.buf = [];
        }
      }
    }
    return out;
  }

  /** Bytes held back because no F7 has arrived yet. */
  get pending(): number {
    return this.buf.length;
  }
}
