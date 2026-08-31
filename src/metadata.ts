/**
 * Metadata reading.
 *
 * `07 02 <node u16> <page u16>` returns a page of a JSON document: a 2-byte
 * page echo followed by up to 320 bytes of ASCII. A slot's document does not
 * fit in one page, so reading metadata means walking pages and concatenating
 * until the document closes.
 *
 * Note the failure mode this replaces: requesting without the page word
 * returns status OK and the two bytes `33 40`, no JSON. A caller that trusted
 * the status byte would conclude the node has no metadata.
 */

import { MAX_PAGE_DATA_BYTES } from './frame.js';
import { hex } from './decode.js';
import { metadataGet } from './commands.js';
import type { NodeId } from './ids.js';
import type { Session } from './session.js';

export interface MetadataRead {
  node: number;
  /** The assembled document, NUL trimmed. */
  text: string;
  /** Parsed, if it parsed. */
  fields: Record<string, unknown> | null;
  pages: { page: number; header: string; bytes: number }[];
  complete: boolean;
  note?: string;
}

const ascii = (b: Uint8Array) => Array.from(b, (c) => String.fromCharCode(c)).join('');

export async function readMetadata(
  session: Session,
  node: NodeId,
  { maxPages = 8, timeoutMs = 2500 }: { maxPages?: number; timeoutMs?: number } = {},
): Promise<MetadataRead> {
  const pages: MetadataRead['pages'] = [];
  let text = '';
  let complete = false;
  let note: string | undefined;

  for (let page = 0; page < maxPages; page++) {
    const x = await session.request((id) => metadataGet(id, node, page), timeoutMs);
    if (x.timedOut) {
      note = `page ${page} timed out`;
      break;
    }
    if (!x.parsed || x.parsed.status !== 0) {
      note = `page ${page} returned status 0x${x.parsed?.status?.toString(16) ?? '?'}`;
      break;
    }

    const raw = x.parsed.payload;
    const header = raw.slice(0, 2);
    const data = raw.slice(2);
    pages.push({ page, header: hex(header), bytes: data.length });

    if (!data.length) {
      note = note ?? 'page returned no data';
      break;
    }
    text += ascii(data);

    // A NUL terminates the document; a short page cannot be continued.
    if (text.includes('\0') || data.length < MAX_PAGE_DATA_BYTES) {
      complete = true;
      break;
    }
  }

  const trimmed = text.replace(/\0[\s\S]*$/, '').trim();
  let fields: Record<string, unknown> | null = null;
  try {
    fields = trimmed.startsWith('{') ? (JSON.parse(trimmed) as Record<string, unknown>) : null;
  } catch {
    fields = null;
    note = note ?? 'document did not parse as JSON';
    complete = false;
  }

  return { node, text: trimmed, fields, pages, complete, note };
}

/** The 17-field slot schema as published for OS 2.0.5. */
export const SLOT_FIELDS_2_0_5 = [
  'channels', 'samplerate', 'format', 'crc', 'name',
  'sound.loopstart', 'sound.loopend', 'sound.amplitude', 'sound.playmode',
  'sound.pan', 'sound.pitch', 'sound.rootnote', 'sound.bpm', 'sound.bars',
  'time.mode', 'envelope.attack', 'envelope.release',
];

/**
 * OS 2.5.1 adds trim points to the SLOT document, which 2.0.5 carried only on
 * pads. Observed on hardware: slot 1 is 44824 bytes and reports
 * `sample.end: 22412` — exactly bytes/2, so the unit is frames and the default
 * is the whole sample.
 *
 * This is the first published difference in the 2.5 metadata schema.
 */
export const SLOT_FIELDS_ADDED_2_5 = ['sample.start', 'sample.end'];

export const KNOWN_SLOT_FIELDS = [...SLOT_FIELDS_2_0_5, ...SLOT_FIELDS_ADDED_2_5];

/** Unchanged between 2.0.5 and 2.5.1 — the arpeggiator added nothing here. */
export const KNOWN_PAD_FIELDS = [
  'sym', 'sound.playmode', 'sample.start', 'sample.end',
  'envelope.attack', 'envelope.release', 'sound.pitch', 'sound.amplitude',
  'sound.pan', 'sound.mutegroup', 'time.mode', 'midi.channel',
];

export function novelFields(fields: Record<string, unknown>, known: string[]): string[] {
  return Object.keys(fields).filter((k) => !known.includes(k));
}
