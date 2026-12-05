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
import type { Transport } from '../session.js';
export declare function reply(requestId: number, status: number, raw: Uint8Array): Uint8Array;
export declare const ascii: (t: string) => Uint8Array<ArrayBuffer>;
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
export declare class PcmDevice implements Transport {
    private file;
    private pageSize;
    private faults;
    private listeners;
    private offset;
    constructor(file: Uint8Array, pageSize?: number, faults?: Faults);
    send(bytes: Uint8Array): void;
    onMessage(cb: (b: Uint8Array) => void): () => boolean;
}
