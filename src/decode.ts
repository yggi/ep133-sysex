/**
 * Response decoders. Every one of these is fed a RAW (already unpacked)
 * payload, so they are pure byte-layout code with no transport knowledge.
 */

export function hex(bytes: Uint8Array | number[], limit = Infinity): string {
  const a = Array.from(bytes);
  const shown = a.slice(0, limit);
  const s = shown.map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' ');
  return a.length > shown.length ? `${s} … (+${a.length - shown.length} bytes)` : s;
}

export function fromHex(text: string): Uint8Array {
  const cleaned = text.replace(/0x/gi, ' ').replace(/[^0-9a-f]/gi, ' ').trim();
  if (!cleaned) return new Uint8Array(0);
  const parts = cleaned.split(/\s+/);
  const out = new Uint8Array(parts.length);
  parts.forEach((p, i) => {
    if (p.length > 2) throw new SyntaxError(`"${p}" is not a byte`);
    out[i] = parseInt(p, 16);
  });
  return out;
}

const ascii = (b: Uint8Array) => Array.from(b, (c) => String.fromCharCode(c)).join('');

export interface DeviceInfo {
  raw: string;
  fields: Record<string, string>;
  product?: string;
  osVersion?: string;
  swVersion?: string;
  blVersion?: string;
  sku?: string;
  serial?: string;
  mode?: string;
}

/**
 * GREET response payload is a bare `key:value;key:value` ASCII string.
 * The "null every 8th character" that puzzled early RE is simply the
 * packed7 flag byte — always zero here, because ASCII is 7-bit.
 */
export function parseDeviceInfo(payload: Uint8Array): DeviceInfo {
  const raw = ascii(payload).replace(/\0+$/, '');
  const fields: Record<string, string> = {};
  for (const pair of raw.split(';')) {
    const i = pair.indexOf(':');
    if (i > 0) fields[pair.slice(0, i).trim()] = pair.slice(i + 1).trim();
  }
  return {
    raw,
    fields,
    product: fields.product,
    osVersion: fields.os_version,
    swVersion: fields.sw_version,
    blVersion: fields.bl_version,
    sku: fields.sku,
    serial: fields.serial,
    mode: fields.mode,
  };
}

export interface DirEntry {
  node: number;
  flags: number;
  isDir: boolean;
  size: number;
  name: string;
}

export interface Listing {
  /** Two leading bytes of unknown meaning; likely a page or continuation header. */
  header: Uint8Array;
  entries: DirEntry[];
  /** Bytes left over after the last complete entry (a truncated tail). */
  trailing: Uint8Array;
}

/** LIST response: 2-byte header, then [node u16 BE][flags u8][size u32 BE][name NUL]. */
export function parseListing(payload: Uint8Array): Listing {
  const header = payload.slice(0, 2);
  const entries: DirEntry[] = [];
  let i = 2;
  while (i + 7 < payload.length) {
    const node = (payload[i] << 8) | payload[i + 1];
    const flags = payload[i + 2];
    const size =
      ((payload[i + 3] << 24) | (payload[i + 4] << 16) | (payload[i + 5] << 8) | payload[i + 6]) >>> 0;
    let end = i + 7;
    while (end < payload.length && payload[end] !== 0) end++;
    if (end >= payload.length) break; // no terminator: truncated
    entries.push({
      node,
      flags,
      isDir: (flags & 0x02) !== 0,
      size,
      name: ascii(payload.slice(i + 7, end)),
    });
    i = end + 1;
  }
  return { header, entries, trailing: payload.slice(i) };
}

export interface StatResult {
  node: number;
  parent: number;
  flags: number;
  isDir: boolean;
  /** True when the type nibble (bits 0-1) is not FILE(1) or DIR(2). */
  isUnknownType: boolean;
  typeLabel: string;
  size: number;
  name: string;
}

