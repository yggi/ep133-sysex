/**
 * Fixtures — the ground truth every codec claim in the core is asserted
 * against. Each carries an `@source` tag naming where its bytes came from.
 *
 * Provenance model (see traces/README.md):
 *  - `@source first-party` — captured on our own hardware, transcribed from a
 *    committed trace in traces/. This is what we publish on.
 *  - `@source borrowed … PENDING RECAPTURE` — transcribed from the community
 *    bring-up trace (wmealing, via garrettjwilke/ep_133_sysex_thingy), which
 *    ships under no license. Credited in ACKNOWLEDGMENTS.md and being replaced
 *    with first-party captures — the protocol facts are unencumbered, but the
 *    captured bytes should be our own. See traces/MANIFEST.md for the checklist.
 *
 * To replace a borrowed fixture: run the KO-Multitool probe against hardware,
 * save the trace under traces/, then `node scripts/trace-to-fixtures.mjs` and
 * lift the matching message, updating the `@source` tag to the trace file.
 *
 * LIST_RESPONSE_HEAD is truncated at a packed-group boundary and given a
 * closing F7 so it parses as a well-formed message; the original response is
 * 374 bytes and the source elided the tail.
 */

import { fromHex } from '../decode.js';

/** @source borrowed: wmealing bring-up trace (OS 1.1.2) — PENDING RECAPTURE */
export const GREET_REQUEST = fromHex('F0 00 20 76 33 40 77 14 01 F7');

/** @source borrowed: wmealing bring-up trace (OS 1.1.2) — PENDING RECAPTURE */
export const GREET_RESPONSE = fromHex(`
  F0 00 20 76 33 40 37 14 01 00
  00 70 72 6F 64 75 63 74
  00 3A 45 50 2D 31 33 33
  00 3B 6D 6F 64 65 3A 6E
  00 6F 72 6D 61 6C 3B 73
  00 6B 75 3A 54 45 30 33
  00 32 41 53 30 30 31 3B
  00 6F 73 5F 76 65 72 73
  00 69 6F 6E 3A 31 2E 31
  00 2E 32 3B 73 77 5F 76
  00 65 72 73 69 6F 6E 3A
  00 31 2E 31 2E 32 3B 62
  00 6C 5F 76 65 72 73 69
  00 6F 6E 3A 31 30 30 30
  00 2E 30 2E 31 30 3B 73
  00 65 72 69 61 6C 3A 45
  00 33 50 54 56 32 4A 54
  F7`);

/** @source borrowed: wmealing bring-up trace (OS 1.1.2) — PENDING RECAPTURE */
export const GREET_INFO_STRING =
  'product:EP-133;mode:normal;sku:TE032AS001;os_version:1.1.2;' +
  'sw_version:1.1.2;bl_version:1000.0.10;serial:E3PTV2JT';

/**
 * Host -> device: LIST of node 1000 (/sounds). Packed flag byte 0x10 lifts 0x68 -> 0xE8.
 * @source borrowed: wmealing bring-up trace (OS 1.1.2) — PENDING RECAPTURE
 */
export const LIST_REQUEST = fromHex('F0 00 20 76 33 40 77 1D 05 10 04 00 00 03 68 F7');

/** @source borrowed: wmealing bring-up trace (OS 1.1.2) — PENDING RECAPTURE */
export const LIST_RESPONSE_HEAD = fromHex(`
  F0 00 20 76 33 40 37 1D 05 00
  00 00 00 00 01 1D 00 00
  01 2F 18 30 30 31 2E 70
  00 63 6D 00 00 02 1D 00
  02 00 29 06 30 30 32 2E
  00 70 63 6D 00
  F7`);

/**
 * Host -> device: STAT of node 3000 (project 1). Flag byte 0x04 lifts 0x38 -> 0xB8.
 * @source borrowed: wmealing bring-up trace (OS 1.1.2) — PENDING RECAPTURE
 */
export const STAT_REQUEST = fromHex('F0 00 20 76 33 40 77 1C 05 04 0B 0B 38 F7');

/** @source borrowed: wmealing bring-up trace (OS 1.1.2) — PENDING RECAPTURE */
export const STAT_PROJECT1_RESPONSE = fromHex(`
  F0 00 20 76 33 40 37 1C 05 00
  0A 0B 38 07 50 0E 00 00
  00 00 00 30 31 00
  F7`);

/**
 * The two-message session init observed at handshake time.
 * @source borrowed: wmealing bring-up trace (OS 1.1.2) — PENDING RECAPTURE
 */
export const INIT_PAIR = [
  fromHex('F0 00 20 76 33 40 61 17 01 F7'),
  fromHex('F0 00 20 76 33 40 61 18 05 00 01 01 00 40 00 00 F7'),
];

/** @source public: standard MIDI universal system-exclusive inquiry (not TE-specific). */
export const UNIVERSAL_INQUIRY = fromHex('F0 7E 7F 06 01 F7');
/** @source borrowed: wmealing bring-up trace (OS 1.1.2) — PENDING RECAPTURE */
export const UNIVERSAL_INQUIRY_RESPONSE = fromHex(
  'F0 7E 33 06 02 00 20 76 20 00 01 00 00 00 00 00 F7',
);

/**
 * Real capture, OS 2.5.1, 2026-08-30: the final (short) page of a /sounds
 * listing on a device holding 340 samples. Page header 00 10 = page 16, and
 * the four entries are ids 721-724 — proof that slot ids are sparse, since a
 * dense listing of 340 samples would end at 340.
 * @source first-party (OS 2.5.1, 2026-08-30)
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
