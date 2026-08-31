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

import { hex, parseListing, type DirEntry } from './decode.js';
import { list } from './commands.js';
import type { NodeId } from './ids.js';

/** 21 x 15 bytes + 2 header = 317; a 22nd entry would exceed the 322-byte page. */
export const ENTRIES_PER_PAGE = 21;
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

export async function enumerate(
  session: Session,
  node: NodeId,
  { maxPages = 60, timeoutMs = 4000 }: EnumerateOptions = {},
): Promise<Enumeration> {
  const entries: DirEntry[] = [];
  const pages: EnumeratePage[] = [];
  const seenFirst = new Set<number>();
  let page = 0;
  let paginationConfirmed = false;
  let stoppedBecause: Enumeration['stoppedBecause'] = 'limit';
  let note: string | undefined;

  for (; page < maxPages; page++) {
    const x = await session.request((id) => list(id, node, page), timeoutMs);
    if (x.timedOut) {
      stoppedBecause = 'timeout';
      note = `page ${page} timed out`;
      break;
    }
    if (!x.parsed || x.parsed.status !== 0) {
      stoppedBecause = 'error';
      note = `page ${page} returned status 0x${x.parsed?.status?.toString(16) ?? '?'}`;
      break;
    }

    const parsed = parseListing(x.parsed.payload);
    pages.push({
      page,
      header: hex(parsed.header),
      count: parsed.entries.length,
      firstNode: parsed.entries[0]?.node,
      elapsedMs: x.elapsedMs,
    });

    // A page past the end returns the header alone. That is the EOF signal.
    if (!parsed.entries.length) {
      stoppedBecause = 'empty';
      break;
    }

    const first = parsed.entries[0].node;
    if (seenFirst.has(first)) {
      stoppedBecause = 'no-progress';
      note =
        `Page ${page} repeated the first entry of an earlier page. The page ` +
        'index is not advancing, so this listing is incomplete.';
      break;
    }
    seenFirst.add(first);
    if (page > 0) paginationConfirmed = true;

    entries.push(...parsed.entries);

    // A page that did not fill is the last one; no need to ask for another.
    if (parsed.entries.length < ENTRIES_PER_PAGE) {
      stoppedBecause = 'short-page';
      break;
    }
  }

  return { entries, pages, paginationConfirmed, stoppedBecause, note };
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} kB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

/** 46875 Hz mono 16-bit is the device's native rate. */
export function estimateSeconds(bytes: number, rate = 46875): number {
  return bytes / 2 / rate;
}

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
export function summarizeRanges(entries: { node: number }[]): SlotRange[] {
  const ids = entries.map((e) => e.node).sort((a, b) => a - b);
  const out: SlotRange[] = [];
  for (const id of ids) {
    const last = out[out.length - 1];
    if (last && id === last.to + 1) {
      last.to = id;
      last.count++;
    } else {
      out.push({ from: id, to: id, count: 1 });
    }
  }
  return out;
}

export function formatRanges(ranges: SlotRange[]): string {
  return ranges
    .map((r) => (r.from === r.to ? `${r.from}` : `${r.from}-${r.to}`))
    .join(', ');
}

/** Lowest unused id at or above `from`, within the 1..999 slot space. */
export function firstFreeSlot(entries: { node: number }[], from = 1): number | null {
  const used = new Set(entries.map((e) => e.node));
  for (let n = from; n <= 999; n++) if (!used.has(n)) return n;
  return null;
}

/** Mono 16-bit: two bytes per frame. Confirmed against sample.end on hardware. */
export function framesFromBytes(bytes: number): number {
  return Math.floor(bytes / 2);
}

/**
 * The same relation the other way. Trim points (`sample.start`, `sample.end`)
 * are in frames while every offset the protocol takes is in bytes, so anything
 * turning a trim into a PLAYBACK or GET region crosses here.
 */
export function bytesFromFrames(frames: number): number {
  return Math.max(0, Math.floor(frames)) * 2;
}
