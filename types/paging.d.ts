/**
 * Enumeration.
 *
 * A response page carries at most 320 data bytes, so a directory arrives in
 * pages of 21 entries. The two bytes between the op and the node are a PAGE
 * INDEX — verified on OS 2.5.1, where page 0 gives nodes 1..21, page 1 gives
 * 22..42, and a page past the end returns its header with no entries.
 *
 * The first version of this walked by entry count instead of page number and
 * jumped straight from page 0 to page 21, which returned empty and looked
 * exactly like a directory of 21 samples. The guard against that mistake —
 * refusing to report a clean stop we cannot distinguish from a wrong cursor —
 * is why the run said "unsolved" instead of quietly lying.
 */
import { type DirEntry } from './decode.js';
import type { NodeId } from './ids.js';
/** 21 x 15 bytes + 2 header = 317; a 22nd entry would exceed the 322-byte page. */
export declare const ENTRIES_PER_PAGE = 21;
import type { Session } from './session.js';
export interface EnumeratePage {
    page: number;
    header: string;
    count: number;
    firstNode?: number;
    elapsedMs: number;
}
export interface Enumeration {
    entries: DirEntry[];
    pages: EnumeratePage[];
    /** True once a second page returned different entries than the first. */
    paginationConfirmed: boolean;
    /** Why we stopped. */
    stoppedBecause: 'empty' | 'no-progress' | 'short-page' | 'limit' | 'error' | 'timeout';
    note?: string;
}
export interface EnumerateOptions {
    maxPages?: number;
    timeoutMs?: number;
}
export declare function enumerate(session: Session, node: NodeId, { maxPages, timeoutMs }?: EnumerateOptions): Promise<Enumeration>;
export declare function formatBytes(n: number): string;
/** 46875 Hz mono 16-bit is the device's native rate. */
export declare function estimateSeconds(bytes: number, rate?: number): number;
export interface SlotRange {
    from: number;
    to: number;
    count: number;
}
/**
 * Slot ids are sparse and banked, not a dense 1..N run. A real device held
 * 340 samples spread over ids up to 724 — 001-050, 100-147, 200-253, 300-359,
 * 400-460, 500-560, 700, 720-724 — with 384 ids inside that span simply
 * absent. So "does slot n exist" and "which slot is free" are enumeration
 * questions, never arithmetic ones.
 */
export declare function summarizeRanges(entries: {
    node: number;
}[]): SlotRange[];
export declare function formatRanges(ranges: SlotRange[]): string;
/** Lowest unused id at or above `from`, within the 1..999 slot space. */
export declare function firstFreeSlot(entries: {
    node: number;
}[], from?: number): number | null;
/** Mono 16-bit: two bytes per frame. Confirmed against sample.end on hardware. */
export declare function framesFromBytes(bytes: number): number;