/** STAT response: [node u16][parent u16][flags u8][size u32 BE][name NUL]. */
export function parseStat(payload: Uint8Array): StatResult | null {
  if (payload.length < 9) return null;
  const node = (payload[0] << 8) | payload[1];
  const parent = (payload[2] << 8) | payload[3];
  const flags = payload[4];
  const size = ((payload[5] << 24) | (payload[6] << 16) | (payload[7] << 8) | payload[8]) >>> 0;
  let end = 9;
  while (end < payload.length && payload[end] !== 0) end++;
  const { isUnknownType, typeLabel } = parseNodeFlags(flags);
  return { node, parent, flags, isDir: (flags & 0x02) !== 0, isUnknownType, typeLabel, size, name: ascii(payload.slice(9, end)) };
}

/** Error responses carry an ASCII reason after the status byte. */
export function parseErrorReason(payload: Uint8Array): string {
  return ascii(payload).replace(/\0+/g, '').trim();
}

/**
 * Flag byte layout (bits), verified on hardware:
 *
 *   bits 0-1  file type:  0=unknown  1=FILE  2=DIR  3=unknown
 *   bit  2    CAPABILITY_READ     (0x04)
 *   bit  3    CAPABILITY_WRITE    (0x08)
 *   bit  4    CAPABILITY_DELETE   (0x10)
 *   bit  5    CAPABILITY_MOVE     (0x20)
 *   bit  6    CAPABILITY_PLAYBACK (0x40)
 *
 * Type values 0 and 3 have no known name. The firmware error string
 * "offset not supported for raw" references a node kind no known tooling
 * models — likely encoded as one of these two unknown type values.
 */
export function parseNodeFlags(flags: number) {
  const fileType = flags & 0x03;
  return {
    fileType,
    typeLabel: fileType === 1 ? 'FILE' : fileType === 2 ? 'DIR' : `UNK(${fileType})`,
    isUnknownType: fileType !== 1 && fileType !== 2,
    read: (flags & 0x04) !== 0,
    write: (flags & 0x08) !== 0,
    del: (flags & 0x10) !== 0,
    move: (flags & 0x20) !== 0,
    playback: (flags & 0x40) !== 0,
  };
}

export interface GetInitResult {
  fileId: number;
  flags: number;
  fileType: number;
  /** FILE=1, DIR=2, unknown/raw=0 or 3. */
  typeLabel: string;
  /** True when the type nibble is not FILE or DIR — a "raw" or internal node. */
  isUnknownType: boolean;
  /** Remaining bytes from the requested offset, NOT the file's total size. */
  size: number;
  name: string;
}

/**
 * GET_INIT response layout (verified on hardware):
 *
 *   [fileId u16 BE][flags u8][remaining u32 BE][fileName \0]
 *
 * Note: `size` is the REMAINING bytes from the offset the GET_INIT requested —
 * the device returns max(0, totalSize - offset) and has already done the
 * subtraction. Use it directly; subtracting offset again computes
 * totalSize - 2*offset. The bug is latent at offset=0, where remaining equals
 * total. Verified on OS 2.0.5 and 2.5.1, see docs/firmware/read-path-audit.md.
 */
export function parseGetInitResponse(payload: Uint8Array): GetInitResult | null {
  if (payload.length < 7) return null;
  const fileId = (payload[0] << 8) | payload[1];
  const flags = payload[2];
  const size = ((payload[3] << 24) | (payload[4] << 16) | (payload[5] << 8) | payload[6]) >>> 0;
  let end = 7;
  while (end < payload.length && payload[end] !== 0) end++;
  const { fileType, typeLabel, isUnknownType } = parseNodeFlags(flags);
  return { fileId, flags, fileType, typeLabel, isUnknownType, size, name: ascii(payload.slice(7, end)) };
}

export interface GetDataResult {
  page: number;
  data: Uint8Array;
  /** True when the data section is empty — the EOF signal. */
  isEof: boolean;
}

/**
 * GET_DATA response layout (verified on hardware):
 *
 *   [page u16 BE][data …]
 *
 * An empty data section (payload.length === 2) is the EOF signal.
 */
export function parseGetDataResponse(payload: Uint8Array): GetDataResult | null {
  if (payload.length < 2) return null;
  const page = (payload[0] << 8) | payload[1];
  const data = payload.slice(2);
  return { page, data, isEof: data.length === 0 };
}
