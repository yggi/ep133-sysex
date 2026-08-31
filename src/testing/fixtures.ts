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

import { fromHex } from '../decode.js';

/** @source first-party (OS 2.5.1) — ko133-2.5.1-20260831131011.trace.json */
export const GREET_REQUEST = fromHex('F0 00 20 76 33 40 60 01 01 F7');

/** @source first-party (OS 2.5.1) — serial masked to XXXXXXXX for publication */
export const GREET_RESPONSE = fromHex(`
  F0 00 20 76 33 40 20 01
  01 00 00 70 72 6F 64 75
  63 74 00 3A 45 50 2D 31
  33 33 00 3B 6D 6F 64 65
  3A 6E 00 6F 72 6D 61 6C
  3B 62 00 61 73 65 5F 73
  6B 75 00 3A 54 45 30 33
  32 41 00 53 30 30 31 3B
  73 6B 00 75 3A 54 45 30
  33 32 00 41 53 30 30 31
  3B 6F 00 73 5F 76 65 72
  73 69 00 6F 6E 3A 32 2E
  35 2E 00 31 3B 73 77 5F
  76 65 00 72 73 69 6F 6E
  3A 32 00 2E 35 2E 31 3B
  62 6C 00 5F 76 65 72 73
  69 6F 00 6E 3A 31 30 30
  30 2E 00 30 2E 31 30 3B
  73 65 00 72 69 61 6C 3A
  58 58 00 58 58 58 58 58
  58 F7`);

/** @source first-party (OS 2.5.1) — decoded from GREET_RESPONSE, serial masked */
export const GREET_INFO_STRING =
  'product:EP-133;mode:normal;base_sku:TE032AS001;sku:TE032AS001;' +
  'os_version:2.5.1;sw_version:2.5.1;bl_version:1000.0.10;serial:XXXXXXXX';

/**
 * Host -> device: LIST of node 1000 (/sounds), page 0. Packed flag byte 0x10
 * lifts 0x68 -> 0xE8.
 * @source first-party (OS 2.5.1) — ko133-2.5.1-20260831131011.trace.json
 */
export const LIST_REQUEST = fromHex('F0 00 20 76 33 40 60 04 05 10 04 00 00 03 68 F7');

/**
 * The full first page (page 0) of a /sounds listing: 21 entries, nodes 1..21,
 * a complete 374-byte message. The response cap is visible here — a 22nd
 * 15-byte entry would not have fit, which is why pagination exists.
 * @source first-party (OS 2.5.1) — ko133-2.5.1-20260831131011.trace.json
 */
export const LIST_RESPONSE_HEAD = fromHex(`
  F0 00 20 76 33 40 20 04 05 00
  00 00 00 00 01 1D 00 00 01 2F 18 30 30 31 2E 70 00 63 6D 00
  00 02 1D 00 02 00 29 06 30 30 32 2E 00 70 63 6D 00
  00 03 1D 08 00 01 05 0E 30 30 33 00 2E 70 63 6D 00
  00 04 10 1D 00 01 08 72 30 30 00 34 2E 70 63 6D 00
  00 20 05 1D 00 00 61 20 30 00 30 35 2E 70 63 6D 00
  60 00 06 1D 00 00 2B 28 00 30 30 36 2E 70 63 6D 00
  00 00 07 1D 00 00 4A 00 00 30 30 37 2E 70 63 00 6D 00
  00 08 1D 00 00 01 1C 00 30 30 38 2E 70 00 63 6D 00
  00 09 1D 00 00 00 1A 02 30 30 39 2E 00 70 63 6D 00
  00 0A 1D 08 00 00 44 10 30 31 30 00 2E 70 63 6D 00
  00 0B 10 1D 00 00 37 52 30 31 00 31 2E 70 63 6D 00
  00 20 0C 1D 00 00 61 5A 30 00 31 32 2E 70 63 6D 00
  20 00 0D 1D 00 00 24 30 00 30 31 33 2E 70 63 6D 00
  00 00 0E 1D 00 00 5B 01 0C 30 31 34 2E 70 63 00 6D 00
  00 0F 1D 00 00 03 2E 78 30 31 35 2E 70 00 63 6D 00
  00 10 1D 00 04 00 6C 24 30 31 36 2E 00 70 63 6D 00
  00 11 1D 00 00 01 2D 40 30 31 37 00 2E 70 63 6D 00
  00 12 18 1D 00 00 07 50 30 31 00 38 2E 70 63 6D 00
  00 00 13 1D 00 00 55 28 30 00 31 39 2E 70 63 6D 00
  40 00 14 1D 00 00 6F 5C 00 30 32 30 2E 70 63 6D 40
  00 00 15 1D 00 01 06 01 74 30 32 31 2E 70 63 00 6D 00
  F7`);

/**
 * Host -> device: STAT of node 3000 (project 1). Flag byte 0x04 lifts 0x38 -> 0xB8.
 * @source first-party (OS 2.5.1) — ko133-2.5.1-20260831131011.trace.json
 */
export const STAT_REQUEST = fromHex('F0 00 20 76 33 40 60 07 05 04 0B 0B 38 F7');

/** @source first-party (OS 2.5.1) — ko133-2.5.1-20260831131011.trace.json */
export const STAT_PROJECT1_RESPONSE = fromHex(`
  F0 00 20 76 33 40 20 07 05 00
  0A 0B 38 07 50 0E 00 00
  00 00 00 30 31 00
  F7`);

/**
 * The session init the tool sends at connect: GREET, then FILE_INIT.
 * @source first-party (OS 2.5.1) — ko133-2.5.1-20260831131011.trace.json
 */
export const INIT_PAIR = [
  fromHex('F0 00 20 76 33 40 60 01 01 F7'),
  fromHex('F0 00 20 76 33 40 60 02 05 00 01 01 00 40 00 00 F7'),
];

/** @source public: standard MIDI universal system-exclusive inquiry (not TE-specific). */
export const UNIVERSAL_INQUIRY = fromHex('F0 7E 7F 06 01 F7');
/** @source first-party (OS 2.5.1) — ko133-2.5.1-20260831131011.trace.json */
export const UNIVERSAL_INQUIRY_RESPONSE = fromHex(
  'F0 7E 33 06 02 00 20 76 20 00 01 00 00 00 00 00 F7',
);

/**
 * Real capture: the final (short) page of a /sounds listing on a device holding
 * 340 samples. Page header 00 10 = page 16, and the four entries are ids
 * 721-724 — proof that slot ids are sparse, since a dense listing of 340
 * samples would end at 340.
 * @source first-party (OS 2.5.1) — ko133-2.5.1-20260831131011.trace.json
 */
export const LIST_PAGE_16_SPARSE = fromHex(`
  F0 00 20 76 33 40 20 1A 05 00
  08 00 10 02 51 1D 00 04
  02 5C 4E 37 32 31 2E 70
  10 63 6D 00 02 52 1D 00
  00 00 30 00 37 32 32 2E
  20 70 63 6D 00 02 53 1D
  00 00 02 41 00 37 32 33
  40 2E 70 63 6D 00 02 54
  10 1D 00 05 47 4E 37 32
  00 34 2E 70 63 6D 00
  F7`);
