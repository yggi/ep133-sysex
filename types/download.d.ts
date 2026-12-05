/**
 * Pulling a slot's audio off the device.
 *
 * `GET_INIT` opens a file at a byte offset and answers with the bytes
 * *remaining* from that offset — already subtracted, so a caller that
 * subtracts again reads the wrong length. `GET_DATA` then returns one page at a
 * time: a 2-byte page echo and up to 324 bytes of little-endian s16 PCM, with
 * an empty data section as EOF.
 *
 * Costed from first-party captures: 324 bytes a page and 4–8 ms a round trip is
 * 40–80 kB/s, so a 44 kB slot is about a second and the whole 40 MB library is
 * 8–16 minutes. The offset is what makes the long job survivable — it is
 * bounds-checked and verified, so an interrupted transfer resumes from where it
 * stopped rather than starting again.
 *
 * Two things this refuses to do quietly. It never reports a short read as a
 * finished file: if the device stops early the result says so and says why. And
 * it checks the page echo, because a device answering page 7 to a request for
 * page 6 means the stream is desynced, and silently concatenating whatever
 * arrives would produce a plausible file made of the wrong bytes.
 *
 * A paging loop over the protocol's own primitives, as `enumerate` and
 * `readMetadata` are; moved here from KO-Multitool (yggi/ep133-sysex#4). It
 * encodes no byte layout of its own — every field comes from the parsers in
 * `decode.ts`.
 *
 * SAFETY.md rule 2 is the caller's: `GET_INIT` opens the file, so pass a node
 * that has just had a clean `STAT`. Every command sent is safe tier.
 */
import type { Session } from './session.js';
export interface DownloadProgress {
    /** Bytes collected so far, counting from the requested offset. */
    bytes: number;
    /** What the device said was remaining when the file was opened. */
    total: number;
    pages: number;
}
export interface Download {
    /** The PCM collected. Trimmed to `expected`; never longer. */
    bytes: Uint8Array;
    /** Byte offset this transfer started at. */
    from: number;
    /** Bytes the device reported remaining at `from`. */
    expected: number;
    /** True only when every expected byte arrived. */
    complete: boolean;
    pages: number;
    /**
     * The largest data section any page returned — the device's actual page size.
     * Averaging over pages understates it, because the last page is short; and
     * every duration in the roadmap is derived from this number, so it is
     * measured rather than assumed.
     */
    maxPage: number;
    /** The device's own name for the file, from the open response. */
    name?: string;
    /** Why it stopped, whenever that was not "it finished". */
    note?: string;
}
export interface DownloadOptions {
    /** Resume point. `GET_INIT` bounds-checks it, so a stale value errors rather than reading rubbish. */
    from?: number;
    onProgress?: (p: DownloadProgress) => void;
    signal?: {
        aborted: boolean;
    };
    timeoutMs?: number;
}
export declare function downloadSlot(session: Session, node: number, { from, onProgress, signal, timeoutMs }?: DownloadOptions): Promise<Download>;
