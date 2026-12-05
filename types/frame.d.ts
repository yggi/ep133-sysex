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
export declare const SOX = 240;
export declare const EOX = 247;
export declare const TE_MFG: readonly number[];
export declare const EP133_ID = 51;
export declare const TE_CONST = 64;
export declare const BIT_IS_REQUEST = 64;
export declare const BIT_HAS_REQUEST_ID = 32;
/** Top-level command byte (frame byte 8). */
export declare const Cmd: {
    readonly GREET: 1;
    readonly ECHO: 2;
    readonly DFU: 3;
    readonly FILE: 5;
    readonly PRODUCT_SPECIFIC: 127;
};
export type CmdValue = (typeof Cmd)[keyof typeof Cmd];
/** FILE (0x05) operations — first raw payload byte. */
export declare const FileOp: {
    readonly INIT: 1;
    readonly PUT: 2;
    readonly GET: 3;
    readonly LIST: 4;
    readonly PLAY: 5;
    readonly DELETE: 6;
    readonly METADATA: 7;
    readonly STAT: 11;
};
export declare const Status: {
    readonly OK: 0;
    readonly ERROR: 1;
    readonly COMMAND_NOT_FOUND: 2;
    readonly BAD_REQUEST: 3;
};
export declare const MAX_REQUEST_ID = 4095;
/**
 * Paged responses carry a 2-byte page header and at most 320 bytes of data.
 * Derived from two independent response types on OS 2.5.1: a metadata page
 * filled to exactly 322 raw bytes (379 on the wire), and a LIST page that
 * stopped at 317 because a 22nd 15-byte entry would have needed 332.
 */
export declare const PAGE_HEADER_BYTES = 2;
export declare const MAX_PAGE_DATA_BYTES = 320;
export declare const MAX_RAW_RESPONSE_BYTES: number;
export interface Request {
    requestId: number;
    cmd: number;
    /** Raw (unpacked) payload. Empty for GREET. */
    payload?: Uint8Array;
}
export declare function buildRequest({ requestId, cmd, payload }: Request): Uint8Array;
/** Universal MIDI device inquiry. Not TE-specific, no packing involved. */
export declare function universalInquiry(): Uint8Array;
export type ParsedMessage = {
    kind: 'te';
    isRequest: boolean;
    requestId: number;
    cmd: number;
    status: number | null;
    payload: Uint8Array;
} | {
    kind: 'universal';
    payload: Uint8Array;
} | {
    kind: 'unknown';
    payload: Uint8Array;
};
export declare function parseMessage(bytes: Uint8Array): ParsedMessage;
/** Split a byte stream into complete SysEx messages (F0 ... F7). */
export declare class SysexAssembler {
    private buf;
    push(chunk: Uint8Array): Uint8Array[];
    /** Bytes held back because no F7 has arrived yet. */
    get pending(): number;
}
