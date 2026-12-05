/**
 * Response decoders. Every one of these is fed a RAW (already unpacked)
 * payload, so they are pure byte-layout code with no transport knowledge.
 */
export declare function hex(bytes: Uint8Array | number[], limit?: number): string;
export declare function fromHex(text: string): Uint8Array;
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
export declare function parseDeviceInfo(payload: Uint8Array): DeviceInfo;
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
export declare function parseListing(payload: Uint8Array): Listing;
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
export declare function parseStat(payload: Uint8Array): StatResult | null;
/** Error responses carry an ASCII reason after the status byte. */
export declare function parseErrorReason(payload: Uint8Array): string;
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
export declare function parseNodeFlags(flags: number): {
    fileType: number;
    typeLabel: string;
    isUnknownType: boolean;
    read: boolean;
    write: boolean;
    del: boolean;
    move: boolean;
    playback: boolean;
};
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
export declare function parseGetInitResponse(payload: Uint8Array): GetInitResult | null;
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
export declare function parseGetDataResponse(payload: Uint8Array): GetDataResult | null;
