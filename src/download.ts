// Lifted from yggi/KO-Multitool src/lib/device/download.ts @ 8b4b49e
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

import { fileInit, getFileData, getFileInit } from './commands.js';
import { parseErrorReason, parseGetDataResponse, parseGetInitResponse } from './decode.js';
import { nodeId } from './ids.js';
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
  signal?: { aborted: boolean };
  timeoutMs?: number;
}

const EMPTY = new Uint8Array(0);

function concat(chunks: Uint8Array[], length: number): Uint8Array {
  const out = new Uint8Array(length);
  let at = 0;
  for (const c of chunks) {
    if (at >= length) break;
    const take = Math.min(c.length, length - at);
    out.set(take === c.length ? c : c.subarray(0, take), at);
    at += take;
  }
  return out;
}

export async function downloadSlot(
  session: Session,
  node: number,
  { from = 0, onProgress, signal, timeoutMs = 4000 }: DownloadOptions = {},
): Promise<Download> {
  const fail = (note: string, expected = 0, pages = 0, name?: string): Download => ({
    bytes: EMPTY,
    from,
    expected,
    complete: false,
    pages,
    maxPage: 0,
    name,
    note,
  });

  await session.request((id) => fileInit(id));

  const open = await session.request((id) => getFileInit(id, nodeId(node), from), timeoutMs);
  if (open.timedOut) return fail('GET_INIT timed out');
  if (!open.parsed || open.parsed.status !== 0) {
    return fail(`GET_INIT refused: ${open.parsed ? parseErrorReason(open.parsed.payload) : 'no response'}`);
  }
  const info = parseGetInitResponse(open.parsed.payload);
  if (!info) return fail('GET_INIT response too short to parse');

  const expected = info.size;
  if (!expected) {
    // A clean, meaningful answer: offset == file size yields zero bytes.
    return { bytes: EMPTY, from, expected: 0, complete: true, pages: 0, maxPage: 0, name: info.name };
  }

  const chunks: Uint8Array[] = [];
  let collected = 0;
  let pages = 0;
  let page = 0;
  let maxPage = 0;
  let note: string | undefined;
  // A page can never carry less than one byte, so more pages than bytes means
  // the loop is not converging. Bounded rather than trusting the device to stop.
  const ceiling = expected + 16;

  while (collected < expected) {
    if (signal?.aborted) {
      note = `stopped after ${collected} of ${expected} bytes`;
      break;
    }
    if (pages >= ceiling) {
      note = `gave up after ${pages} pages with ${collected} of ${expected} bytes`;
      break;
    }

    const x = await session.request((id) => getFileData(id, page), timeoutMs);
    if (x.timedOut) {
      note = `page ${page} timed out after ${collected} of ${expected} bytes`;
      break;
    }
    if (!x.parsed || x.parsed.status !== 0) {
      note =
        `page ${page} returned ` +
        (x.parsed ? `status 0x${x.parsed.status?.toString(16)} — ${parseErrorReason(x.parsed.payload)}` : 'nothing');
      break;
    }

    const data = parseGetDataResponse(x.parsed.payload);
    if (!data) {
      note = `page ${page} response too short to parse`;
      break;
    }
    if (data.page !== page) {
      // Desync. Concatenating from here would build a plausible wrong file.
      note = `asked for page ${page} and the device answered ${data.page} — stream desynced at ${collected} bytes`;
      break;
    }
    if (data.isEof) {
      note = `device signalled EOF at ${collected} of ${expected} bytes`;
      break;
    }

    chunks.push(data.data);
    collected += data.data.length;
    if (data.data.length > maxPage) maxPage = data.data.length;
    pages++;
    onProgress?.({ bytes: Math.min(collected, expected), total: expected, pages });
    page = (page + 1) & 0xffff;
  }

  const bytes = concat(chunks, Math.min(collected, expected));
  const complete = collected >= expected;
  return {
    bytes,
    from,
    expected,
    complete,
    pages,
    maxPage,
    name: info.name,
    // A finished file gets no note; an unfinished one always gets one.
    note: complete ? undefined : (note ?? `stopped at ${collected} of ${expected} bytes`),
  };
}
