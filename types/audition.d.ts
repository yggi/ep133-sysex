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
import type { Session } from './session.js';
export interface Region {
    /** Byte offset into the slot's PCM. */
    offset: number;
    /** Bytes to play. */
    length: number;
}
/**
 * The byte region to play for a slot, from its trim points when they are known
 * and the whole file when they are not. Always inside the file.
 *
 * `sample.start` / `sample.end` are in frames and default to the whole sample,
 * so an untrimmed slot yields the same region either way.
 */
export declare function regionFor(sizeBytes: number, startFrames?: number, endFrames?: number): Region;
/** Start playback of one region. Returns false if the device refused. */
export declare function audition(session: Session, node: number, region: Region): Promise<boolean>;
/** Stop whatever is playing on that node. Harmless if nothing is. */
export declare function stopAudition(session: Session, node: number): Promise<void>;
