/**
 * Command builders.
 *
 * Only SAFE-tier commands live here (see SAFETY.md). Write, destructive and
 * forbidden tiers are not implemented in the probe build at all — absence is
 * a stronger guarantee than a disabled button.
 */

import { Cmd, FileOp, buildRequest } from './frame.js';
import type { NodeId } from './ids.js';

export type Tier = 'safe' | 'write' | 'destructive' | 'forbidden';

export interface Command {
  readonly name: string;
  readonly tier: Tier;
  readonly bytes: Uint8Array;
}

const be16 = (n: number) => [(n >> 8) & 0xff, n & 0xff];

/** GREET. No payload. The response carries the device info string. */
export function greet(requestId: number): Command {
  return { name: 'GREET', tier: 'safe', bytes: buildRequest({ requestId, cmd: Cmd.GREET }) };
}

/**
 * FILE_INIT. The byte after the op is read/write flags per one published
 * spec, but every capture of the official tool — and every working sysex
 * dump in the wild — uses 0x01 here at session start. We replicate the
 * observed handshake exactly rather than trust the interpretation, and probe
 * the flags=0 variant separately.
 *
 * payload: 01 <flags> <maxResponseLen u32 BE>
 */
export function fileInit(requestId: number, flags = 0x01, maxResponseLen = 0x00400000): Command {
  const payload = Uint8Array.from([
    FileOp.INIT,
    flags & 0xff,
    (maxResponseLen >>> 24) & 0xff,
    (maxResponseLen >>> 16) & 0xff,
    (maxResponseLen >>> 8) & 0xff,
    maxResponseLen & 0xff,
  ]);
  return {
    name: `FILE_INIT(flags=0x${flags.toString(16).padStart(2, '0')})`,
    tier: 'safe',
    bytes: buildRequest({ requestId, cmd: Cmd.FILE, payload }),
  };
}

/**
 * LIST a directory node. payload: 04 <page u16 BE> <node u16 BE>
 *
 * The two bytes before the node were published everywhere as constant zeros.
 * They are a PAGE INDEX, not an entry offset: page 0 returns nodes 1..21,
 * page 1 returns nodes 22..42, and a page past the end returns the header
 * alone with no entries — a clean EOF. Verified on OS 2.5.1.
 */
export function list(requestId: number, node: NodeId, page = 0): Command {
  const payload = Uint8Array.from([FileOp.LIST, ...be16(page), ...be16(node)]);
  return {
    name: page ? `LIST(${node}, page ${page})` : `LIST(${node})`,
    tier: 'safe',
    bytes: buildRequest({ requestId, cmd: Cmd.FILE, payload }),
  };
}

/**
 * METADATA GET. payload: 07 02 <node u16 BE> <page u16 BE>
 *
 * The page word is required. Without it the device answers `33 40` and no
 * JSON. With it, a page of the JSON document comes back — and since a slot's
 * document exceeds one page, reading metadata means reading pages and
 * concatenating, not one request. See readMetadata() in metadata.ts.
 */
export function metadataGet(requestId: number, node: NodeId, page = 0): Command {
  const payload = Uint8Array.from([FileOp.METADATA, 0x02, ...be16(node), ...be16(page)]);
  return {
    name: `METADATA_GET(${node}, page ${page})`,
    tier: 'safe',
    bytes: buildRequest({ requestId, cmd: Cmd.FILE, payload }),
  };
}

/** METADATA GET without the page word — the shape that returns no JSON. Kept for probes. */
export function metadataGetUnpaged(requestId: number, node: NodeId): Command {
  const payload = Uint8Array.from([FileOp.METADATA, 0x02, ...be16(node)]);
  return {
    name: `METADATA_GET(${node}, unpaged)`,
    tier: 'safe',
    bytes: buildRequest({ requestId, cmd: Cmd.FILE, payload }),
  };
}

/**
 * STAT a node. payload: 0B <node u16 BE>
 * Documented as safe for ANY node id — this is the enumeration primitive,
 * and the only op we are willing to point at an unknown address.
 */
export function stat(requestId: number, node: NodeId): Command {
  const payload = Uint8Array.from([FileOp.STAT, ...be16(node)]);
  return {
    name: `STAT(${node})`,
    tier: 'safe',
    bytes: buildRequest({ requestId, cmd: Cmd.FILE, payload }),
  };
}

/**
 * GET_INIT — open a file for reading at a byte offset.
 *
 * Wire format (verified from TE Sample Tool JS, SysExGetFileInitRequest.asBytes()):
 *   [GET=0x03, GET_TYPE_INIT=0x00, fileId u16 BE, offset u32 BE]
 *
 * The response carries the node's total fileSize (not remaining bytes after
 * the offset). The JS client computes remaining = fileSize - offset itself.
 *
 * The TE tool ALWAYS sends offset=0. The firmware parses the field — the
 * error string "offset not supported for raw" confirms it — but no existing
 * tooling exercises a non-zero value. Whether it bounds-checks offset against
 * fileSize before reading from NOR is exactly what the PATH A probe tests.
 *
 * Safe tier: issues no write, delete, or DFU. Worst case: an error status or
 * data from an adjacent SPI-NOR region. Nothing touches internal flash.
 */
