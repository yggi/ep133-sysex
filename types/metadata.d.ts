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
import type { NodeId } from './ids.js';
import type { Session } from './session.js';
export interface MetadataRead {
    node: number;
    /** The assembled document, NUL trimmed. */
    text: string;
    /** Parsed, if it parsed. */
    fields: Record<string, unknown> | null;
    pages: {
        page: number;
        header: string;
        bytes: number;
    }[];
    complete: boolean;
    note?: string;
}
export declare function readMetadata(session: Session, node: NodeId, { maxPages, timeoutMs }?: {
    maxPages?: number;
    timeoutMs?: number;
}): Promise<MetadataRead>;
/** The 17-field slot schema as published for OS 2.0.5. */
export declare const SLOT_FIELDS_2_0_5: string[];
/**
 * OS 2.5.1 adds trim points to the SLOT document, which 2.0.5 carried only on
 * pads. Observed on hardware: slot 1 is 44824 bytes and reports
 * `sample.end: 22412` — exactly bytes/2, so the unit is frames and the default
 * is the whole sample.
 *
 * This is the first published difference in the 2.5 metadata schema.
 */
export declare const SLOT_FIELDS_ADDED_2_5: string[];
export declare const KNOWN_SLOT_FIELDS: string[];
/** Unchanged between 2.0.5 and 2.5.1 — the arpeggiator added nothing here. */
export declare const KNOWN_PAD_FIELDS: string[];
export declare function novelFields(fields: Record<string, unknown>, known: string[]): string[];
