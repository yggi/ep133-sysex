// Lifted from yggi/KO-Multitool src/lib/device/audition.ts @ 8b4b49e
/**
 * Auditioning a sample on the device's own speaker.
 *
 * `PLAYBACK` is safe tier: it writes nothing, opens nothing, and returns no
 * bytes to the host. It is, however, the first thing the app does that the
 * device does something audible about, and it is the one command whose offset
 * the firmware does NOT bounds-check — `PLAYBACK_START` accepts offsets past
 * the end of the file, and past the end of the flash part, where `GET_INIT`
 * returns "invalid offset" (fourth run; docs/firmware/read-path-audit.md).
 *
 * So the clamping in `regionFor` is not defensive tidiness. The device will
 * happily take whatever we send and read NOR from wherever that lands. Every
 * region handed to `audition` goes through it.
 */

import { fileInit, filePlayback } from './commands.js';
import { nodeId } from './ids.js';
import type { Session } from './session.js';

export interface Region {
  /** Byte offset into the slot's PCM. */
  offset: number;
  /** Bytes to play. */
  length: number;
}

/**
 * Frames are 16-bit mono samples, so a frame is two bytes — the same relation
 * `framesFromBytes` encodes upstream, in the direction the library does not
 * expose yet. Belongs beside it in `paging.ts`.
 */
const BYTES_PER_FRAME = 2;

/**
 * The byte region to play for a slot, from its trim points when they are known
 * and the whole file when they are not. Always inside the file.
 *
 * `sample.start` / `sample.end` are in frames and default to the whole sample,
 * so an untrimmed slot yields the same region either way.
 */
export function regionFor(sizeBytes: number, startFrames?: number, endFrames?: number): Region {
  const size = Math.max(0, Math.floor(sizeBytes));
  const from = Math.min(Math.max(0, (startFrames ?? 0) * BYTES_PER_FRAME), size);
  const to =
    endFrames !== undefined
      ? Math.min(Math.max(from, endFrames * BYTES_PER_FRAME), size)
      : size;
  return { offset: from, length: to - from };
}

/** Start playback of one region. Returns false if the device refused. */
export async function audition(session: Session, node: number, region: Region): Promise<boolean> {
  await session.request((id) => fileInit(id));
  const x = await session.request((id) =>
    filePlayback(id, nodeId(node), 1, region.offset, region.length),
  );
  return x.parsed?.status === 0;
}

/** Stop whatever is playing on that node. Harmless if nothing is. */
export async function stopAudition(session: Session, node: number): Promise<void> {
  await session.request((id) => filePlayback(id, nodeId(node), 2, 0, 0), 1000);
}
