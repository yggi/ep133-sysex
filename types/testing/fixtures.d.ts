/**
 * Fixtures — the ground truth every codec claim in the core is asserted
 * against. Each carries an `@source` tag naming where its bytes came from.
 *
 * These are now first-party: transcribed from our own hardware capture in
 * traces/ko133-2.5.1-20260831131011.trace.json (EP-133 K.O. II, OS 2.5.1),
 * produced by the KO-Multitool probe. The device serial in the GREET response
 * is masked to `XXXXXXXX`, matching the capture's serial redaction; the mask is
 * ASCII of the same length, so packing and every length claim are unaffected.
 *
 * The one `@source public` fixture is the standard MIDI universal inquiry,
 * which is not TE-specific. See traces/README.md for the provenance model and
 * scripts/trace-to-fixtures.mjs for how a trace becomes a fixture.
 */
/** @source first-party (OS 2.5.1) — ko133-2.5.1-20260831131011.trace.json */
export declare const GREET_REQUEST: Uint8Array<ArrayBufferLike>;
/** @source first-party (OS 2.5.1) — serial masked to XXXXXXXX for publication */
export declare const GREET_RESPONSE: Uint8Array<ArrayBufferLike>;
/** @source first-party (OS 2.5.1) — decoded from GREET_RESPONSE, serial masked */
export declare const GREET_INFO_STRING: string;
/**
 * Host -> device: LIST of node 1000 (/sounds), page 0. Packed flag byte 0x10
 * lifts 0x68 -> 0xE8.
 * @source first-party (OS 2.5.1) — ko133-2.5.1-20260831131011.trace.json
 */
export declare const LIST_REQUEST: Uint8Array<ArrayBufferLike>;
/**
 * The full first page (page 0) of a /sounds listing: 21 entries, nodes 1..21,
 * a complete 374-byte message. The response cap is visible here — a 22nd
 * 15-byte entry would not have fit, which is why pagination exists.
 * @source first-party (OS 2.5.1) — ko133-2.5.1-20260831131011.trace.json
 */
export declare const LIST_RESPONSE_HEAD: Uint8Array<ArrayBufferLike>;
/**
 * Host -> device: STAT of node 3000 (project 1). Flag byte 0x04 lifts 0x38 -> 0xB8.
 * @source first-party (OS 2.5.1) — ko133-2.5.1-20260831131011.trace.json
 */
export declare const STAT_REQUEST: Uint8Array<ArrayBufferLike>;
/** @source first-party (OS 2.5.1) — ko133-2.5.1-20260831131011.trace.json */
export declare const STAT_PROJECT1_RESPONSE: Uint8Array<ArrayBufferLike>;
/**
 * The session init the tool sends at connect: GREET, then FILE_INIT.
 * @source first-party (OS 2.5.1) — ko133-2.5.1-20260831131011.trace.json
 */
export declare const INIT_PAIR: Uint8Array<ArrayBufferLike>[];
/** @source public: standard MIDI universal system-exclusive inquiry (not TE-specific). */
export declare const UNIVERSAL_INQUIRY: Uint8Array<ArrayBufferLike>;
/** @source first-party (OS 2.5.1) — ko133-2.5.1-20260831131011.trace.json */
export declare const UNIVERSAL_INQUIRY_RESPONSE: Uint8Array<ArrayBufferLike>;
/**
 * Real capture: the final (short) page of a /sounds listing on a device holding
 * 340 samples. Page header 00 10 = page 16, and the four entries are ids
 * 721-724 — proof that slot ids are sparse, since a dense listing of 340
 * samples would end at 340.
 * @source first-party (OS 2.5.1) — ko133-2.5.1-20260831131011.trace.json
 */
export declare const LIST_PAGE_16_SPARSE: Uint8Array<ArrayBufferLike>;
