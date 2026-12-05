/**
 * Command builders.
 *
 * Only SAFE-tier commands live here (see SAFETY.md). Write, destructive and
 * forbidden tiers are not implemented in the probe build at all — absence is
 * a stronger guarantee than a disabled button.
 */
import type { NodeId } from './ids.js';
export type Tier = 'safe' | 'write' | 'destructive' | 'forbidden';
export interface Command {
    readonly name: string;
    readonly tier: Tier;
    readonly bytes: Uint8Array;
}
/** GREET. No payload. The response carries the device info string. */
export declare function greet(requestId: number): Command;
/**
 * FILE_INIT. The byte after the op is read/write flags per one published
 * spec, but every capture of the official tool — and every working sysex
 * dump in the wild — uses 0x01 here at session start. We replicate the
 * observed handshake exactly rather than trust the interpretation, and probe
 * the flags=0 variant separately.
 *
 * payload: 01 <flags> <maxResponseLen u32 BE>
 */
export declare function fileInit(requestId: number, flags?: number, maxResponseLen?: number): Command;
/**
 * LIST a directory node. payload: 04 <page u16 BE> <node u16 BE>
 *
 * The two bytes before the node were published everywhere as constant zeros.
 * They are a PAGE INDEX, not an entry offset: page 0 returns nodes 1..21,
 * page 1 returns nodes 22..42, and a page past the end returns the header
 * alone with no entries — a clean EOF. Verified on OS 2.5.1.
 */
export declare function list(requestId: number, node: NodeId, page?: number): Command;
/**
 * METADATA GET. payload: 07 02 <node u16 BE> <page u16 BE>
 *
 * The page word is required. Without it the device answers `33 40` and no
 * JSON. With it, a page of the JSON document comes back — and since a slot's
 * document exceeds one page, reading metadata means reading pages and
 * concatenating, not one request. See readMetadata() in metadata.ts.
 */
export declare function metadataGet(requestId: number, node: NodeId, page?: number): Command;
/** METADATA GET without the page word — the shape that returns no JSON. Kept for probes. */
export declare function metadataGetUnpaged(requestId: number, node: NodeId): Command;
/**
 * STAT a node. payload: 0B <node u16 BE>
 * Documented as safe for ANY node id — this is the enumeration primitive,
 * and the only op we are willing to point at an unknown address.
 */
export declare function stat(requestId: number, node: NodeId): Command;
/**
 * GET_INIT — open a file for reading at a byte offset.
 *
 * Wire format (verified on hardware):
 *   [GET=0x03, GET_TYPE_INIT=0x00, fileId u16 BE, offset u32 BE]
 *
 * The response's size field is the REMAINING bytes from the requested offset —
 * max(0, totalSize - offset) — not the file's total size. Use it directly;
 * subtracting offset again double-counts. Verified on OS 2.0.5 and 2.5.1, see
 * docs/firmware/read-path-audit.md.
 *
 * The offset is bounds-checked at INIT time: offset <= fileSize is accepted
 * (offset == fileSize yields zero bytes), anything above returns
 * "invalid offset". No out-of-bounds NOR read is reachable through this field.
 *
 * Safe tier: issues no write, delete, or DFU. Nothing touches internal flash.
 */
export declare function getFileInit(requestId: number, node: NodeId, offset?: number): Command;
/**
 * GET_DATA — pull one page from an open GET session.
 *
 * Wire format (verified on hardware):
 *   [GET=0x03, GET_TYPE_DATA=0x01, page u16 BE]
 *
 * Must follow a GET_INIT for the same session. An empty data section in the
 * response (payload.length === 2, just the page echo) signals EOF. Pages are
 * requested sequentially starting from 0; nextPage = (page + 1) & 0xffff.
 */
export declare function getFileData(requestId: number, page?: number): Command;
/**
 * GET_INIT with extraArgs — the extended form of GET_INIT.
 *
 * Wire format (verified on hardware):
 *   [GET=0x03, GET_TYPE_INIT=0x00, fileId u16 BE, offset u32 BE,
 *    0x00 × 8 (zeroed 64-bit field), ...extraArgs]
 *
 * The 8-byte zero pad is a fixed part of the request layout (a zeroed 64-bit
 * field). Its purpose is undocumented, and the extension is inert: extraArgs
 * of [0x00] and [0x01] both return responses byte-identical to the baseline
 * call on OS 2.0.5 and 2.5.1. Kept for probe use only.
 */
export declare function getFileInitWithExtraArgs(requestId: number, node: NodeId, offset: number | undefined, extraArgs: Uint8Array): Command;
/**
 * PLAYBACK — audition a sample from a given byte offset for a given length.
 *
 * Wire format (verified on hardware):
 *   [PLAY=0x05, action, fileId u16 BE, offset u32 BE, length u32 BE]
 *
 * action=1 START, action=2 STOP.
 *
 * PLAYBACK routes through the audio DSP rather than the file-transfer layer,
 * and does NOT share its offset bounds check: every offset up to 0xFFFFFFFF is
 * accepted with status 0x00 on both OS 2.0.5 and 2.5.1, where GET_INIT would
 * return "invalid offset". No bytes reach the host — audio plays through the
 * device's own speaker. See docs/firmware/read-path-audit.md.
 *
 * Safe tier: nothing is written. Worst case is a brief audio glitch.
 */
export declare function filePlayback(requestId: number, node: NodeId, action: 1 | 2, offset?: number, length?: number): Command;