export function getFileInit(requestId: number, node: NodeId, offset = 0): Command {
  const o = offset >>> 0; // force u32
  const payload = Uint8Array.from([
    FileOp.GET,
    0x00, // GET_TYPE_INIT
    ...be16(node),
    (o >>> 24) & 0xff,
    (o >>> 16) & 0xff,
    (o >>> 8) & 0xff,
    o & 0xff,
  ]);
  const tag = o === 0 ? '0' : `0x${o.toString(16).toUpperCase()}`;
  return {
    name: `GET_INIT(${node}, offset=${tag})`,
    tier: 'safe',
    bytes: buildRequest({ requestId, cmd: Cmd.FILE, payload }),
  };
}

/**
 * GET_DATA — pull one page from an open GET session.
 *
 * Wire format (verified from TE Sample Tool JS, SysExGetFileDataRequest.asBytes()):
 *   [GET=0x03, GET_TYPE_DATA=0x01, page u16 BE]
 *
 * Must follow a GET_INIT for the same session. An empty data section in the
 * response (payload.length === 2, just the page echo) signals EOF. Pages are
 * requested sequentially starting from 0; nextPage = (page + 1) & 0xffff.
 */
export function getFileData(requestId: number, page = 0): Command {
  const payload = Uint8Array.from([
    FileOp.GET,
    0x01, // GET_TYPE_DATA
    ...be16(page),
  ]);
  return {
    name: `GET_DATA(page=${page})`,
    tier: 'safe',
    bytes: buildRequest({ requestId, cmd: Cmd.FILE, payload }),
  };
}

/**
 * GET_INIT with extraArgs — the extended form of GET_INIT.
 *
 * Wire format (verified from TE Sample Tool JS, SysExGetFileInitRequest.asBytes()):
 *   [GET=0x03, GET_TYPE_INIT=0x00, fileId u16 BE, offset u32 BE,
 *    0x00 × 8 (BigUint64 zero padding), ...extraArgs]
 *
 * The 8-byte zero pad is hardcoded in the TE source (`o.setBigUint64(8, 0n)`).
 * Its purpose is undocumented. No real call in any known tooling ever passes
 * non-null extraArgs. This command exists for the PATH C probe only.
 */
export function getFileInitWithExtraArgs(
  requestId: number,
  node: NodeId,
  offset = 0,
  extraArgs: Uint8Array,
): Command {
  const o = offset >>> 0;
  const payload = new Uint8Array(16 + extraArgs.length);
  payload[0] = FileOp.GET;
  payload[1] = 0x00; // GET_TYPE_INIT
  payload[2] = (node >>> 8) & 0xff;
  payload[3] = node & 0xff;
  payload[4] = (o >>> 24) & 0xff;
  payload[5] = (o >>> 16) & 0xff;
  payload[6] = (o >>> 8) & 0xff;
  payload[7] = o & 0xff;
  // bytes 8–15: BigUint64 = 0n (8 zero bytes, as in TE source)
  payload.set(extraArgs, 16);
  const tag = Array.from(extraArgs)
    .map((b) => `0x${b.toString(16).padStart(2, '0')}`)
    .join(',');
  return {
    name: `GET_INIT(${node}, offset=${o}, extraArgs=[${tag}])`,
    tier: 'safe',
    bytes: buildRequest({ requestId, cmd: Cmd.FILE, payload }),
  };
}

/**
 * PLAYBACK — audition a sample from a given byte offset for a given length.
 *
 * Wire format (verified from TE Sample Tool JS, SysExFilePlaybackRequest.asBytes()):
 *   [PLAY=0x05, action, fileId u16 BE, offset u32 BE, length u32 BE]
 *
 * action=1 START, action=2 STOP.
 *
 * The PATH A probe confirmed GET_INIT bounds-checks offset at INIT time
 * ("invalid offset" for offset > fileSize). PLAYBACK routes through the
 * audio DSP rather than the file-transfer layer — whether it shares that
 * check or has a separate (possibly looser) one is the PLAYBACK-offset probe.
 *
 * Safe tier: nothing is written. Worst case is a brief audio glitch.
 */
export function filePlayback(
  requestId: number,
  node: NodeId,
  action: 1 | 2,
  offset = 0,
  length = 0,
): Command {
  const o = offset >>> 0;
  const l = length >>> 0;
  const payload = Uint8Array.from([
    FileOp.PLAY,
    action,
    ...be16(node),
    (o >>> 24) & 0xff, (o >>> 16) & 0xff, (o >>> 8) & 0xff, o & 0xff,
    (l >>> 24) & 0xff, (l >>> 16) & 0xff, (l >>> 8) & 0xff, l & 0xff,
  ]);
  return {
    name: `PLAYBACK_${action === 1 ? 'START' : 'STOP'}(${node}, offset=${o}, len=${l})`,
    tier: 'safe',
    bytes: buildRequest({ requestId, cmd: Cmd.FILE, payload }),
  };
}
